/**
 * Structured reason codes published alongside `SyncStatus.message` when `state === 'needsAttention'`.
 * Kept in a dedicated module so initial-route code (`sync/shared.ts`) stays tree-shaken of the
 * runtime list; lazy `statusShare.ts` and `/diagnostics` import the constant on demand.
 */
export const SYNC_ATTENTION_CODES = [
  'stale_key',
  'quota_exceeded',
  'payload_too_large',
  'clock_skew',
  'bad_request',
  'forbidden',
  'other',
] as const;

export type SyncAttentionCode = (typeof SYNC_ATTENTION_CODES)[number];
