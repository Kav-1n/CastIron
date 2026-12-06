# Task R7 — Open data sources & client libraries

Read `AGENTS.md`, then `docs/task-specs/_research-common.md`, and follow both exactly.
You share the coordinator's worktree: do NOT commit/stash/reset/switch branches. Edit only:
`docs/research/data-and-libs.md` (deliverable) and `docs/notes/R7.md` (note).
Node 26 is installed: run `. .\scripts\env.ps1` then `npm view <pkg> version time.modified license` to verify npm
facts. You may download small samples to `data/cache/` (gitignored) to check formats/sizes; do not commit data.

## Goal
Pick the free/open datasets and libraries for food data, exercise data and barcode scanning, with verified
licenses, sizes, access methods and rate limits.

## Required sections (after the Executive summary)
1. **Food data** — USDA FoodData Central (Foundation, SR Legacy, FNDDS/Survey, Branded: record counts, download
   formats & sizes, URLs, license, API key requirement and limits, DEMO_KEY limits), **Open Food Facts** (API v2/v3
   product-by-barcode and search endpoints, rate limits, required User-Agent, ODbL + DbCL obligations for an app that
   caches/redistributes data, data dumps & sizes, image licenses, data-quality caveats, coverage in the US), other
   open sources worth considering (e.g. Canadian Nutrient File, UK CoFID, AUSNUT, OpenNutrition — verify licenses).
   Recommend: what to **bundle for offline search** (estimate size after trimming to needed fields, compressed),
   what to fetch at runtime, and how to merge/normalize (serving sizes, household measures/portions, per-100g basis,
   nutrient ID mapping).
2. **Offline food search on the client** — compare MiniSearch, FlexSearch, Orama, Fuse.js, and SQLite-WASM (FTS5,
   wa-sqlite/OPFS) for ~10k–400k items on iPhone Safari: index size, build time, memory, typo tolerance, ranking
   (prefer generic/common foods, user history boost). Recommendation.
3. **Exercise data** — free-exercise-db (yuhonas) (count, fields, images, license), wger (license, API, images,
   videos), exercises.json / everkinetic / others; ExerciseDB licensing status. Image/video licensing for shipping
   inside our app. Recommendation, including how to map exercises to muscle groups and equipment.
4. **Barcode scanning in iOS Safari / Home Screen PWAs** — zxing-wasm, `barcode-detector` polyfill, @zxing/browser,
   html5-qrcode, quagga2, others (paid ones only for comparison): EAN-13/UPC-A/UPC-E/EAN-8 support, speed on
   iPhone, bundle size (WASM size), license, maintenance status. Camera handling tips (constraints, torch, focus).
   Recommendation.
5. **Stack versions** — verify current stable versions + licenses via npm for: react, react-dom, vite,
   @vitejs/plugin-react, typescript, tailwindcss, @tailwindcss/vite, vite-plugin-pwa, workbox-window, dexie,
   dexie-react-hooks, @tanstack/react-router, react-router, @tanstack/react-query, zustand, zod, hono,
   @hono/node-server, drizzle-orm, better-sqlite3, vitest, @testing-library/react, @playwright/test, eslint,
   prettier, recharts, uplot, echarts, motion (framer-motion), @radix-ui/react-* or react-aria-components,
   lucide-react, date-fns, ulid/uuid (v7), @simplewebauthn/server + browser. Note any Node 26 incompatibilities
   (native modules like better-sqlite3 vs built-in `node:sqlite`).
6. **Charts for mobile** — compare Recharts, visx, uPlot, ECharts, Chart.js for touch interaction, bundle size,
   performance with 1–5k points, accessibility. Recommendation.
7. `## Open questions`.
