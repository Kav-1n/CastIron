# ADR-0001: Delivery platform — one installable PWA for iPhone and desktop

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/platform.md` (R4) §1–6; user decision "iOS + desktop only, no Android" (2026-12-06)

## Context
- Targets: iPhone and desktop (Windows, macOS). Android is out of scope.
- The dev machine is Windows 11 with no Mac, no admin installs, no Docker/WSL, and the budget is $0.
- Native iOS needs Xcode (a Mac) and the $99/yr Apple Developer Program. Free Apple-ID sideloading expires every
  7 days and blocks remote push (R4 §1).
- Unsigned Tauri/Electron desktop binaries hit SmartScreen and Gatekeeper; signing costs $99–$500+/yr (R4 §3).
- Late-2026 iOS (27.2 current, 26.7 on older phones) gives Home Screen web apps what we need (R4 §2):
  - isolated storage that is exempt from Safari's 7-day ITP wipe, with up to 60% of disk;
  - VAPID Web Push at $0;
  - Screen Wake Lock in standalone mode (fixed in iOS 18.4);
  - camera via `getUserMedia`;
  - Taptic feedback from `<input type="checkbox" switch>` (iOS 18+).

## Decision
1. **Ship one React + TypeScript PWA** (ADR-0002) for both targets:
   - iPhone: Safari → Share → Add to Home Screen ("Open as Web App").
   - Desktop: Chrome/Edge install on Windows/macOS/Linux; Safari "Add to Dock" on macOS 14+.
   - It also works in a plain browser tab. On iOS a tab shows a dismissible banner that explains why installing
     matters: the 7-day storage wipe and no push in tabs.
2. **No native app, no app stores, no Tauri/Electron in the MVP.** A desktop wrapper is optional task L2 and may be
   dropped.
3. **Minimum supported iOS: 18.4.** Below that we feature-detect and degrade (no wake lock), but we don't test there.
   Desktop: the current and previous major versions of Chrome, Edge and Safari. Firefox works in a tab
   (best effort).
4. **Core features never depend on capabilities iOS lacks.** No Background Sync, no `beforeinstallprompt`, no
   `BarcodeDetector`, no `navigator.vibrate`, no HealthKit. Required handling:

   | Area | What we do |
   |---|---|
   | Install | A 2-step "Add to Home Screen" guide, shown when `!navigator.standalone && !matchMedia('(display-mode: standalone)').matches` on iOS |
   | Icons | Opaque 180×180 `apple-touch-icon`, plus 192/512 manifest icons and a maskable icon |
   | Layout | `viewport-fit=cover` + `env(safe-area-inset-*)`. Track `visualViewport` so sticky bars stay above the keyboard |
   | Storage | Call `navigator.storage.persist()` after first meaningful use. Show storage state in diagnostics |
   | Workouts | Hold Screen Wake Lock during an active workout and re-acquire it on `visibilitychange` |
   | Haptics | Set-complete toggles use `<input type="checkbox" switch>` with a `<label>` so iOS ticks |
   | Camera | Stop camera tracks on `visibilitychange→hidden` and on unmount |
   | Sync | Sync triggers per ADR-0003 §12 |
5. **Updates.** The service worker uses prompt mode: an "Update ready" toast, applied on the next launch or when the
   user taps it. **Never reload during an active workout.**
6. **Offline.** The app shell, the bundled food database, the exercise catalog and the barcode WASM are precached.
   Everything works offline except account operations, sync, and remote barcode/branded lookups.
7. **Production origin is permanent.** It will be `https://castiron.<account>.workers.dev`, or a domain the user
   already owns.
   - Storage, push subscriptions and passkeys are bound to the origin, so the origin is fixed **before** any real
     user data is stored and never changes.
   - `workers.dev` is on the Public Suffix List, so `__Host-` cookies work and no domain purchase is needed.
   - Creating the Cloudflare account and deploying both need the user's login and explicit OK.
8. **Developer HTTPS for a real iPhone.** Desktop development uses `http://localhost`, which is a secure context.
   For the Phase 4 real-device checklist, the user picks one of:
   - (a) `mkcert` on the LAN, which needs a root CA profile on the iPhone and no account;
   - (b) Tailscale HTTPS, which needs their account;
   - (c) a deployed `workers.dev` preview.

   Quick tunnels are rejected: the URL changes on every restart, which orphans Home Screen storage.
9. **In-app diagnostics drawer** (Settings → About → Diagnostics). It shows recent errors, SW and cache version,
   storage estimate and persistence, sync queue and last sync, display mode, and feature detection results. Because
   we have no Mac, this is how real iPhones are debugged.

## Consequences
- $0, with instant updates and one codebase. No review queue, no signing.
- We live inside WebKit's limits:
  - Rest-timer alerts while the phone is locked need server-scheduled Web Push (task B9, after the core). Until
    then, alerts work only while the app is open (wake lock + sound + visual cue).
  - No HealthKit until an optional Shortcut bridge (post-MVP).
  - No Apple Watch app.
- Users must install to the Home Screen to get durable storage on iOS. Onboarding has to sell that, and sync is the
  backstop.

## Alternatives
- **Native SwiftUI:** needs a Mac + $99/yr; sideloads expire in 7 days.
- **Capacitor/Expo iOS builds:** same signing barrier; EAS free builds still need an Apple account for devices.
- **Tauri/Electron desktop:** signing costs; nothing we need (tray, global hotkeys) justifies them.
- **Flutter web:** larger runtime, weaker accessibility/DOM integration, no benefit over React here.

## Verification
| Owner | Check |
|---|---|
| B0/Q1 | Playwright WebKit `iPhone 15 Pro` + Chromium desktop projects in the test suite (`npx playwright install webkit`). |
| B8 | Install guide, icons, safe areas, `visualViewport` handling, update toast, diagnostics drawer. |
| B6 | Wake Lock during workouts; `switch` checkbox on set completion. |
| Q1 + user | The R4 7-point real-iPhone checklist (K5). |
