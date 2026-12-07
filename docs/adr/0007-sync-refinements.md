# ADR-0007: Sync refinements — clock, causal stamping, tombstones, leader election

- Status: Accepted (2026-12-06)
- Amends: ADR-0003 §5, §8, §11 (ADR-0003 stays Accepted; where they differ, this ADR wins)
- Inputs: ADR-0003, `docs/ARCHITECTURE.md` §4 and §7

## Context
Writing the detailed sync algorithm (ARCHITECTURE §7) showed four places where ADR-0003, read literally, would break
convergence, undo, or failover:
- Several tabs on one device share one `nodeId`. Two tabs could stamp the same HLC string on different edits. The
  merge tie-break would then not be a total order.
- If remote HLCs more than 24 h ahead are "ignored", it is unclear whether they are dropped from merge, which would make
  devices diverge, or only kept from moving the clock.
- With an un-advanced clock, a device can never override a field last written by a device whose clock runs fast.
  The user's edit would silently "revert" after sync.
- If tombstones keep only "minimal fields", undo after delete and resurrection by a newer edit produce partial records.
- `navigator.locks.request(..., {ifAvailable: true})` leaves no sync leader after the leader tab closes until some
  other code retries.

## Decision
1. **One clock per device.** The HLC state (last HLC + `nodeId`) lives in the local-only `meta` table. It is read and
   advanced **inside every Dexie write transaction**. IndexedDB serializes overlapping read-write transactions, so all
   tabs share one monotonic clock and HLCs are unique per device. `nodeId` stays random per install (ADR-0003 §5).
2. **Causal stamping.** A write stamps each changed field `f` with
   `max(clock.tick(), succ(existing.fieldHlc[f]))`. `succ(h)` keeps `h`'s milliseconds, adds 1 to its counter (or
   carries into the milliseconds on overflow) and sets our `nodeId`. A user's edit therefore always beats the version
   the user saw, even when that version came from a device with a fast clock. `succ` does **not** advance the
   device clock.
3. **The 24-hour rule bounds the clock, not the merge.** When applying a remote record, the device advances its clock
   only for remote HLCs that are at most 24 h ahead of its wall clock. Larger ones are logged to diagnostics and
   raise the "needs attention: a device's clock is wrong" status. **All** remote HLCs still take part in `merge`, so
   every device converges to the same state.
4. **Edits clear the delete flag.** Every non-delete write also stamps `deleted: false` with the same HLC. So an edit
   newer than a delete resurrects the record, and a delete newer than every edit wins. This makes ADR-0003 §8 exact
   under per-field merge.
5. **Tombstones keep their fields.** Deleting sets only `deleted: true` (with a fresh HLC). Field values stay, so undo
   and resurrection give complete records. ADR-0003 §8's "minimal fields" is dropped. Tombstones are still purged by
   the server after 90 days (ADR-0003 §8, ADR-0004 §7) and by clients 90 days after deletion. The server sees only
   ciphertext either way.
6. **Leader election waits.** Each tab calls `navigator.locks.request('castiron-sync', fn)` without `ifAvailable`.
   `fn` holds the lock for the tab's lifetime. Queued tabs take over automatically when the leader tab closes or
   crashes. Non-leaders still signal "dirty" over `BroadcastChannel('castiron-sync')` (ADR-0003 §11).

## Consequences
- `merge` stays a pure per-field last-writer-wins join: commutative, associative and idempotent, with a total order
  on HLC strings.
- Every write transaction includes the `meta` store, so writes on one device are serialized. They are small and rare
  (a set, a food entry), so this is acceptable. The 100 ms persist target (PRD) must be checked in B4.
- Tombstones cost a little storage for 90 days.
- A device with a badly wrong clock is visible to the user and can't drag other devices' clocks forward. Its edits
  can still be overridden by any later edit made after seeing them (rule 2).

## Alternatives
- **A per-tab `nodeId`:** works, but makes `nodeId` churn and complicates diagnostics. A shared clock in `meta` is
  simpler.
- **Drop or quarantine far-future records:** devices diverge, and conflict resolution on the server path gets
  complicated.
- **Strip tombstones and require a full re-write to resurrect:** breaks undo on the deleting device.
- **`ifAvailable` + periodic retry for leadership:** slower failover and more code.

## Verification
| Owner | Check |
|---|---|
| B1 | fast-check: `merge` is commutative, associative and idempotent; `succ(h) > h`; stamping with a far-future existing HLC yields a winning HLC without advancing the clock. |
| B1/B4 | Convergence simulation (ADR-0003 verification) includes a device with a +3-day clock, deletes, undo and resurrection. |
| B4 | Two tabs writing concurrently (fake-indexeddb, two Dexie instances) never produce duplicate HLCs; leader failover test with a queued lock. |

## Amendments

### 2026-12-06 — HLC ceiling, table-scoped helpers, `g:` write-group keys and additive defaults (A1x)
- **HLC ceiling (`packages/core/src/sync/hlc.ts:9,29-40,96-100`):** The 13-digit millisecond ceiling is
  `HLC_MAX_MS = 9_999_999_999_999`; `tick` or `succ` carry past `HLC_MAX_MS` throws `HlcError` (`reason: 'overflow'`).
- **Table-scoped signatures (`packages/core/src/sync/{stamp,merge,upcast,logical-keys}.ts`):** `table: TableName` is
  the first parameter of `stamp`, `merge`, `upcast` and `dedupeLogicalKeys` (`docs/notes/B1.md:74`).
- **Write-group keys and `fieldHlc` validation (`packages/core/src/schema/{envelope,groups}.ts`):** Write-group keys
  use the `g:` prefix (`g:placement`, `g:nutrition`, `g:metric`, `g:lifecycle`, `g:source`, `g:pause`), while field
  names never contain `:`. On current-version records, `fieldHlc` keys are restricted to valid merge units of that
  table (`isMergeUnit`; `docs/notes/B1-review.md` issue 2). Changing a table's write groups requires a `v` bump and a
  `fieldHlc` upcaster.
- **Untouched additive defaults and monotonic `updatedAt` (`packages/core/src/sync/stamp.ts:148-169`):** In `stamp`, a
  merge unit with no HLC in `prev` is compared against `applyDefaults(table, prev)` so an untouched additive top-level
  field stays unstamped (losing to any explicit remote write in `merge`), and
  `updatedAt = prev ? Math.max(now, prev.updatedAt) : now` (`docs/notes/A1v.md` issue 4.1). The post-release additive
  rule without a `v` bump applies only to new top-level ungrouped fields (`docs/notes/B1-review.md:380`).
