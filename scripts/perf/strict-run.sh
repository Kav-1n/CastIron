#!/usr/bin/env bash
# Q4 strict performance pass — repeats every counted PRD §9 / ARCH §16 perf run in one quiet-window pass.
#
# Usage (run through the shared heavy queue so only this run and at most one other hold the host):
#   E2E_PORT=4964 scripts/heavy.sh timeout 7200 scripts/perf/strict-run.sh [--allow-loaded]
#
# Notes:
#   E2E_PORT defaults to 4964 if unset; pass your worktree port explicitly.
#   Host 1-minute load is checked once before starting (each individual runner also logs peak load).
#
# Options:
#   --require-quiet     Default. Exit 2 if 1-minute host load exceeds 12.00 before starting.
#   --allow-loaded      Allow starting when host load exceeds 12.00 (report-only / dry run).
#   --skip-data-build   Reuse existing apps/web/public/data if manifest.json already has source="full".
#   --keep-full-data    Do not restore fixture bundles after measurements finish (default: restore fixtures).

set -euo pipefail

REQUIRE_QUIET=1
SKIP_DATA_BUILD=0
KEEP_FULL_DATA=0

for arg in "$@"; do
  case "$arg" in
    --require-quiet) REQUIRE_QUIET=1 ;;
    --allow-loaded) REQUIRE_QUIET=0 ;;
    --skip-data-build) SKIP_DATA_BUILD=1 ;;
    --keep-full-data) KEEP_FULL_DATA=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 64
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$REPO_ROOT"

if [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "${HOME}/.nvm/nvm.sh"
  nvm use 26 >/dev/null
fi

export CI=
export NPM_CONFIG_FUND=false
export NPM_CONFIG_AUDIT=false
export E2E_PORT="${E2E_PORT:-4964}"
export E2E_PERF_MODE=strict

LOAD1="$(cut -d' ' -f1 /proc/loadavg 2>/dev/null || echo 0)"
echo "[strict-run] Starting Q4 strict perf pass at $(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "| host load1m=${LOAD1} | E2E_PORT=${E2E_PORT}"

if [[ "$REQUIRE_QUIET" -eq 1 ]]; then
  IS_QUIET="$(node -e "process.stdout.write(Number('${LOAD1}') <= 12 ? '1' : '0')")"
  if [[ "$IS_QUIET" != "1" ]]; then
    echo "[strict-run] ABORT: host load1m=${LOAD1} exceeds 12.00 (pass --allow-loaded to override)." >&2
    exit 2
  fi
fi

MANIFEST_PATH="apps/web/public/data/manifest.json"
HAS_FULL_DATA=0
if [[ -f "$MANIFEST_PATH" ]] && grep -q '"source":[[:space:]]*"full"' "$MANIFEST_PATH"; then
  HAS_FULL_DATA=1
fi

if [[ "$HAS_FULL_DATA" -eq 0 ]]; then
  if [[ "$SKIP_DATA_BUILD" -eq 1 ]]; then
    echo "[strict-run] ERROR: --skip-data-build set but ${MANIFEST_PATH} is not source=full." >&2
    exit 1
  fi
  AVAIL_KB="$(df -Pk /home | awk 'NR==2 {print $4}')"
  if (( AVAIL_KB < 12 * 1024 * 1024 )); then
    echo "[strict-run] ERROR: /home has less than 12 GB free (${AVAIL_KB} KiB); refusing full data:build." >&2
    exit 75
  fi
fi

# Install the restore trap only after the load, flag, and disk gates pass so early aborts
# never wipe fixture bundles or trigger an unnecessary rebuild.
restore_fixtures() {
  if [[ "$KEEP_FULL_DATA" -eq 0 ]]; then
    echo "[strict-run] Restoring fixture data bundles and rebuilding apps/web (K24)..."
    rm -rf apps/web/public/data
    npm run build
  else
    echo "[strict-run] Keeping full catalog bundles (--keep-full-data)."
  fi
}
trap restore_fixtures EXIT

if [[ "$HAS_FULL_DATA" -eq 0 ]]; then
  echo "[strict-run] Building full catalog (npm run data:build)..."
  npm run data:build
else
  echo "[strict-run] Reusing existing full catalog at ${MANIFEST_PATH}."
fi

echo "[strict-run] Building production bundle (npm run build)..."
npm run build
npm run data:check-dist

echo "[strict-run] 1/6 Initial JS bundle check + lazy chunks inventory"
npm run check:bundle
npm run perf:chunks

echo "[strict-run] 2/6 Lighthouse LCP (run 1 of 2 -> test-results/q4/lcp.json)"
timeout 900 npm run perf:lcp

echo "[strict-run] 2/6 Lighthouse LCP (run 2 of 2 -> test-results/q4/lcp-run2.json)"
LH_OUT_NAME=lcp-run2.json timeout 900 npm run perf:lcp

node -e '
const fs = require("node:fs");
const r1 = JSON.parse(fs.readFileSync("test-results/q4/lcp.json", "utf8"));
const r2 = JSON.parse(fs.readFileSync("test-results/q4/lcp-run2.json", "utf8"));
console.log("[strict-run] Lighthouse run 1 vs run 2 median LCP agreement:");
for (const c1 of r1.cases) {
  const c2 = r2.cases.find((c) => c.id === c1.id);
  const diffPct = c2 && c1.median.lcpMs > 0
    ? Math.abs(c2.median.lcpMs - c1.median.lcpMs) / Math.max(c1.median.lcpMs, c2.median.lcpMs) * 100
    : 0;
  const r2Med = (c2?.median.lcpMs ?? 0).toFixed(1);
  console.log(
    `  ${c1.id.padEnd(7)} run1=${c1.median.lcpMs.toFixed(1)}ms run2=${r2Med}ms diff=${diffPct.toFixed(1)}%`,
  );
}
'

echo "[strict-run] 2b/6 Cold Today cards paint (K98, report-only, cannot fail the gate)"
timeout 600 npm run perf:today-cards -- --project=desktop-chromium \
  || echo "[strict-run] WARN: K98 report-only step failed (rc=$?); continuing"

echo "[strict-run] 3/6 Food catalog search (full 13,390 foods)"
timeout 300 npm run perf:search -- --project=desktop-chromium
timeout 360 npm run perf:search -- --project=iphone-webkit

echo "[strict-run] 4/6 IndexedDB heavy-profile queries (all 3 projects)"
timeout 300 npm run perf:queries -- --project=desktop-chromium
timeout 360 npm run perf:queries -- --project=iphone-webkit
timeout 360 npm run perf:queries -- --project=desktop-webkit

echo "[strict-run] 5/6 Cold & warm startup (report-only, cannot fail the gate)"
timeout 300 npm run perf:startup -- --project=desktop-chromium \
  || echo "[strict-run] WARN: startup report-only step failed on desktop-chromium (rc=$?); continuing"
timeout 420 npm run perf:startup -- --project=iphone-webkit \
  || echo "[strict-run] WARN: startup report-only step failed on iphone-webkit (rc=$?); continuing"

echo "[strict-run] 6/6 Interaction latencies + set persistence (heavy profile, all 3 projects + 4x CPU)"
timeout 600 npm run perf:interactions -- --project=desktop-chromium
timeout 600 npm run perf:interactions -- --project=iphone-webkit
timeout 600 npm run perf:interactions -- --project=desktop-webkit

echo "[strict-run] Complete. Raw JSON artifacts in test-results/q4/:"
ls -lh test-results/q4/
