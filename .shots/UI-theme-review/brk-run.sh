#!/usr/bin/env bash
# Re-review 1: break sets B, F, C, D, each on a clean tree: break, build, run the guarding test, restore.
cd /home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-theme-review || exit 1
source ~/.nvm/nvm.sh >/dev/null && nvm use 26 >/dev/null
export CI= NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false E2E_PORT=4969
R=/tmp/uitr-rr1-brkBFCD.log
: > $R
run() { # set spec grep
  python3 .shots/UI-theme-review/brk.py restore
  python3 .shots/UI-theme-review/brk.py "$1"
  echo "=== set $1: $(git status --short | tr '\n' ' ')" >> $R
  nice -n 10 timeout 600 npm run build > /tmp/uitr-rr1-b$1.log 2>&1; echo "build $?" >> $R
  timeout 300 npx playwright test "$2" --project=desktop-chromium --workers=1 -g "$3" >> $R 2>&1; echo "exit $?" >> $R
}
run B e2e/theme.spec.ts "ChartContainer redraws"
echo "--- set B smoke" >> $R
timeout 300 npx playwright test e2e/smoke.spec.ts --project=desktop-chromium --workers=1 -g "follows OS" >> $R 2>&1; echo "exit $?" >> $R
run F e2e/smoke.spec.ts "follows OS"
run C e2e/theme.spec.ts "ChartContainer redraws"
run D e2e/theme.spec.ts "ChartContainer redraws"
python3 .shots/UI-theme-review/brk.py restore
echo "=== restored: $(git status --short | tr '\n' ' ')" >> $R
