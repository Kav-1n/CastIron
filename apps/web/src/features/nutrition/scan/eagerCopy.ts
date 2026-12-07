/**
 * The one scanner string the initial bundle needs (the TD-2 quick action label). It lives apart from `copy.ts` so the
 * whole scanner copy doesn't load with the shell; `copy.ts` re-exports it, so the list there stays complete.
 */
export const SCAN_QUICK_ACTION = 'Scan barcode';
