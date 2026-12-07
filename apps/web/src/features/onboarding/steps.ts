/**
 * The onboarding step ids. `program` is a reserved id that stays hidden until a feature registers a step in
 * `slots.ts`, so "Step N of M" counts only what is shown. Titles and the visible list live in `stepList.ts`, which only
 * the lazy onboarding page imports; this file is eager (the route redirect needs `isStepId`), so keep it tiny.
 */
export const STEP_IDS = ['units', 'focus', 'profile', 'goal', 'program', 'summary'] as const;
export type StepId = (typeof STEP_IDS)[number];

export function isStepId(value: string): value is StepId {
  return (STEP_IDS as readonly string[]).includes(value);
}
