# Task R4 — Platform & delivery research (iOS + desktop from a Windows-only machine)

Read `AGENTS.md`, then `docs/task-specs/_research-common.md`, and follow both exactly.
You share the coordinator's worktree: do NOT commit/stash/reset/switch branches. Edit only:
`docs/research/platform.md` (deliverable) and `docs/notes/R4.md` (note).

## Context & constraints (hard)
- Developer machine: **Windows 11 laptop, no Mac, no WSL**, Node 26 LTS + Python 3.12 available.
- No paid services: assume **no Apple Developer Program membership ($99/yr)** unless research shows a free path
  is impossible for a requirement; if a feature needs it, say exactly which and what it costs.
- Targets: **iPhone (iOS) + desktop (Windows, macOS)** with synced data. Android out of scope.
- Coordinator's current lean (validate or challenge with evidence): a **PWA-first** app (React + Vite, offline
  via service worker, local data in IndexedDB) installed to the iOS Home Screen and as a desktop PWA, optionally
  wrapped later for desktop (Tauri/Electron).

## Required sections (after the Executive summary)
1. **iOS delivery options** compared for our constraints: PWA, Capacitor, Expo/React Native (Expo Go, EAS Build
   free tier), Tauri 2 mobile, Flutter, Swift native. For each: can it be built and installed on a real iPhone from
   Windows for free? Mac/Xcode requirement, cloud build options (e.g. EAS, GitHub Actions macOS runners: free
   minutes for private vs public repos), signing/provisioning limits (free Apple ID 7-day certs), App Store/TestFlight
   requirements, update story. Clear recommendation.
2. **iOS PWA capabilities & limits as of late 2026** (identify the current iOS/Safari version). Verify each with
   WebKit/Apple docs, caniuse, or reputable testing (e.g. firt.dev / web.dev): Home Screen install flow; standalone
   display; storage quota & eviction rules for Home Screen web apps (7-day script-writable storage cap and whether
   it applies; `navigator.storage.persist()`); IndexedDB and OPFS reliability; Web Push (iOS 16.4+) requirements;
   Badging API; camera via `getUserMedia` in standalone mode (and known bugs); `BarcodeDetector` support; Screen
   Wake Lock (needed during workouts); Vibration/haptics; Web Share; Background Sync / Periodic Sync; file
   import/export; manifest features (shortcuts, icons, splash screens, `apple-touch-icon`, status bar); safe areas;
   keyboard/viewport quirks; EU/DMA status of Home Screen web apps; HealthKit (not available to the web?) and any
   workaround (e.g. iOS Shortcuts automations posting to an HTTPS endpoint). Give a table: capability | supported? |
   since version | caveats | source.
3. **Desktop delivery** — installable PWA (Chrome/Edge on Windows, Safari "Add to Dock" on macOS) vs Tauri 2 vs
   Electron: Windows build prerequisites (Rust, MSVC Build Tools — admin needed?), bundle size, auto-update, code
   signing costs/SmartScreen warnings, offline, OS integrations (tray, notifications, global shortcut).
   Recommendation (PWA-only first vs wrapper now).
4. **Testing iOS behaviour from Windows** — Playwright WebKit on Windows (fidelity vs real Safari), device emulation,
   remote/real-device options that are free; what must be verified on a real iPhone.
5. **Getting the app onto the user's iPhone during development** — HTTPS is required for service workers and the
   camera. Free options: LAN with local CA (mkcert) + iOS profile trust, Tailscale HTTPS, Cloudflare Quick Tunnels
   (`trycloudflare.com`, no account), static hosting. Pros/cons and what needs the user's accounts.
6. **Recommendation** — the delivery architecture you'd choose and the top risks with mitigations.
7. `## Open questions`.
