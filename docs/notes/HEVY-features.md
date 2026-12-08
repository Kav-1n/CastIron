# HEVY-features — Hand-off note

## Outcome
Completed the competitive feature shortlist comparing **Hevy** against Castiron's current implementation (`17c08bc` plus in-flight `B6b-2` and `B8` branches), producing `docs/research/hevy-features.md` as a decision brief for Kavin.

- **29 candidates audited** (plus an explicit one-line exclusion list for social features):
  - **10 already present** in Castiron (or shipping in `B6b-2` / `B8`): set types (`W/D/F`), RIR/RPE, plate calculator, warm-up generator, timed & distance exercises, unlimited custom exercises, routine folders, 1RM/history charts, guided program generation & progression (`B6b-1`/`B6b-2`), and Hevy/Strong CSV import (`B8`).
  - **10 partial** (core exists, specific Hevy enhancements missing or partial).
  - **9 missing** (4 good fits or PWA workarounds; 5 poor fits / out-of-scope native, peer-server, or cloud-API capabilities).
- **Recommended before-deploy set — 4 low-risk, lazy-route additions totaling `19.5 worker-hours` (`13 h build / 6.5 h review`):**
  1. Surface pinned per-exercise notes (`exercisePrefs.notes`) inline on `ExerciseSlotCard.tsx` (`3 / 1.5` h) — fixes mobile blind spot where cues are hidden in desktop-only `inspectorPane`.
  2. Copy / repeat a past workout (`4 / 2` h) — from `HistoryPage.tsx` and completed `WorkoutLoggerPage.tsx`.
  3. Inline per-exercise rest-timer pill & quick presets (`3 / 1.5` h) — brings `slot.restSec` / `exercisePrefs.restSec` out of the `...` overflow menu and `0 = default` input.
  4. Edit workout start/end time & duration (`3 / 1.5` h) — rescues session stats when a user forgets to finish a workout.
  - _Optional pre-deploy decision:_ **`B9` Web Push rest timer** (`8 / 4` h = `12 h`, bringing total to `31.5 h`) if lock-screen rest alerts are wanted at launch and VAPID keys are configured on the server.
- **Recommended v1.1 set:** Routine estimated duration (`2 / 1` h), Superset routine-editor picker + visual brackets + smooth-scroll toggle (`4 / 2` h), Live set-row PR badges & session-volume PR (`6 / 3` h), `"Same Routine"` vs. `"Any Workout"` Previous toggle (`4 / 2` h), Set-level notes & `L`/`R` unilateral UI (`4 / 2` h), Browsable monthly/yearly training calendar without shame streaks (`6 / 3` h), Full body-measurement charts (`5 / 2.5` h), Multi-week muscle distribution charts (`5 / 2.5` h), Monthly & Yearly training+nutrition reports (`8 / 4` h), Self-hosted exercise how-to diagrams (`12 / 4`–`14 / 6` h), plus PRD §12 items (Shortcuts Apple Health export, local MCP, static OpenPowerlifting percentiles) and `B9` if deferred.

## Files changed
- `docs/research/hevy-features.md` (new)
- `docs/notes/HEVY-features.md` (new)

## Commands & sources checked
- Code inspection across `apps/web/src/features/{training,progress,body,settings}` and `packages/core/src/{schema/tables,training}` on `17c08bc`, plus `git ls-tree` / `git show` on `origin/Kav1n/b6b2-readiness` and `origin/Kav1n/b8-settings` to avoid marking in-flight `B6b-2` and `B8` deliverables as missing.
- Screenrove CLI (7 calls total, well under the ~20-call budget): `get_product` (`hevy`, `detail: full`) and `get_screen_image` for `hevy-routine-sets`, `hevy-product-routine`, `hevy-product-routines`, `hevy-product-exercises`, `hevy-product-profile`, and `hevy-product-settings` (saved under gitignored `.shots/refs/`, inspected directly).
- Web searches (`search_web`, accessed 2026-12-08) across `hevyapp.com`, `help.hevyapp.com/hc/en-us`, `apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350`, and `wger` / `everkinetic` / `free-exercise-db` licensing.
- Documentation only: no `npm install`, builds, tests, or `heavy.sh` runs executed.

## Decisions made
- Kept `B9` (Web Push rest timer) separated as an explicit optional toggle in the before-deploy recommendation so Kavin can decide whether VAPID key setup should land before or after first deploy.
- Explicitly rejected failure-sensitive workout streaks under `PRD §1` / `§6.13 WB-1`, keeping only neutral browsable calendar history.
- Verified `exercisePrefs.notes` is already persisted in Dexie (`exercisePrefs.ts`) and rendered only in `WorkoutLoggerPage.tsx`'s desktop `inspectorPane`, making inline mobile pinning a zero-migration high-ROI fix.

## Open issues / unverified items
- Screenrove's Hevy capture (`2026-10-22`) covers web screens only (`feed`, `routines`, `routine builder`, `exercises`, `trainer`, `profile`, `settings`, `plans`); Hevy's mobile-only active workout logger screens could not be directly screenshot-verified and rely on Hevy Help Center / App Store descriptions plus `competitors.md`.
- Deep-link Help Center article slugs were summarized via `search_web` without direct HTTP fetch; cited top-level verified URLs (`https://www.hevyapp.com/`, `https://help.hevyapp.com/hc/en-us`, `https://apps.apple.com/app/hevy-gym-tracker-workout-log/id1458862350`) and marked specific unverified slugs accordingly.

## Recommended follow-ups
- Present `docs/research/hevy-features.md` to Kavin to select which of the 4 pre-deploy items (and optionally `B9`) to dispatch before Q1–Q4 / first deploy, and which to queue for v1.1.
