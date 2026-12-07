/**
 * What onboarding loads on demand from the targets feature (through `loadTargetsKit()` in `index.ts`), so the heavy
 * proposal code stays out of the initial route chunk.
 */
export { buildCheckInInput } from './checkInInput';
export { applyProfileDraft, proposeForSave } from './proposal';
export { settingsWithProfile } from './save';
