# Platform & Delivery Research — iOS + Desktop from a Windows-Only Machine

_Research date: 2026-12-06 · Task: R4_

## Executive summary

- **Validate PWA-first:** Under our constraints (Windows 11, no Mac, no WSL, $0 budget, no $99/yr Apple Developer Program), an **installable Progressive Web App (React + TypeScript + Vite)** is the **only** path that delivers a permanent, non-expiring, push-capable, instant-updating app to a real iPhone and both desktop OSes for $0.
- **Native/hybrid iOS wrappers hit Apple's signing wall without $99/yr:** Cloud CI (`macos-latest` on GitHub Actions or Codemagic) can compile unsigned `.ipa` bundles for Capacitor, React Native/Expo, Tauri 2, Flutter, or Swift, and Windows sideloaders (Sideloadly/AltStore) can sign them with a free Apple ID—but Personal Team profiles **expire every 7 days**, cap devices to **3 sideloaded apps**, **block APNs remote push**, and bar TestFlight/App Store. Expo Go avoids builds, but locks us inside an unbranded container with zero custom native modules.
- **Late-2026 iOS PWAs (iOS 27.2 / Safari 27) cover Sixgill's core workouts & nutrition:** WebKit Bug 254545 was fixed in **iOS 18.4**, enabling **Screen Wake Lock** in standalone Home Screen apps; **VAPID Web Push** and **Badging** work at $0 without an Apple Developer account; Home Screen apps get up to **60% disk quota** and bypass Safari's **7-day script-storage eviction**; and `<input type="checkbox" switch>` fires Taptic feedback on iOS 18+.
- **Three iOS web gaps have clean mitigations:** `BarcodeDetector` remains unsupported (use ZXing-C++ WASM over `getUserMedia`), Background Sync is absent (IndexedDB outbox + flush on `visibilitychange`/`online` + server-scheduled VAPID Push for backgrounded rest timers), and HealthKit lacks a web API (bridge via iOS Shortcuts `Find Health Samples` → HTTPS `POST`).
- **Desktop should also ship PWA-first, deferring Tauri 2 (`L2`):** Unsigned Tauri/Electron installers trigger **Windows SmartScreen** ($120–$500+/yr) and **macOS Gatekeeper** ($99/yr) blocks; HTTPS PWAs install cleanly at $0.

---

## 1. iOS delivery options from a Windows-only machine ($0 budget)

Apple's iOS SDK, `xcodebuild`, Simulator, and native signing toolchain run exclusively on macOS ([Apple Account Help](https://developer.apple.com/help/account/basics/about-your-developer-account/), [Tauri Prerequisites](https://v2.tauri.app/start/prerequisites/)). Verified constraints from Windows 11 with $0 spend as of 2026-12-06:

