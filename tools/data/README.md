# @castiron/data

Skeleton only. **Task B2 owns this package**: the ETL that builds the food, UPC-shard and exercise bundles
described in [ADR-0006](../../docs/adr/0006-data-sources-and-licensing.md). B2 adds its own dependencies,
scripts and tests here. Generated bundles go to `apps/web/public/data/` and downloads to `tools/data/.cache/`
(both gitignored).
