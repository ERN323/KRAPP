-- =====================================================================================================
-- Migration: League Standings RPC (`fn_get_league_standings_data`)
-- Uses `SECURITY DEFINER` (matching `fn_list_league_events` and `fn_get_event_upload_state`) so league
-- members reliably load computed `v_event_points` & `event_entries` without browser-side nested view
-- RLS friction, while keeping private leagues strictly protected. No new tables!
-- =====================================================================================================

create or replace function public.fn_get_league_standings_data(
  p_league_id uuid
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_actor public.drivers;
  v_is_allowed boolean := false;
  v_event_points jsonb;
  v_event_entries jsonb;
begin
  v_actor := public.fn_ensure_current_driver();

  select (
    exists (
      select 1 from public.league_members m
      where m.league_id = p_league_id and m.driver_id = v_actor.id
    )
    or exists (
      select 1 from public.leagues l
      where l.id = p_league_id and coalesce(l.is_private, false) = false
    )
  ) into v_is_allowed;

  if not v_is_allowed then
    raise exception 'You must be a member of this private league to view standings';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'eventId', p.event_id,
        'eventName', e.name,
        'eventDate', e.event_date::text,
        'leagueId', p.league_id,
        'seasonId', p.season_id,
        'roundNo', p.round_no,
        'driverId', p.driver_id,
        'overallPos', p.overall_pos,
        'qualiPos', p.quali_pos,
        'isDsq', p.is_dsq,
        'racePoints', p.race_points,
        'qualiPoints', p.quali_points,
        'polePoints', p.pole_points,
        'fastestLapPoints', p.fastest_lap_points,
        'totalPoints', p.total_points
      )
      order by e.event_date desc, p.round_no desc, p.overall_pos asc nulls last
    ),
    '[]'::jsonb
  )
  into v_event_points
  from public.v_event_points p
  join public.events e on e.id = p.event_id
  where p.league_id = p_league_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'eventId', ee.event_id,
        'driverId', ee.driver_id,
        'teamId', ee.team_id,
        'isReserve', ee.is_reserve
      )
    ),
    '[]'::jsonb
  )
  into v_event_entries
  from public.event_entries ee
  join public.events e on e.id = ee.event_id
  where e.league_id = p_league_id;

  return jsonb_build_object(
    'eventPoints', v_event_points,
    'eventEntries', v_event_entries
  );
end;
$$;

notify pgrst, 'reload schema';
