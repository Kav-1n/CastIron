/**
 * Route 3: `/account/$flow` host (`screens/account-settings-data.md` Route 3, `B8.md` deliverable 6).
 *
 * Renders the focused `max-w-[520px]` single-column layout, `[‹ Back to Account]`, the common
 * offline banner (`signout` also works offline so it shows a calm note rather than blocking),
 * and dispatches to the active flow component.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useSyncStatus } from '@/sync';
import { Banner } from '@/ui/Banner';
import { OFFLINE_FLOW_BANNER_COPY } from '../errors';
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
  signup: 'Create Account',
  signin: 'Sign In',
  recover: 'Recover Account',
  passphrase: 'Change Passphrase',
  kit: 'Recovery Kit',
  sessions: 'Active Sessions',
  reset: 'Reset Account',
  delete: 'Delete Account',
  signout: 'Sign Out',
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
  if (!isAccountFlow(rawFlow)) {
    return null;
  }

  const isOnline = navigatorOnline && syncStatus.state !== 'offline';

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4 print:hidden">
        <Link
          to="/account"
          className="inline-flex min-h-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline hover:bg-surface-interactive hover:text-fg"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Account</span>
        </Link>
        <h1 className="m-0 truncate text-[length:var(--text-lg)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-xl)]">
          {FLOW_TITLES[rawFlow]}
        </h1>
      </header>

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
