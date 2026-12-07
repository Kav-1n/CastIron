# SRV-heavy-queue: one shared heavy-run queue for the build server

## Outcome

Done. Every heavy run on the server, from Castiron or NotEnoughNotes, can go through one queue:
`/home/kav1nraavii/orca/shared/heavy.sh` (outside any repo). At most 2 heavy runs at once, the rest wait in a
first-come-first-served line. The old load-average gate and 120-second start gap are gone.
`scripts/heavy.sh` is now a short wrapper that execs the shared script, and the
`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/heavy.sh` symlink points straight at it, so every worker's
existing call path keeps working. Nothing is committed.

## Files

- `/home/kav1nraavii/orca/shared/heavy.sh` (755): the queue.
- `/home/kav1nraavii/orca/shared/heavy-test.sh` (755): 41 checks, own temp lock dir, about 25 seconds.
- `/home/kav1nraavii/orca/shared/README.md`: what it is, what is heavy, usage, env overrides, `--status`, exit 75,
  thread caps (Playwright `--workers=2`, Vitest `--maxWorkers=2`).
- `scripts/heavy.sh` (repo, replaced): wrapper with the header comment. If the shared script is executable it
  execs it; otherwise it prints "heavy.sh: the shared queue isn't installed on this machine; running directly" and
  execs the command. Written as `scripts/.heavy.sh.new`, then `mv -f` (the three running old copies were not edited).
- Symlink `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/heavy.sh` repointed atomically (`ln -s` + `mv -T`).
- `docs/notes/SRV-heavy-queue.md`: this note.

## How it works

- Lock dir `HEAVY_LOCK_DIR` (default `/tmp/orca-heavy`): `slotN.lock` (flock, one per slot), `slotN.info` (who holds
  it), `ticket` + `ticket.lock` (counter), `queue/<ticket>` (one entry per waiter: ticket, pid, pid start time,
  start epoch, directory, command).
- A new run takes a ticket under `flock`, writes its entry in the same critical section, then polls (1 s,
  `HEAVY_POLL`): drop entries whose process is gone (pid plus `/proc/<pid>/stat` start time, so a reused pid doesn't
  count), and only the head of the line tries `flock -n` on the slots. It then leaves the line, re-checks disk, and
  runs `nice -n 10 <cmd>` with the slot fd closed, in its own process group.
- heavy.sh keeps the slot until the command exits, then exits with its status. Signals: a waiter on INT/TERM/HUP
  removes its entry and exits 130/143/129; while the command runs the signal is forwarded to the command's process
  group, and heavy.sh returns the command's real status.
- Disk: `df -Pk $HEAVY_DISK_PATH` before queuing and after getting a slot; below `HEAVY_MIN_FREE_GB` (GiB) it prints
  why and exits 75. If `df` can't be read it warns and continues.
- Messages (stderr, all start with `heavy.sh:`): queue line, start line, a "still waiting" line every
  `HEAVY_NOTIFY_SECS` (600).

## Tests run (`bash /home/kav1nraavii/orca/shared/heavy-test.sh`)

41 passed, 0 failed (the final version ran 3 times in a row, all green). Covered: exit status
(7, 0, signal death 143, usage 2), `--help`, at most 2 at once with a third waiting, first come first served with
r0 holding and 5 queued, SIGKILLed waiter doesn't block the line, INT and TERM on a waiter (entry removed, 130/143,
command not run), TERM forwarded to the running command and slot freed, disk check exit 75 (huge
`HEAVY_MIN_FREE_GB`) and the re-check before running (stub `df`), nice 10 and `HEAVY_NICE`, a background child that
outlives the command doesn't keep the slot, `--status` with a running and a waiting run, and an empty line when idle.
Also by hand: Ctrl-C on a pty exits 130 in 0.05 s and kills the command. One early run had a spurious failure
because a 1-second holder ended while 5 jobs were still launching on the loaded server; the holders now sleep 3 s.

Real use: `workspaces/fitnessAppAttempt/heavy.sh true` → 0; `scripts/heavy.sh sh -c 'exit 3'` → 3;
`heavy.sh --status` shows both slots free and an empty line afterwards.

## Decisions

- Polling every 1 s with a head-of-line check, rather than a blocking flock per waiter: a plain flock queue isn't
  FIFO. Entries make order, `--status` and dead-waiter pruning possible.
- The slot is held by heavy.sh itself (fd opened by it, closed for the command), so the lock is released exactly when
  the wrapper exits, even if a stray child of the command lives on.
- `set -m` around the spawn gives the command default INT handling (a plain background job in a script ignores
  SIGINT) and its own process group for signal forwarding.
- `--status` and the waiters briefly take a slot lock with `flock -n` to see if it's held; a head waiter may fail
  once and retry 1 s later. No effect on correctness.
- Added env knobs beyond the brief: `HEAVY_POLL`, `HEAVY_NOTIFY_SECS` (for fast tests).

## Open issues / follow-ups

- Runs already in the old queue (`/tmp/castiron-heavy`, three running workers) aren't counted by the new queue until
  they finish: for a while there can be more than 2 heavy runs. Nothing to do but wait.
- If heavy.sh is SIGKILLed while its command runs, the command keeps going without a slot (the lock fd is gone).
- The coordinator updates AGENTS.md (the "Server load rule" still describes the load-average gate) and tells the
  NotEnoughNotes coordinator to call `/home/kav1nraavii/orca/shared/heavy.sh` instead of `scripts/ci-slot.sh`.
- `/tmp/orca-heavy` is lost on reboot; that's fine, it is recreated on first use.
