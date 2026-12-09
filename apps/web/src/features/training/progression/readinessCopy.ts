/**
 * Strings of the readiness check-in's loading and failure sheet (Q3-3-11). `useReadinessStart` shows that sheet while
 * the check-in's own chunk loads, so they live in this tiny module (not `copy.ts`, which is much larger); `copy.ts`
 * reuses the title and description so both sheets keep one header.
 */
export const READINESS_SHEET_TITLE = 'How ready do you feel?';
export const READINESS_SHEET_DESCRIPTION = 'Optional 1–5 check-in before you start.';
export const READINESS_LOADING = 'Loading the check-in';
export const CHUNK_FAILED_READINESS = "Couldn't load the check-in.";
export const READINESS_START_WITHOUT = 'Start without check-in';
