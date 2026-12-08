/**
 * Pure, dependency-free `/account/$flow` slug list.
 * Kept in its own leaf module (no dynamic `import()`) so sharing it between `routes.ts`,
 * `authGuard.ts`, and `AccountFlowPage.tsx` never splits `routes.ts` into an extra entry chunk.
 */

export const ACCOUNT_FLOWS = [
  'signup',
  'signin',
  'recover',
  'passphrase',
  'kit',
  'sessions',
  'reset',
  'delete',
  'signout',
] as const;

export type AccountFlow = (typeof ACCOUNT_FLOWS)[number];

export function isAccountFlow(value: string): value is AccountFlow {
  return (ACCOUNT_FLOWS as readonly string[]).includes(value);
}
