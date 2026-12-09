/**
 * Route 3: `/account/$flow` host (`screens/account-settings-data.md` Route 3, `B8.md` deliverable 6).
 *
 * Renders the focused `max-w-[520px]` single-column layout, `[‹ Back to Account]`, the common
 * offline banner (`signout` also works offline so it shows a calm note rather than blocking),
 * and dispatches to the active flow component.
 */
import { useEffect, useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { useSyncStatus } from '@/sync';
import { Banner } from '@/ui/Banner';
import { PageHeader } from '@/ui/PageHeader';
import { OFFLINE_FLOW_BANNER_COPY } from '../errors';
import { useAccountIdentity } from '../data';
import { clearSignOutIntent } from '../signOutIntent';
import { isAccountFlow, type AccountFlow } from '../flowIds';
import { RecoverFlow, SigninFlow, SignupFlow } from './AuthFlows';
import {
  ChangePassphraseFlow,
  DeleteAccountFlow,
  RecoveryKitManageFlow,
  ResetAccountFlow,
  SessionsFlow,
  SignOutFlow,
} from './ManageFlows';

const FLOW_TITLES: Readonly<Record<AccountFlow, string>> = {
  signup: 'Create account',
  signin: 'Sign in',
  recover: 'Recover account',
  passphrase: 'Change passphrase',
  kit: 'Recovery kit',
  sessions: 'Active sessions',
  reset: 'Reset account',
  delete: 'Delete account',
  signout: 'Sign out',
};

export function AccountFlowPage() {
  const rawParams: Record<string, unknown> = useParams({ strict: false });
  const syncStatus = useSyncStatus();
  const [navigatorOnline, setNavigatorOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const onOnline = () => {
      setNavigatorOnline(true);
    };
    const onOffline = () => {
      setNavigatorOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const rawFlow = typeof rawParams['flow'] === 'string' ? rawParams['flow'] : '';

  // `SignOutFlow` marks a sign-out the user chose once it succeeds (Q3-1s-4, B16-SYNC m-4). Signed in on any flow page
  // (sign-in, sign-up and recover end signed in here, before they move on), that sign-out is over: drop the mark so a
  // later session the server ends shows its warning again.
  const signedIn = useAccountIdentity()?.signedIn === true;
  useEffect(() => {
    if (signedIn) clearSignOutIntent();
  }, [signedIn]);

  if (!isAccountFlow(rawFlow)) {
    return null;
  }

  const isOnline = navigatorOnline && syncStatus.state !== 'offline';

  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        className="print:hidden"
        backLink={{
          to: '/account',
          // The visible word stays short so the link fits a 320 px phone at 200% text; the name keeps its context.
          label: 'Account',
          ariaLabel: 'Back to Account',
          showLabel: true,
        }}
        title={FLOW_TITLES[rawFlow]}
      />

      <div className="mx-auto flex w-full max-w-[520px] flex-col gap-4 p-4 lg:py-6">
        {!isOnline ? (
          <Banner variant="warning" className="print:hidden">
            {OFFLINE_FLOW_BANNER_COPY}
          </Banner>
        ) : null}

        {rawFlow === 'signup' ? <SignupFlow isOnline={isOnline} /> : null}
        {rawFlow === 'signin' ? <SigninFlow isOnline={isOnline} /> : null}
        {rawFlow === 'recover' ? <RecoverFlow isOnline={isOnline} /> : null}
        {rawFlow === 'passphrase' ? <ChangePassphraseFlow isOnline={isOnline} /> : null}
        {rawFlow === 'kit' ? <RecoveryKitManageFlow isOnline={isOnline} /> : null}
        {rawFlow === 'sessions' ? <SessionsFlow isOnline={isOnline} /> : null}
        {rawFlow === 'reset' ? <ResetAccountFlow isOnline={isOnline} /> : null}
        {rawFlow === 'delete' ? <DeleteAccountFlow isOnline={isOnline} /> : null}
        {rawFlow === 'signout' ? <SignOutFlow /> : null}
      </div>
    </div>
  );
}
