-- =====================================================================================================
-- Migration: Official Gāzēju Kauss 2027 Points System & Penalty Licence Rules
-- Updates existing `points_schemes`, `licence_rules`, and `fn_ensure_default_season` — no new tables!
-- Because `v_event_points` & `v_driver_standings` are live computed views, all existing race standings
-- recalculate automatically the moment this migration runs.
-- =====================================================================================================

-- 1. Update all existing `points_schemes` rows to Gāzēju Kauss 2027 Nolikums (Section 2.1):
--    2.1.1 Race Final points (P1–P48 across Finals A, B, C, D of 12 drivers each):
--      A Final (1–12):  70, 64, 59, 56, 54, 52, 51, 50, 49, 48, 47, 46
--      B Final (13–24): 45, 43, 41, 39, 38, 37, 36, 35, 34, 33, 32, 31
--      C Final (25–36): 30, 28, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16
--      D Final (37–48): 15, 13, 11,  9,  8,  7,  6,  5,  4,  3,  2,  1
--    2.1.2 Qualification points (TOP 16 combined):
--      16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1
--    2.1.3 Fastest Lap of the Race (non-DSQ across all finals):
--      +5 points
update public.points_schemes
set
  name = 'Gāzēju Kauss 2027',
  final_points = array[
    70, 64, 59, 56, 54, 52, 51, 50, 49, 48, 47, 46,
    45, 43, 41, 39, 38, 37, 36, 35, 34, 33, 32, 31,
    30, 28, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16,
    15, 13, 11,  9,  8,  7,  6,  5,  4,  3,  2,  1
  ],
  quali_points = array[
    16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1
  ],
  pole_bonus = 0,
  fastest_lap_bonus = 5,
  dnf_scores_position = true,
  dns_points = 0,
  drop_rounds = 0;

-- 2. Update all existing `licence_rules` rows to Gāzēju Kauss 2027 Nolikums (Section 5.2):
--    - 1 penalty second = 1 penalty point
--    - Ban threshold = 10 points (skip next round)
--    - Clean race reduces balance by 1 point (decay_per_clean_race = 1)
--    - After serving ban, balance resets completely to 0 (post_ban_factor = 0)
update public.licence_rules
set
  points_per_second = 1,
  dsq_points = 0,
  decay_per_clean_race = 1,
  ban_threshold = 10,
  post_ban_factor = 0;

-- 3. Update `fn_ensure_default_season` so newly created leagues also get Gāzēju Kauss 2027 rules automatically
create or replace function public.fn_ensure_default_season(p_league_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_season_id uuid;
  v_points_id uuid;
  v_licence_id uuid;
begin
  select id into v_season_id
  from public.seasons
  where league_id = p_league_id
  order by starts_on desc nulls last, name desc
  limit 1;

  if found then
    return v_season_id;
  end if;

  -- Ensure a default Gāzēju Kauss 2027 points_schemes row exists for this league
  select id into v_points_id from public.points_schemes where league_id = p_league_id limit 1;
  if not found then
    insert into public.points_schemes (
      league_id,
      name,
      final_points,
      quali_points,
      pole_bonus,
      fastest_lap_bonus,
      dnf_scores_position,
      dns_points,
      drop_rounds
    )
    values (
      p_league_id,
      'Gāzēju Kauss 2027',
      array[
        70, 64, 59, 56, 54, 52, 51, 50, 49, 48, 47, 46,
        45, 43, 41, 39, 38, 37, 36, 35, 34, 33, 32, 31,
        30, 28, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16,
        15, 13, 11,  9,  8,  7,  6,  5,  4,  3,  2,  1
      ],
      array[16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
      0,
      5,
      true,
      0,
      0
    )
    returning id into v_points_id;
  end if;

  -- Ensure a default Gāzēju Kauss 2027 licence_rules row exists for this league
  select id into v_licence_id from public.licence_rules where league_id = p_league_id limit 1;
  if not found then
    insert into public.licence_rules (
      league_id,
      points_per_second,
      dsq_points,
      decay_per_clean_race,
      ban_threshold,
      post_ban_factor
    )
    values (p_league_id, 1, 0, 1, 10, 0)
    returning id into v_licence_id;
  end if;

  insert into public.seasons (league_id, name, starts_on, points_scheme_id, licence_rules_id)
  values (p_league_id, 'Season 1', current_date, v_points_id, v_licence_id)
  returning id into v_season_id;

  return v_season_id;
end;
$$;
