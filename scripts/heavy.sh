#!/usr/bin/env bash
# heavy.sh: send a heavy run through the shared heavy-run queue of the build server.
# Usage: heavy.sh <command> [args...]    e.g. heavy.sh timeout 3600 npm run ci      (also: --status, --help)
#
# Heavy means: a full `npm run ci`, a full E2E or Playwright suite, a Playwright run of more than one spec file,
# a coverage run, and repeat or flake loops (`--repeat-each`, 10x or 20x loops). Unit tests, lint, typecheck,
# build and single-spec Playwright runs don't need it.
#
# The queue lives outside this repo, in /home/kav1nraavii/orca/shared/heavy.sh (see README.md next to it). It is
# shared by every project on the server: at most 2 heavy runs at a time, first come, first served.
shared=/home/kav1nraavii/orca/shared/heavy.sh
if [ -x "$shared" ]; then
  exec "$shared" "$@"
fi
if [ $# -eq 0 ]; then
  echo "Usage: heavy.sh <command> [args...]" >&2
  exit 2
fi
echo "heavy.sh: the shared queue isn't installed on this machine; running directly" >&2
exec "$@"
