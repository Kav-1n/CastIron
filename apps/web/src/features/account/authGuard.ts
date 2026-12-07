/**
 * Lazy-loaded route entry guard for `/account/$flow` (`B8.md` deliverable 1, `msg_9f62dcab0060`).
 *
 * Runs only in `beforeLoad` on route entry so signed-in-only flows redirect to `/account` when
 * signed out, and signed-out flows (`signup`, `signin`, `recover`) redirect to `/account` when
 * already signed in — without unmounting Step 2's recovery-kit confirmation after Step 1 signs in.
 */
import { readAccountIdentitySnapshot } from './data';
import type { AccountFlow } from './flowIds';

const SIGNED_OUT_ONLY_FLOWS: ReadonlySet<AccountFlow> = new Set(['signup', 'signin', 'recover']);

export async function shouldRedirectFlowToAccount(flow: AccountFlow): Promise<boolean> {
  const identity = await readAccountIdentitySnapshot();
  const isSignedIn = identity?.signedIn === true;
  if (SIGNED_OUT_ONLY_FLOWS.has(flow)) {
    return isSignedIn;
  }
  return !isSignedIn;
}
