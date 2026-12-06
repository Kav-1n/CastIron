# @castiron/data

Offline data-pipeline workspace (`ARCHITECTURE.md` §11, [ADR-0006](../../docs/adr/0006-data-sources-and-licensing.md)).

- `sources.json`: pinned download URLs, SHA-256 digests, licenses and retrieval dates.
- `.cache/`: gitignored raw dataset cache verified by SHA-256 on every run.
- `aliases.csv` & `curation/*.csv`: CC0 / Unlicense food search aliases, exercise overrides and additions.
- `fixtures/`: deterministic strict subset of the full bundles (`<= 1 MB` total) used by `npm run data:ensure` and CI.
- `reports/`: committed size, drop-reason and shard-distribution reports from `npm run data:build`.
