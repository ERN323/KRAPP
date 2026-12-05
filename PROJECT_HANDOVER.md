# KRAPP — Full Project Handover Guide

> **Last updated:** 2026-12-05  
> **Latest commit on `main`:** `1dff667`  
> **Repository:** https://github.com/ERN323/KRAPP  
> **Live deployments:**
> - **GitHub Pages (auto-deploys on push to `main`):** https://ern323.github.io/KRAPP/
> - **Vercel:** https://krapp-rke1.vercel.app
>
> *Note: This document complements Rihards' original backend handover ([`Handover.md`](./Handover.md)) and rulebook ([`CLAUDE.md`](./CLAUDE.md), [`docs/`](./docs/)). Do **not** delete or overwrite Rihards' original files.*

---

## 1. What is KRAPP?

**KRAPP (Karting Racing App)** is a mobile-first **Progressive Web Application (PWA)** for organizing amateur rental-karting leagues (starting with **Gāzēju Kauss** in Latvia).

It handles the full race-day lifecycle:
1. **Driver identity & profiles** (Google Sign-In, driver number, weight, custom avatar or aero helmet).
2. **Leagues & roles** (public or password-protected private leagues, 5 granular roles, QR/link invites).
3. **Teams & racer management** (custom logos with circular cropper, HEX team colors, `#debitant` & `#heavyweight` tags, time/DSQ penalties, track-ready CSV export).
4. **Race scheduling & Karting Tracks** (7 official Latvian/Lithuanian tracks with animated SVG configurations `A`–`F`, Google Maps/Waze/Apple Maps directions, member RSVP `PARTICIPATE`/`PASS`).
5. **Race result upload** (Qualy Randomizer, SpeedHive/MYLAPS CSV parser with Baltic encoding support, printed sheet photo capture, automatic driver matching + guest creation, automatic alphabetical Finals `A`/`B`/`C`... split).
6. **Computed statistics (next phase)** — Race standings, season driver & team standings, tag-filtered leaderboards, licence penalty points, personal bests, and Hall of Fame (SQL views already exist in the base schema; UI screens are next to build).

---

## 2. Tech Stack & Architecture

| Layer | Technology | Details |
|---|---|---|
| **Frontend** | React 18 + TypeScript + Vite 6 | Mobile-first PWA (`max-w-md` centered frame) |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) | "Track Day Pro" dark motorsport theme (`Barlow Condensed` + sans/mono) |
| **Icons** | `lucide-react` + custom SVGs | Custom 3/4 aero racing helmets, country flags, QR code SVG, animated track SVGs |
| **PWA** | `vite-plugin-pwa` | Auto-updating service worker + manifest (`base: './'`) |
| **Backend / DB** | **Supabase** (PostgreSQL 17 + Auth + Storage) | Project ref: `skxossiiffqrfejvicyl`, region `eu-north-1` (Stockholm) |
| **Auth** | Supabase Auth (Google OAuth) | Per-Google-account driver profile persisted in `public.drivers` |
| **Reference Logic** | Python 3.10+ (`parser/`) | Rihards' unit-tested reference implementation (24 stdlib tests) mirroring SQL views |
| **CI / Hosting** | GitHub Actions → GitHub Pages + Vercel | [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml), [`vercel.json`](./vercel.json) |

---

## 3. Quick Start for a New Teammate

