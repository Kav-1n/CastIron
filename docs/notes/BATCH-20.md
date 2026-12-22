# Batch 20 pre-merge checks

Local merges on `Kav1n/batch-20` from `90f587f0`. All ten author tips were ancestors of the pinned review tips.

- 583ce279 Merge Kav1n/clock-parse-review (a52e8e20) into batch 20: CLOCK-PARSE
- a553bf65 Merge Kav1n/wipe-xtab-review (e8325d1a) into batch 20: WIPE-XTAB
- d432c73a Merge Kav1n/test-fd9-type-review (319aa55f) into batch 20: TEST-FD9-TYPE
- 59089af9 Merge Kav1n/k99-ready-review (f640c969) into batch 20: K99-READY
- 4eaed230 Merge Kav1n/pal-note-review (5cd18d56) into batch 20: PAL-NOTE
- bf030aa6 Merge Kav1n/catalog-notice-review (1f560aec) into batch 20: CATALOG-NOTICE
- 04806771 Merge Kav1n/perf-k96c-review (ef531896) into batch 20: PERF-K96C
- 345850da Merge Kav1n/perf-k96d-review (a38a753c) into batch 20: PERF-K96D
- bec3a013 Merge Kav1n/perf-chunks-review (5ff5e27a) into batch 20: PERF-CHUNKS
- ea05c801 Merge Kav1n/wipe-epoch-review (66d1d43e) into batch 20: WIPE-EPOCH

## Conflicts

- In apps/web/vite.config.ts, kept PERF-CHUNKS groups and added catalogExerciseList and versionedRead to schema-zod.
- In OnboardingPage.tsx, retained PROFILE_STEP_INTRO, the transition timeout and suspense fallback. Removed the unused LoadedOnboarding import and kept writeInitial.
- No other conflicts.

## Checks

Port 4964. Logs in the worktree under `.shots/b20/`.

Changed-file Prettier passed after excluding deleted paths (the first invocation included two deleted catalogBanner files). Incremental typecheck and LINT_BASE=90f587f0 npm run lint:changed passed (83 files).
