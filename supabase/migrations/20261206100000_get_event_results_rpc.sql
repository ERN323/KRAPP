-- =====================================================================================================
-- Migration: Race Standings RPC (`fn_get_event_results`)
-- Returns everything known about ONE race day in a single call, for the per-race STANDING screen:
--   * race header (name, date, track, config)
--   * one row per driver: final classification (overall pos, final letter, pos in final, grid from quali),
--     race data (laps, total/adjusted time, gap, best lap + lap no, speed, kart, penalty, status),
--     combined quali (pos, best lap, 2nd-best lap, laps, kart, speed) and points (race / quali / pole / FL).
-- Read-only. Reuses the existing computed views (v_event_points, v_event_classification, v_combined_quali,
-- v_results), so all numbers match the championship standings exactly.
-- Access: league members, or anyone logged in for a PUBLIC league (same rule as fn_get_league_standings_data).
-- Uses auth_driver_id() (no side effects) instead of fn_ensure_current_driver().
-- =====================================================================================================

create or replace function public.fn_get_event_results(p_event_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_league_id uuid;
  v_season_id uuid;
  v_event jsonb;
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select e.league_id, e.season_id into v_league_id, v_season_id
  from public.events e where e.id = p_event_id;

  if v_league_id is null then
    raise exception 'Race event not found';
  end if;

  if not (
    exists (select 1 from public.league_members m
            where m.league_id = v_league_id and m.driver_id = public.auth_driver_id())
    or exists (select 1 from public.leagues l
               where l.id = v_league_id and coalesce(l.is_private, false) = false)
  ) then
    raise exception 'You must be a member of this private league to view race results';
  end if;

  select jsonb_build_object(
           'eventId', e.id,
           'name', e.name,
           'eventDate', e.event_date::text,
           'roundNo', e.round_no,
           'location', coalesce(nullif(e.location, ''), t.name, e.name),
           'trackConfig', coalesce(nullif(e.track_config, ''), nullif(t.layout, ''), ''),
           'trackSlug', coalesce(nullif(e.track_slug, ''), nullif(t.slug, ''), '')
         )
  into v_event
  from public.events e
  left join public.tracks t on t.id = e.track_id
  where e.id = p_event_id;

  with pts as (
    select * from public.v_event_points where event_id = p_event_id
  ), cls as (
    select distinct on (c.driver_id) c.*
    from public.v_event_classification c
    where c.event_id = p_event_id
    order by c.driver_id, c.overall_pos nulls last
  ), fin as (
    select distinct on (r.driver_id) r.driver_id, r.start_number, r.gap_ms, r.gap_laps, r.best_lap_no,
           r.best_speed_kmh, r.raw ->> 'Diff' as diff_text
    from public.v_results r
    where r.event_id = p_event_id and r.kind = 'FINAL'
    order by r.driver_id, r.best_lap_ms nulls last
  ), qr as (
    select distinct on (r.driver_id) r.driver_id, r.start_number, r.laps, r.total_time_ms, r.gap_ms, r.gap_laps,
           r.best_lap_no, r.best_speed_kmh, r.status, r.raw ->> 'Diff' as diff_text
    from public.v_results r
    where r.event_id = p_event_id and r.kind = 'QUALI'
    order by r.driver_id, r.best_lap_ms nulls last
  ), cq as (
    select * from public.v_combined_quali where event_id = p_event_id
  ), grid as (   -- starting position inside each final = combined-quali order of that final's drivers
    select c.driver_id,
           row_number() over (partition by c.final_letter
                              order by q.split_pos nulls last, c.driver_id) as grid_pos
    from cls c
    left join cq q on q.driver_id = c.driver_id
    where c.final_letter is not null
  ), fl as (     -- fastest non-DSQ lap over all finals; tie -> better overall position (as v_event_points)
    select c.driver_id
    from cls c
    where c.status <> 'DSQ' and c.best_lap_ms is not null
    order by c.best_lap_ms, c.overall_pos nulls last
    limit 1
  ), pole as (
    select min(q.best_lap_ms) as pole_ms from cq q where not q.is_dsq and q.best_lap_ms is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'driverId', p.driver_id,
           'displayName', coalesce(nullif(trim(d.first_name || ' ' || d.surname), ''), d.display_name, d.handle),
           'driverNumber', coalesce(d.driver_number, ''),
           'handle', d.handle,
           'isGuest', d.user_id is null,
           'teamName', tm.name,
           'teamColorHex', tm.color_hex,
           'tags', coalesce((select array_agg(tg.name order by tg.name)
                             from public.driver_tags dt join public.tags tg on tg.id = dt.tag_id
                             where dt.driver_id = p.driver_id and dt.season_id = v_season_id
                               and tg.league_id = v_league_id), '{}'::text[]),
           -- final
           'overallPos', p.overall_pos,
           'isDsq', p.is_dsq,
           'finalLetter', c.final_letter,
           'posInFinal', c.block_pos,
           'gridPos', g.grid_pos,
           'status', c.status,
           'laps', c.laps,
           'totalTimeMs', c.total_time_ms,
           'penaltyMs', coalesce(c.penalty_ms, 0),
           'adjustedTimeMs', c.adjusted_time_ms,
           'gapMs', f.gap_ms,
           'gapLaps', f.gap_laps,
           'diffText', f.diff_text,
           'bestLapMs', c.best_lap_ms,
           'bestLapNo', f.best_lap_no,
           'bestSpeedKmh', f.best_speed_kmh,
           'kart', f.start_number,
           'hasFastestLap', (fl.driver_id is not null),
           -- quali
           'qualiPos', q.split_pos,
           'qualiPointsPos', q.points_pos,
           'qualiBestLapMs', q.best_lap_ms,
           'qualiSecondBestLapMs', q.second_best_lap_ms,
           'qualiGapToPoleMs', case when q.best_lap_ms is not null and po.pole_ms is not null
                                    then q.best_lap_ms - po.pole_ms end,
           'qualiLaps', qr.laps,
           'qualiTotalTimeMs', qr.total_time_ms,
           'qualiDiffText', qr.diff_text,
           'qualiBestLapNo', qr.best_lap_no,
           'qualiBestSpeedKmh', qr.best_speed_kmh,
           'qualiKart', qr.start_number,
           'qualiStatus', qr.status,
           'hasPole', (q.points_pos = 1 and not q.is_dsq),
           -- points
           'racePoints', p.race_points,
           'qualiPoints', p.quali_points,
           'polePoints', p.pole_points,
           'fastestLapPoints', p.fastest_lap_points,
           'totalPoints', p.total_points
         )
         order by p.overall_pos nulls last, q.split_pos nulls last, d.display_name), '[]'::jsonb)
  into v_rows
  from pts p
  join public.drivers d on d.id = p.driver_id
  left join cls c    on c.driver_id = p.driver_id
  left join fin f    on f.driver_id = p.driver_id
  left join qr       on qr.driver_id = p.driver_id
  left join cq q     on q.driver_id = p.driver_id
  left join grid g   on g.driver_id = p.driver_id
  left join fl       on fl.driver_id = p.driver_id
  cross join pole po
  left join public.event_entries ee on ee.event_id = p_event_id and ee.driver_id = p.driver_id
  left join public.teams tm on tm.id = ee.team_id;

  return jsonb_build_object('event', v_event, 'rows', v_rows);
end;
$$;

notify pgrst, 'reload schema';