### Prerequisites
- **Node.js 20+** (GitHub Actions uses Node 22) and `npm`
- **Python 3.10+** (optional, only needed to run Rihards' `parser/` reference tests)
- Access to the **Supabase dashboard** (`skxossiiffqrfejvicyl`) to run new SQL migrations in the SQL Editor (or via Supabase CLI)

### Local Setup
```bash
git clone https://github.com/ERN323/KRAPP.git
cd KRAPP
npm install
npm run dev
```
The app runs at `http://localhost:5173/`.

### Production Build Check
```bash
npm run build   # runs `tsc -b && vite build`
```

### Environment Variables (`.env` — never commit secrets)
Create a local `.env` if you want to override defaults or enable Vision AI photo scanning:
```env
VITE_SUPABASE_URL=https://skxossiiffqrfejvicyl.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable_anon_key>
# Optional: enables automatic AI OCR when admins use "SCAN PRINTED SHEET (PHOTO)"
VITE_GEMINI_API_KEY=<your_gemini_api_key>
```
> *Note: `src/lib/leaguesRepo.ts` currently falls back to the project's public URL and publishable anon key so GitHub Pages builds work out of the box. Never commit a `service_role` key or private API key.*

### Running the Python Reference Tests (Rihards' Backend Reference)
```bash
python -m unittest discover -s parser/tests -v
```

---

## 4. Repository & File Map

### Frontend (`src/` & `public/`)
| Path | Purpose |
|---|---|
| `src/App.tsx` | Main application shell, state & view router (`AppView`), and all core screens (~5,350 lines) |
| `src/lib/leaguesRepo.ts` | Supabase client, TypeScript interfaces, and all RPC wrapper functions |
| `src/lib/speedhiveParser.ts` | Client-side SpeedHive/MYLAPS CSV parser (UTF-8 + Windows-1257 Baltic decoding), auto driver matcher, Qualy Randomizer, and Alphabetical Finals split |
| `src/components/TrackDayTheme.tsx` | Standardized "Track Day Pro" header (`TrackDayHeader`) and card graphic SVGs |
| `src/components/AuthScreen.tsx` | Unauthenticated `"YOU ARE NOT LOGGED IN"` screen with Google Sign-In & pending league invite banner |
| `src/components/ProfileModal.tsx` | Driver profile editor modal (username, name, surname, driver number, weight, bio, helmet/custom avatar) |
| `src/components/HelmetIcons.tsx` | Custom 3/4 aero racing helmet SVG (`KrappLogoHelmet` + 7 colorways) |
| `src/components/CountryFlags.tsx` | Country list & circular SVG flags used in League Create / Search / Cards |
| `src/components/LogoCropModal.tsx` | Interactive zoom/pan circular image cropper for team logos |
| `src/components/KartingTracks.ts` | Catalog of 7 official tracks, addresses, `A`–`F` configs, SVG URL resolver, and Google Maps/Waze/Apple Maps link generator |
| `src/components/QrCodeSvg.tsx` | Pure-TypeScript ISO/IEC 18004 QR code SVG generator (no external deps) |
| `src/components/InviteRacersModal.tsx` | Invite popup modal with QR code, copyable invite message + private password link, WhatsApp/Telegram/Native Share |
| `src/components/UploadRaceResultsScreen.tsx` | Full Admin result upload screen (`RACE`/`QUALY`, Qualy Randomizer, Finals Grid preview, multi-CSV & photo upload, editable validation table) |
| `public/favicon.svg` | Official Track Orange 3/4 aero helmet app icon |
| `public/tracks/*.svg` | 18 animated circuit SVGs (plus ASCII-safe copies for Lithuanian tracks with diacritics) |

### Backend / Supabase (`supabase/migrations/`)
All schema changes are additive numbered SQL migrations applied in chronological order:

| # | Migration File | What It Adds / Changes |
|---|---|---|
| 1 | `20261107000000_schema.sql` | **Rihards' base schema**: 20 core tables (`drivers`, `leagues`, `league_members`, `driver_aliases`, `points_schemes`, `licence_rules`, `seasons`, `teams`, `team_roster`, `tags`, `driver_tags`, `tracks`, `events`, `event_entries`, `event_finals`, `final_assignments`, `sessions`, `uploads`, `session_results`, `penalties`), RLS policies, `results-raw` storage bucket, and all computed views (`v_results`, `v_combined_quali`, `v_final_ranked`, `v_event_classification`, `v_event_points`, `v_driver_standings`, `v_team_standings`, `v_driver_history`, `v_personal_bests`, `v_licence_status`, `v_master_results_export`) |
| 2 | `20261107120000_fix_leagues_public_rls.sql` | Rihards' RLS patch for league discovery |
| 3 | `20261107150000_google_auth_and_league_join.sql` | Driver profile columns, league country/privacy/bcrypt password hash, `fn_ensure_current_driver`, `fn_create_league`, `fn_list_leagues`, `fn_join_league` |
| 4 | `20261107180000_roles_and_notifications.sql` | `driver_number`, `league_members.app_role` (5 roles), `notifications` table, `fn_list_league_members`, `fn_assign_league_role`, `fn_get_my_notifications`, `fn_mark_notifications_read` |
| 5 | `20261107210000_create_team_and_roster.sql` | `teams.color_hex` & `logo_url`, `fn_ensure_default_season`, `fn_create_team` |
| 6 | `20261108100000_my_team_and_edit_team.sql` | `fn_list_league_teams`, `fn_update_team` (logo, color, name, roster add/kick + notifications) |
| 7 | `20261108103000_driver_profile_persistence.sql` | `fn_save_driver_profile` RPC & non-destructive `fn_ensure_current_driver` so Google login never overwrites saved profile data |
| 8 | `20261108104000_delete_team.sql` | `fn_delete_team` RPC for permanent team deletion |
| 9 | `20261108110000_manage_racers_actions.sql` | Enhanced `fn_list_league_members` (with team & tags), `fn_assign_racer_to_team`, `fn_remove_racer_from_league`, `fn_toggle_driver_tag` (`#debitant`, `#heavyweight`), `fn_assign_driver_penalty` (`TIME` / `DSQ`) |
| 10 | `20261108174500_schedule_race_and_rsvp.sql` | `events.event_time` & `location`, `event_rsvps` (`PARTICIPATE`/`PASS`), `fn_schedule_race`, `fn_list_league_events` (with Top 3 from `v_event_classification`), `fn_set_race_rsvp` |
| 11 | `20261108180500_edit_and_delete_race.sql` | Seeds the 7 official tracks & `A`–`F` configs into `tracks`, adds `track_config`/`track_address`/`track_slug` on `events`, adds `fn_update_race` and `fn_delete_race`, updates `fn_list_league_events` |
| 12 | `20261116135000_invite_racers_and_password_link.sql` | `leagues.invite_password` for private league invite links, `fn_get_league_invite_info`, updates `fn_create_league` and `fn_join_league` |
| 13 | `20261117203000_upload_race_results.sql` | `fn_upload_session_results` (auto-merges/upserts Qualy & Finals, auto-assigns Final letter from Qualy rank, creates guest drivers, saves `driver_aliases.normalised_name`, syncs `event_entries`) and `fn_get_event_upload_state` |

> **IMPORTANT — Pending SQL Execution Check:**  
> Migration #13 (`20261117203000_upload_race_results.sql`) was patched in commit `1dff667` to fix the `driver_aliases.normalised_name` column name. Confirm in the Supabase SQL Editor that the latest version of `20261117203000_upload_race_results.sql` has been run on the live database before testing `UPLOAD RESULT`.

### Rihards' Backend Reference Files (Do Not Alter Unless Synced Per `CLAUDE.md`)
- `CLAUDE.md`, `Handover.md`, `docs/app-screens.md`, `docs/decisions.md`, `docs/open-questions.md`, `docs/results-strategy.md`
- `parser/parse_speedhive.py`, `parser/classify.py`, `parser/licence.py`, `parser/export.py`, `parser/tests/`
- `Qualifying_demo.csv`, `Race_Demo.csv`, `out/master_results_demo.csv`

---

## 5. Visual Design System ("Track Day Pro")

Every new screen **must** follow the established **Track Day Pro** visual design:
- **Canvas background:** `#0d1114` outer backdrop, `#14191E` mobile app frame (`max-w-md border-x border-[#222A32]`).
- **Cards & surfaces:** `#1C2228` with `#2A323B` borders, `rounded-2xl` / `rounded-3xl`.
- **Primary accent:** Track Orange `#FF6B00` (primary actions, headers, titles, active pills).
- **Secondary accent:** Telemetry Cyan `#38BDF8` (secondary info, filters, team captain section, lap times).
- **Destructive / negative:** `#EF4444` / `#dc2626` (Cancel, Back, Pass, Delete).
- **Muted text:** `#8A99AD`.
- **Typography:** `font-display` (`Barlow Condensed`, uppercase, bold/extrabold) for headers, buttons, and pills; clean sans-serif for descriptions; `font-mono` for lap times, HEX codes, and `Driver ID`s.
- **Branding:** Orange wing SVG directly to the left of italic bold `KRAPP`; Track Orange 3/4 aero helmet as official app logo.

---

## 6. Feature Status: Built vs. Remaining

### Completed & Live on `main`
| Area | Views / Components | Notes |
|---|---|---|
| **Auth & Driver Profile** | `AuthScreen`, `ProfileModal`, `home` | Google Sign-In, per-account DB sync, 7 helmet colorways + custom photo upload, sign out |
| **Notifications** | `notifications` | Bell icon with unread count badge; populated by role changes, teams, penalties, scheduled/edited/cancelled races |
| **Leagues Discovery & Join** | `leagues`, `create-league`, `join-league`, `join-league-password` | Public & password-protected private leagues, country filter with SVG flags |
| **League Home & Settings** | `league-detail`, `league-options` | Role-based sections (`ONLY ADMINS`, `ONLY TEAM CAPTAINS`, `ONLY RACERS`) + bottom "View as" role preview bar |
| **Teams (`TEAMS` & `CREATE TEAM`)** | `my-team`, `my-team-manage-racers`, `create-team`, `create-team-manage-racers`, `LogoCropModal` | All members inspect teams; Admins & Team Captains create, edit name/HEX/logo, add/kick teammates, and delete teams |
| **Assign Roles** | `assign-roles` | 5 roles: `ADMIN`, `CO-ADMIN`, `TEAM CAPTAIN`, `RACER`, `RESERVIST` (mapped to DB enum `owner`/`organiser`/`racer`) |
| **Manage Racers + Track CSV Export** | `manage-racers` | Assign to team cards, remove from league (with confirmation), toggle `#debitant` & `#heavyweight` tags, assign `+ SECONDS` or `DSQ` penalty per race, **Export Racers CSV** (`Name, Surname, Number, Team, Driver ID` e.g. `E.Adlers - 33`) |
| **Schedule / Edit / Delete Race** | `schedule-race` | Interactive monthly calendar (`1..31`), searchable dropdown of 7 official tracks & addresses, auto-loaded animated SVG circuit & `A`–`F` configuration picker, Admin Edit & Delete inside opened race card |
| **League Races & RSVP** | `league-races`, `league-race-detail` | **`FILTER`** button (filter by year and tracks in league), animated track SVG map inside every race card, 1-tap directions (**Google Maps**, **Waze**, **Apple Maps**), **`PASS` / `PARTICIPATE`** RSVP flow that reveals **`TOP 3`** & **`STANDING`** |
| **Invite Racers** | `InviteRacersModal`, `QrCodeSvg` | Scannable QR code, copyable invite message + URL (embeds password for private leagues), WhatsApp/Telegram/Native Share, persists invite across Google OAuth (`localStorage`) so unregistered users auto-join and land on League Home |
| **Upload Race Results** | `UploadRaceResultsScreen`, `speedhiveParser.ts` | `RACE`/`QUALY` toggle, unlimited `RACER COUNT`, Qualy Randomizer + CSV export, Alphabetical Finals (`A`–`Z`) grid preview + CSV export, multi-CSV upload with Windows-1257 Baltic decoding, printed sheet photo capture (+ optional Gemini Flash Vision OCR), editable validation & driver matching table, automatic guest driver creation |

### Not Yet Built (Currently Placeholders in `src/App.tsx`)
1. **Race `STANDING` Screen** (button inside `league-race-detail` — currently routes to `league-setting-action` placeholder):
   - Should display the event's Combined Qualifying times, Final A/B/C... classification (`v_event_classification`), penalties applied, fastest lap badge, and tag filters (`#debitant`, `#heavyweight`).
2. **League `STANDING` Screen** (`activeView === 'league-standing'`):
   - Season championship table: Driver Standings (`v_driver_standings`), Team Standings (`v_team_standings`), and Tag-filtered Standings (`fn_driver_standings`), plus Licence Points status (`v_licence_status`).
3. **League `HISTORY (HALL OF FAME)` Screen** (`activeView === 'league-hall-of-fame'`):
   - All-time league champions, track records / fastest laps per track & config, most wins/podiums.
4. **Driver `RACE HISTORY` Screen** (`activeView === 'history'` on Main Homescreen):
   - Personal cross-league race log (`v_driver_history`), personal bests per track (`v_personal_bests`), and CSV export (`v_master_results_export`).
5. **Remaining League Settings Actions**:
   - **`DELETE LEAGUE`** (Admin only — confirmation modal + `fn_delete_league` RPC).
   - **`REQUEST TO JOIN TEAM`** (Racer action — pick a team to request joining, sends notification to Team Captain / Admin to approve or decline).
   - **League Points Scheme / Licence Rules Settings** (optional admin config for `points_schemes` and `licence_rules`, since base schema uses default values).

---

## 7. Official Karting Tracks Catalog (`src/components/KartingTracks.ts`)

| Track Name | Slug | Configs | Official Address |
|---|---|---|---|
| `KANDAVA KARTODROMS` | `kandava` | `A, B` | Jelgavas iela 16, Kandava, Kandava pilsēta, Tukuma novads, LV-3120 |
| `Kartings.lv` | `kartings-lv` | `A, B` | Gustava Zemgala gat. 77-k-1, Vidzemes priekšpilsēta, Rīga, LV-1039 |
| `Madonas kartinga trase` | `madona` | `A, B` | Gaujas iela 41, Madona, Madona pilsēta, Madonas novads, LV-4801 |
| `Rullītis Jelgava` | `rullitis-jelgava` | `A, B, C, D, E, F` | Kartinga sporta centrs, Aku ceļš 1, Jelgava, LV-3008 |
| `XL Rīga kartinga nams` | `xl-riga` | `A, B` | Ūdens iela 23, Kurzemes rajons, Rīga, LV-1007 |
| `Baciunu kartodromas MANDE, Šauļi, LT` | `baciunu-siauliai` | `A, B` | Bačiūnų g. 27A, Šiauliai, 76383 Šiaulių m. sav., Lithuania |
| `Serbentu kartodromas MANDE, Šauļi, LT` | `serbentu-siauliai` | `A, B` *(C, D in progress)* | Serbentų g. 86, Šiauliai, 78136 Šiaulių m. sav., Lithuania |

*To add a new track or configuration (e.g. Serbentu C & D):* drop the `.svg` into `public/tracks/` (using ASCII-safe filenames for URLs), add it to `KARTING_TRACKS` in `src/components/KartingTracks.ts`, and optionally seed it in a new migration.

---

## 8. Important Gotchas & Engineering Notes

1. **Dual Role System (`role` vs. `app_role`)**:
   - Rihards' base RLS uses `league_members.role` (Postgres enum: `'owner' | 'organiser' | 'racer'`).
   - The frontend uses `league_members.app_role` (text: `'ADMIN' | 'CO-ADMIN' | 'TEAM CAPTAIN' | 'RACER' | 'RESERVIST'`).
   - Every new admin/captain RPC must check both (`app_role` and `role`), and `fn_assign_league_role` keeps them synchronized (`ADMIN → owner`, `CO-ADMIN → organiser`, others → `racer`).
2. **Column Naming Pitfalls from Base Schema**:
   - `public.driver_aliases` uses `normalised_name` (British spelling, NOT `alias_norm`).
   - `public.tracks` has `(id, name, layout, address, slug)` — it does **not** have a `country_code` column.
3. **SpeedHive CSV Quirks**:
   - Tracks in Latvia often export CSVs re-saved in Excel with **Windows-1257 (Baltic)** encoding and 1-decimal times (`08:03.9`). `decodeCsvFileBuffer()` in `src/lib/speedhiveParser.ts` handles UTF-8 with fallback to `windows-1257` and restores Latvian diacritics when matched to a league member.
   - Standardized Track `Driver ID` format exported in `MANAGE RACERS` is **`[First Initial].[Surname] - [Number]`** (e.g., `E.Adlers - 33`).
4. **Monolithic `src/App.tsx`**:
   - `src/App.tsx` is currently ~5,350 lines. For all new screens (like Standings, Race Results Detail, Hall of Fame, Driver History), follow the pattern started with `UploadRaceResultsScreen.tsx` and build them as **standalone components in `src/components/`** to keep the codebase clean and maintainable.
5. **Database Views & RLS**:
   - All computed views in `20261107000000_schema.sql` use `security_invoker = true`. When creating RPCs that query these views for league members, verify that the logged-in user passes `is_league_member(league_id)` (or handle permissions carefully inside `security definer` functions).
6. **Collaborator Coordination**:
   - Always create a **new** timestamped migration file in `supabase/migrations/` for SQL changes; never edit `20261107000000_schema.sql` directly.
   - Keep `parser/` and `docs/` in sync whenever scoring, penalty, or classification rules change.

---

## 9. Suggested Onboarding Roadmap for Next Teammate

1. **Verify Live Upload Flow End-to-End**:
   - Ensure the latest [`supabase/migrations/20261117203000_upload_race_results.sql`](./supabase/migrations/20261117203000_upload_race_results.sql) is applied in Supabase.
   - Upload a test Qualifying CSV and Race CSV on a test league and verify that `Top 3` populates automatically on the Race Card (`fn_list_league_events` reads `v_event_classification`).
2. **Build the Statistics & Standings Screens** *(highest user impact — SQL views already exist!)*:
   - **Race `STANDING`** screen (inside opened Race Card): Qualifying times, Final A/B/C classification, gap/laps/best lap, penalties, and `#debitant` / `#heavyweight` tag filters.
   - **League `STANDING`** screen: Driver Championship table, Team Championship table, Tag filters, and Licence Penalty Points indicator.
   - **Driver `RACE HISTORY`** & **League `HALL OF FAME`** screens.
3. **Finish Remaining League Settings**:
   - `REQUEST TO JOIN TEAM` (racer request → captain/admin approval).
   - `DELETE LEAGUE` (admin confirmation + cascade delete).
4. **Optional Refactor**:
   - Gradually extract large inline views from `src/App.tsx` into `src/components/` and enable code-splitting in Vite (`manualChunks`) to reduce the main JS bundle below 500 kB.
