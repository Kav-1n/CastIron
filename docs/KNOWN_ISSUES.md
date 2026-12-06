# KNOWN ISSUES & LIMITATIONS

| # | Area | Issue | Status |
|---|---|---|---|
| K1 | Platform | No Mac in the dev environment: native iOS builds (Xcode) are not possible locally. | resolved by design — ADR-0001 (PWA-first) |
| K2 | Env | Orca-launched agents may not see the updated user PATH; always `. .\scripts\env.ps1`. | mitigated |
| K3 | Env | No Docker/WSL locally: a self-host Docker image cannot be built or tested here. Plain `node` self-host is the tested path (ADR-0004). | open |
| K4 | Data | Open Food Facts asks for a custom `User-Agent`, which browsers cannot set. Whether client-direct `fetch` from Safari is accepted is unverified (ADR-0006 tier 3). | open — verify in B5 |
| K5 | Platform | Needs a real iPhone (user): Argon2id 64 MiB timing/memory, camera barcode focus, Wake Lock past Auto-Lock, `<input switch>` haptics, standalone safe areas (R4 7-point checklist). Windows Playwright WebKit covers ~80–85%. | open — Phase 4 with user |
| K6 | Science | Before release, check against primary sources: the RTS RPE chart and the DGA 2025–2030 added-sugar figure (R5 open question 6). | open — release gate |
| K7 | Science | Strength-score thresholds, exercise conversion coefficients and freshness constants are product heuristics (R5). Shown in-app as estimates; calibrate later from OpenPowerlifting (public domain). | accepted for v1 |
| K8 | Tooling | Parallel worktrees collided on the fixed E2E port 4310 (seen in B1b). `playwright.config.ts` now derives a per-checkout port (4310–4809) and honours `E2E_PORT`. Branches cut from `205cc25` still use 4310 until they merge. | resolved on the integration branch |
| K9 | Science | The RTS RPE table is verified only through 15.5 effective reps (enough for 1–12 reps at RPE 6.5–10), and the walking stride factor in `movementKcal` is unverified (B1b). | open — release gate with K6 |