- **GitHub Actions macOS runners:** **100% free** on **public** repos (`macos-latest`). Private repos on GitHub Free get 2,000 base min/month, but standard macOS runners carry a ~**10× multiplier** ($0.062/min vs $0.006/min Linux), yielding only **~200 macOS min/month** (~10–15 builds) ([GitHub Actions Billing](https://docs.github.com/billing/managing-billing-for-github-actions/about-billing-for-github-actions)).
- **Codemagic free tier:** **500 free build min/month** on Mac mini M2 VMs for personal solo accounts ([Codemagic Pricing](https://docs.codemagic.io/billing/pricing/)).
- **Expo EAS Build free tier:** **15 iOS + 15 Android builds/month** (low priority, 1 concurrency, 45-min timeout) ([Expo Pricing](https://expo.dev/pricing)). **Blocker:** EAS Build **cannot** sign an `.ipa` for a physical iPhone without a $99/yr Apple Developer account; without it, EAS only targets the macOS Simulator ([Expo Guide](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid), [EAS iOS Docs](https://docs.expo.dev/tutorial/eas/ios-production-build/)).
- **Free Apple ID (Personal Team) limits:** Compiling an unsigned `.ipa` in cloud CI (`CODE_SIGNING_ALLOWED=NO`) and sideloading on Windows via Sideloadly/AltStore (requires Apple iTunes + iCloud drivers and user Apple ID + 2FA) hits rigid Apple limits: (1) **7-day certificate expiry** (app stops launching weekly unless re-signed), (2) max **3 active sideloaded apps**/device and 10 App IDs/week, (3) **no APNs remote push**, **no Associated Domains**, **no watchOS companion**, and (4) **no TestFlight or App Store** ([Apple Account Help](https://developer.apple.com/help/account/basics/about-your-developer-account/)). Basic local **HealthKit** works on Personal Teams ([Apple HealthKit Docs](https://developer.apple.com/documentation/xcode/configuring-healthkit-access)).

| Option | Real iPhone from Win for $0? | Mac / Xcode? | Free cloud build | Free signing & runtime limits | TestFlight / App Store | Update story ($0) | Desktop code reuse |
|---|---|---|---|---|---|---|---|
| **PWA (Home Screen)** | **Yes — permanent, no sideload** | **No** | Any static/Node host | No 7-day expiry; VAPID Push works; no native HealthKit/BLE | Wrap later via Capacitor + $99/yr | **Instant** via Service Worker | **100%** (single React + Vite app) |
| **Capacitor** | Weekly sideload hack only | Yes (cloud CI) | GH Actions / Codemagic unsigned `.ipa` | **7-day expiry** (Sideloadly/AltStore); max 3 apps; **no Push** | Needs $99/yr Apple Dev | Weekly rebuild + re-sideload | ~95% UI reuse ([Capacitor Docs](https://capacitorjs.com/docs/ios)) |
| **Expo / RN (Expo Go)** | **Yes**, inside **Expo Go** only | No (Expo Go); Yes (Dev Builds) | Local bundler; EAS blocked on device w/o $99/yr | Unbranded Expo Go shell; **no custom native modules** ([Expo FAQ](https://docs.expo.dev/faq/)) | Needs $99/yr + EAS Build | Live JS while server runs; no standalone offline app | Partial via RN Web (weaker desktop CSS) |
| **Tauri 2 Mobile** | Weekly sideload hack only | Yes (`xcodebuild` + CocoaPods + Rust) | GH Actions `macos-latest` unsigned `.ipa` | **7-day expiry**; max 3 apps; **no Push**; small iOS plugin set | Needs $99/yr Apple Dev | Weekly rebuild + re-sideload | High UI reuse; blind Rust-iOS debugging ([Tauri](https://v2.tauri.app/start/prerequisites/)) |
| **Flutter** | Weekly sideload hack only | Yes (cloud CI) | Codemagic (500m/mo) / GH Actions | **7-day expiry**; max 3 apps; **no Push** | Needs $99/yr Apple Dev | Weekly rebuild + re-sideload | Dart rewrite ([Flutter Docs](https://docs.flutter.dev/deployment/ios)) |
| **Swift Native** | Weekly sideload hack only | **Hard Yes** (unusable blind on Win) | GH Actions unsigned `.ipa` | **7-day expiry**; max 3 apps; **no Push** | Needs $99/yr Apple Dev | Weekly rebuild + re-sideload | **0% on Windows** |

**Recommendation:** **Choose PWA.** A daily workout/food logger cannot die mid-gym on day 7 when away from the Windows PC. Moreover, an iOS Home Screen PWA at $0 supports **VAPID remote push**, whereas a $0 sideloaded native app cannot use APNs at all. Wrapping our React + Vite bundle in Capacitor later if the user ever buys an Apple Developer membership ($99/yr) is purely additive.

---

## 2. iOS PWA capabilities & limits as of late 2026

As of **2026-12-06**, Apple's current stable release is **iOS 27.2 / 27.2.1** (shipped November 9, 2026; iOS 27 debuted September 14, 2026; iOS 27.3 is in beta) with **Safari 27**, while older iPhones receive **iOS 26.7.3** (Apple jumped from iOS 18 to year-based iOS 26 in September 2025) ([Apple Releases](https://support.apple.com/en-us/100100)).

### Key engineering takeaways

- **Install flow & iOS 26+ default:** WebKit has no `beforeinstallprompt`. Users tap **Share → Add to Home Screen** in Safari (or iOS Chrome/Edge). Since **iOS 26**, the sheet includes an **"Open as Web App"** toggle enabled by default ([firt.dev](https://firt.dev/notes/pwa-ios/)). Detect `!navigator.standalone && !matchMedia('(display-mode: standalone)').matches` to display a 2-step install banner.
- **Storage quota & 7-day cap:** Safari's ITP wipes script-writable storage (IndexedDB, OPFS, Cache, LocalStorage) in browser tabs after **7 days without interaction**, but **Home Screen web apps run in an isolated partition and are exempt** ([WebKit Storage Policy](https://webkit.org/blog/14403/updates-to-storage-policy/)). Since Safari 17, standalone apps get up to **60% of disk space per origin** (80% overall). Call `navigator.storage.persist()` to guard against low-disk LRU eviction, and pair with cloud sync + JSON/CSV export.
- **Screen Wake Lock (fixed in iOS 18.4):** `navigator.wakeLock.request('screen')` previously failed silently in standalone Home Screen apps ([WebKit Bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)). Apple fixed Bug 254545 in **iOS 18.4**, so standalone Wake Lock works across iOS 18.4+, 26, and 27. Always re-acquire on `visibilitychange` (`visible`).
- **Web Push & background rest timers:** Standard W3C Push + VAPID works in Home Screen apps since **iOS 16.4** with **$0 / no Apple Developer account** ([WebKit Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). Because iOS suspends background JS timers within ~5–30s when locked, fire `POST /api/timers/schedule` to our sync server when a rest timer starts so the backend delivers a VAPID Push at `T=0` if backgrounded.
- **Camera & barcodes:** `BarcodeDetector` remains unsupported on iOS Safari 27 ([caniuse](https://caniuse.com/barcode-detector)). Use `getUserMedia({ video: { facingMode: 'environment' } })` + **`barcode-detector` (ZXing-C++ WASM)** in a Web Worker (~15 fps). Explicitly call `track.stop()` on `visibilitychange`/unmount to avoid standalone frozen-stream bugs.
- **Haptics:** `navigator.vibrate()` is unsupported ([caniuse](https://caniuse.com/vibration)), but Safari 18+ `<input type="checkbox" switch>` ([WebKit Safari 18](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/)) fires a native Taptic tick when toggled via an associated `<label>` on set completion.
- **EU/DMA & HealthKit:** Home Screen web apps remain fully supported in the EU on WebKit after Apple's March 2024 iOS 17.4 reversal ([Apple EU Docs](https://developer.apple.com/support/browser-choice-screen/)). HealthKit has no web API; bridge via an **iOS Shortcut** (`Find Health Samples` → HTTPS `POST`) bound to **App Opened** (`Run Immediately`), because iOS blocks HealthKit reads while the phone is locked ([Apple Shortcuts](https://support.apple.com/guide/shortcuts/intro-to-automation-shortcuts-apd690170742/ios)), plus Apple Health `export.zip` import.

### iOS 27 / Safari 27 capability matrix

| Capability | Supported? | Since version | Caveats & Sixgill handling | Source |
|---|---|---|---|---|
| **Home Screen install** | Yes (manual) | iOS 1.1.3 (toggle iOS 26) | No `beforeinstallprompt`; Share → Add to Home Screen ("Open as Web App" ON by default in iOS 26+) | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **Standalone display** | Yes | iOS 13+ | Isolated storage/cookies; no Picture-in-Picture in standalone ([Bug 303885](https://bugs.webkit.org/show_bug.cgi?id=303885)) | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **Quota & 7-day cap** | **Exempt** | iOS 17.0 | Up to **60% disk/origin**; Home Screen apps bypass Safari's 7-day ITP wipe | [WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| **`storage.persist()`** | Partial / Yes | iOS 15.2 / 17.0 | Guards against low-disk LRU purge when granted; does not bypass 7-day cap in regular tabs | [WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| **IndexedDB** | Yes | iOS 10+ (stable 15+) | Reliable for 50–200 MB Dexie stores; handle `versionchange`/reconnect after suspend | [WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| **OPFS** | Yes | iOS 15.2 (`SyncAccess` 15.4) | Fast Worker file I/O (supports SQLite WASM); shares origin quota | [caniuse](https://caniuse.com/native-filesystem-api) |
| **Web Push (VAPID)** | **Yes** | iOS 16.4 | **Standalone only**; user gesture required; **$0 (no Apple Dev account)** | [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| **Badging API** | Yes | iOS 16.4 | Standalone only; requires notification permission | [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| **`getUserMedia` camera** | Yes | iOS 13.4 (standalone) | Needs HTTPS + user tap; teardown tracks on `visibilitychange` to prevent freeze | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **`BarcodeDetector`** | **No** | — | Disabled on iOS; use `barcode-detector` (ZXing-C++ WASM) in a Web Worker | [caniuse](https://caniuse.com/barcode-detector) |
| **Screen Wake Lock** | **Yes** | iOS 16.4 (**fixed 18.4**) | Bug 254545 fixed in iOS 18.4; re-acquire on `visibilitychange` | [Bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545) |
| **Vibration / Haptics** | Workaround | iOS 18.0 (`switch`) | No `navigator.vibrate()`; toggle `<label>` on `<input type="checkbox" switch>` | [caniuse](https://caniuse.com/vibration), [WebKit](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/) |
| **Web Share** | Yes (L2) | iOS 12.2 (files 15+) | Shares URLs, workout images, and JSON/CSV backups to native Share Sheet | [caniuse](https://caniuse.com/web-share) |
| **Background / Periodic Sync** | **No** | — | Unsupported in WebKit; flush IndexedDB sync queue on `online`/`focus`/`visibilitychange` | [caniuse](https://caniuse.com/background-sync) |
| **File import / export** | Classic only | iOS 13+ | `<input type="file">`, `<a download>`, Web Share work; `showOpenFilePicker` unsupported | [caniuse](https://caniuse.com/native-filesystem-api) |
| **Icons & `apple-touch-icon`** | Yes | Manifest 15.4+ | Ship opaque **180×180 PNG** `<link rel="apple-touch-icon">` (alpha renders black) + 192/512 PNGs | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **Splash & Shortcuts** | Legacy / No | — | Manifest `shortcuts` ignored; use `<link rel="apple-touch-startup-image" media="…">` | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **Status bar & Safe areas** | Yes | iOS 11+ / 15+ | `viewport-fit=cover` + `env(safe-area-inset-*)` + `<meta name="theme-color">` | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **Keyboard / Viewport** | Quirky | `dvh` 15.4+ | `interactive-widget` ignored; track `window.visualViewport` to keep inputs/bars clear of keyboard | [firt.dev](https://firt.dev/notes/pwa-ios/) |
| **EU / DMA status** | **Yes** | Kept iOS 17.4+ | Preserved on WebKit in EU across iOS 17.4, 18.2, 26, and 27 | [Apple](https://developer.apple.com/support/browser-choice-screen/) |
| **HealthKit** | **No** (Web) | — | Optional iOS Shortcut (`Find Health Samples` → HTTPS `POST` when unlocked) + `export.zip` | [Apple](https://support.apple.com/guide/shortcuts/intro-to-automation-shortcuts-apd690170742/ios) |

---

## 3. Desktop delivery (Windows 11 + macOS)

Local audit on this Windows 11 laptop confirmed Node 26.14.0 and Python 3.12 are available user-locally, while **`rustc`/`cargo` and MSVC `cl.exe` are not installed**.

| Dimension | Desktop PWA (Chrome/Edge on Win; Safari "Add to Dock" / Chrome on macOS) | Tauri 2 (`v2.x`) | Electron |
|---|---|---|---|
| **Win build prerequisites & Admin?** | Node 26 only (**installed, no admin**). | `rustup` (no admin) + **MSVC C++ Build Tools & Win SDK** (official installer **needs UAC Admin** + ~5 GB; non-admin needs `portable-msvc.py`/`cargo-xwin`) ([Tauri Docs](https://v2.tauri.app/start/prerequisites/)). WebView2 is built into Win 11. | Prebuilt binaries (**no admin, no C++ tools** unless native Node addons are added). |
| **macOS build from Win?** | **Zero build** — Safari **File → Add to Dock** (macOS Sonoma 14+ / Sequoia 15 / Tahoe 26+) or Chrome ([Apple Docs](https://support.apple.com/en-us/104996)). | Needs GitHub Actions `macos-latest` runner. | Needs GitHub Actions `macos-latest` runner. |
| **Bundle size** | **0 MB** wrapper (~1–3 MB cached assets). | **~2–8 MB** via OS WebView2 (`offlineInstaller` adds ~127–150 MB) ([Tauri Installer](https://v2.tauri.app/distribute/windows-installer/)). | **~85–150+ MB** installer (~250+ MB unpacked). |
| **Code signing & OS warnings** | **$0 — zero SmartScreen or Gatekeeper blocks.** | **Major $0 blocker:** Unsigned `.exe`/`.msi` hits **Windows SmartScreen** (~$9.99/mo Azure Artifact Signing or $200–$500+/yr OV/EV cert). Unsigned macOS `.dmg` is **blocked by Gatekeeper** on Sequoia+ (**$99/yr** Apple Developer ID + notarization required). | Identical SmartScreen ($120–$500+/yr) and macOS Gatekeeper ($99/yr) blocks. |
| **Auto-update** | Instant via Service Worker (`vite-plugin-pwa`). | `tauri-plugin-updater` (`latest.json` + Ed25519 `.sig` on GH Releases) ([Tauri Updater](https://v2.tauri.app/plugin/updater/)). | `electron-updater` (Squirrel.Mac requires $99/yr cert). |
| **Offline & OS features** | Offline Cache + IndexedDB/OPFS; OS notifications, macOS Focus Modes, Dock badges. No tray/global hotkeys. | Offline bundled assets; system tray, global shortcuts, arbitrary filesystem. | Offline bundled assets; system tray, global shortcuts, full Node OS access. |

**Recommendation:** **Ship Desktop PWA-only first; keep Tauri 2 strictly optional in Phase 5 (`L2`).** Sixgill needs neither global hotkeys nor a background tray daemon, whereas unsigned desktop binaries trigger OS malware blocks unless we break our $0 budget.

---

## 4. Testing iOS behaviour from Windows

- **Playwright WebKit on Windows:** `%LOCALAPPDATA%\ms-playwright` currently has `chromium-1255` only—Task `B0`/`Q1` must run `npx playwright install webkit` (no admin). Playwright ships an upstream Windows WebKit port (WinCairo lineage) ([Playwright Browsers](https://playwright.dev/docs/browsers)) with `devices['iPhone 15 Pro']` emulation (`393×852`, DPR 3, touch) ([Playwright Emulation](https://playwright.dev/docs/emulation)). It catches ~80–85% of JS/JSCore, CSS Grid/Flexbox, Service Worker, and IndexedDB issues, **but cannot replicate**: (1) CoreText/Metal rendering & momentum scroll, (2) standalone WebClip lifecycle & Dynamic Island `safe-area-inset-*` (evaluates to `0px` unless mocked), (3) iOS virtual keyboard `visualViewport` slide-up physics, or (4) real camera autofocus, VAPID Push via APNs, `<input switch>` haptics, and Safari ITP.
- **Remote inspection & cloud options:** Open-source [`ios-webkit-debug-proxy`](https://github.com/google/ios-webkit-debug-proxy) bridges USB-connected iPhones (*Settings → Apps → Safari → Advanced → Web Inspector*) to Chrome DevTools on `localhost:9222`, though WebKit protocol drift can be flaky—so **ship a built-in diagnostics/log drawer** in Sixgill (capturing console errors, SW status, quota, and sync queue) for zero-Mac debugging. BrowserStack's Open-Source plan is free only for approved public repos; trial tiers elsewhere (~15–60 min) are too small for CI.
- **Mandatory real-iPhone verification checklist (`Q1`/`Q3`):** (1) Add to Home Screen icon/splash + Dynamic Island/bottom safe areas; (2) `inputmode="decimal"` keyboard vs sticky workout bars (`visualViewport`); (3) `getUserMedia` + ZXing WASM barcode focus & lock/unlock recovery; (4) standalone Screen Wake Lock past Auto-Lock timeout; (5) VAPID Push lock-screen rest-timer delivery; (6) airplane-mode workout/meal logging + reconnect sync; (7) `<input switch>` Taptic tick.

---

## 5. Getting the app onto the user's iPhone during development

Non-`localhost` HTTP (`http://192.168.x.x:5173`) is an insecure context on iOS, disabling **Service Workers, `getUserMedia` camera, Web Push, `crypto.subtle`, OPFS, and Wake Lock**. Untrusted self-signed certs (`@vitejs/plugin-basic-ssl`) also fail because WebKit refuses Service Worker registration unless the root CA is OS-trusted. (`mkcert`, `tailscale`, and `cloudflared` are not yet installed on this machine.)

| Option | User account? | Win admin? | Stable origin? | Reachability | Key pros & caveats |
|---|---|---|---|---|---|
| **1. LAN + `mkcert` + iOS Trust** ([mkcert](https://github.com/FiloSottile/mkcert)) | **None** | **No** (portable `.exe`) | **High** (LAN IP / `.local`) | Home Wi-Fi (instant HMR) | Install `rootCA.pem` on iPhone + toggle ON *Settings → General → About → Certificate Trust Settings* ([Apple 102390](https://support.apple.com/en-us/102390)). |
| **2. Tailscale HTTPS** ([Tailscale](https://tailscale.com/docs/features/tailscale-funnel)) | Free Personal (6 users) ([Pricing](https://tailscale.com/pricing)) | **Yes** (Win client) | **Permanent** (`*.ts.net`) | **Wi-Fi + gym cellular** | Real Let's Encrypt cert (no iOS CA profile); private WireGuard mesh; hostname logged in public CT. |
| **3. Cloudflare Quick Tunnels** ([Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)) | **None** | **No** (`cloudflared.exe`) | **New URL every restart!** | Anywhere while laptop runs | **Orphans Home Screen PWA, IndexedDB, camera grant & Push on every restart!** 200 req cap; no SSE. Use only for ad-hoc checks. |
| **4. Static/Edge Hosting** (CF Pages / GH Pages) | GitHub / Cloudflare (ask user) | **No** | **Permanent** (`*.pages.dev`) | **24/7 (laptop off)** | Trusted TLS; ~30s deploy cycle instead of HMR; ideal for real gym dogfooding. |

**Dev workflow:** Use portable **`mkcert`** for zero-account daily LAN HMR with a stable origin, and transition to **Tailscale HTTPS** or **Cloudflare Pages** (with user login approval) for gym testing away from home Wi-Fi.

---

## 6. Recommendation & top risks

**Architecture:** Ship a **single React + TypeScript + Vite PWA** (`vite-plugin-pwa`/Workbox) installed to the iOS Home Screen and Desktop (Chrome/Edge + macOS Safari Dock), backed by isolated standalone IndexedDB/OPFS + `navigator.storage.persist()` + HTTPS sync outbox, server-scheduled VAPID Web Push for backgrounded rest timers, `navigator.wakeLock` for foreground workouts, and `barcode-detector` (ZXing-C++ WASM) in a Web Worker. Defer Tauri 2 to `L2`.

| # | Top risk | Mitigation |
|---|---|---|
| 1 | User runs in Safari tab instead of Home Screen (hits 7-day ITP wipe, loses Push) | Detect non-standalone mode on iOS; show 2-step Add to Home Screen guide, call `storage.persist()`, and continuously sync to server. |
| 2 | iOS suspends background JS timers (~5–30s), silencing locked-screen rest timers | Hold `navigator.wakeLock` while foregrounded + schedule cancellable server VAPID Web Push (`fireAt`) when rest timer starts. |
| 3 | Missing native `BarcodeDetector` + camera stream freeze on app switch | Lazy-load ZXing-C++ WASM Worker; stop tracks on `visibilitychange` (`hidden`) and unmount; fast text/recent-food fallback. |
| 4 | iOS software keyboard shifts/obscures bottom nav or set inputs | Bind layout offsets to `window.visualViewport` `resize`/`scroll` and hide bottom tab bar while inputs hold focus. |
| 5 | Windows Playwright WebKit misses hardware/standalone Safari quirks | Pair Chromium + WebKit CI (`iPhone 15 Pro`) with an in-app diagnostics drawer and the 7-point physical-iPhone gate in `Q1`. |
| 6 | No web HealthKit access | Provide an opt-in iOS Shortcut (`Find Health Samples` → HTTPS `POST` on *App Opened*) + Apple Health `export.zip` importer. |

---

## Open questions

1. **Minimum iOS target:** Can we set **iOS 18.4+** as our minimum supported iOS floor (guaranteeing standalone Screen Wake Lock, `<input switch>` haptics, 60% storage quota, and `dvh`), given current iOS is 27.2?
2. **Dev HTTPS preference:** Does the user prefer zero-account **`mkcert` on LAN** (installing a local CA profile on iPhone) or **Tailscale HTTPS** (uses their Tailscale account, works over cellular at the gym)?
3. **Permanent production origin (`R6`):** Which stable HTTPS hostname (e.g., Cloudflare Pages `*.pages.dev` or a user-owned domain) will anchor Sixgill so origin-bound Home Screen storage, VAPID subscriptions, and passkeys never migrate?
4. **Rest-timer Push endpoint (`R6`/`B3`):** Should MVP backend (`B3`) include `/api/timers/schedule` + `/api/timers/cancel` for backgrounded iOS workout rest alerts?
5. **HealthKit Shortcut scope (`P1`):** Include the iOS Shortcut webhook + `export.zip` importer in MVP (`B8`) or post-MVP?
