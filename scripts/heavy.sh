#!/usr/bin/env bash
# heavy.sh: run a heavy command (a full `npm run ci`, a full `npm run e2e`, or a Playwright run of more than one spec
# file) only when the shared build server has room. Owner's rule (2026-12-07): before a full CI or E2E run, check the
# load; if the 1-minute load average is above 12, wait for it to drop.
#
# Usage: heavy.sh <command> [args...]      for example: heavy.sh timeout 3600 npm run ci
#
# It waits, and prints why, until:
#   1. one of two server-wide slots is free (at most two of this project's heavy runs at once);
#   2. no other heavy run started in the last HEAVY_START_GAP seconds (default 120), so two waiting runs don't start
#      together before the load average shows the first one;
#   3. the 1-minute load average is at most HEAVY_MAX_LOAD (default 12).
# Then it runs the command and exits with the command's status. Unit tests, lint, typecheck, build and single-spec
# Playwright runs don't need it. On the build server,
# /home/kav1nraavii/orca/workspaces/fitnessAppAttempt/heavy.sh is a link to this file in the main checkout.
set -u
dir=${HEAVY_LOCK_DIR:-/tmp/castiron-heavy}
mkdir -p "$dir"
max_load=${HEAVY_MAX_LOAD:-12}
gap=${HEAVY_START_GAP:-120}

load1() { cut -d ' ' -f 1 /proc/loadavg; }
load_high() { awk -v l="$(load1)" -v m="$max_load" 'BEGIN { exit !(l > m) }'; }

slot=0
announced=0
while [ "$slot" -eq 0 ]; do
  for s in 1 2; do
    exec {slot_fd}>"$dir/slot$s.lock"
    if flock -n "$slot_fd"; then
      slot=$s
      break
    fi
    exec {slot_fd}>&-
  done
  if [ "$slot" -eq 0 ]; then
    if [ "$announced" -eq 0 ]; then
      echo "heavy.sh: both CI/E2E slots are busy; waiting for one to free up" >&2
      announced=1
    fi
    sleep 20
  fi
done

exec {start_fd}>"$dir/start.lock"
flock "$start_fd"
waited=0
while load_high; do
  if [ $((waited % 600)) -eq 0 ]; then
    echo "heavy.sh: $(date -u +%H:%M) UTC load $(load1) is above $max_load; waiting for it to drop" >&2
  fi
  sleep 30
  waited=$((waited + 30))
done
echo "heavy.sh: $(date -u +%H:%M) UTC load $(load1); running in slot $slot: $*" >&2
# A background sleep keeps the start lock for the settling gap; the command itself doesn't hold it.
sleep "$gap" {slot_fd}>&- &
exec {start_fd}>&-
"$@"
status=$?
flock -u "$slot_fd"
exit "$status"
