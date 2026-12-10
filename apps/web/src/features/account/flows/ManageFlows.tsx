/**
 * Signed-in account management flows (`B8.md` deliverable 6, `screens/account-settings-data.md`
 * §3.4–§3.9, `msg_9f62dcab0060`): `passphrase`, `kit`, `sessions`, `reset`, `delete`, `signout`.
 */
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { resetConfirmation } from '@castiron/core/sync';
import { CheckCircle2, Laptop, Monitor, Smartphone, Tablet, type LucideIcon } from 'lucide-react';
import {
  changePassphrase,
  checkAccountPassphrase,
  deleteAccount,
  listSessions,
  normalizeRecoveryKey,
  resetAccount,
  revokeSession,
  rotateRecoveryKit,
  signOut,
  syncNow,
  useSyncStatus,
  verifyRecoveryKit,
  type AccountSession,
  type SyncState,
} from '@/sync';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { clearDeviceAfterWipe, useAccountIdentity } from '../data';
import { accountFailureCopy } from '../errors';
import { markRecoveryKitChecked } from '../kitCheck';
import { markSignOutIntent } from '../signOutIntent';
import { PassphraseField } from './PassphraseField';
import { RecoveryKitStep } from './RecoveryKitStep';

export function ChangePassphraseFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const identity = useAccountIdentity();
  const [currentPassphrase, setCurrentPassphrase] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Q3-1s-12: errors about one field go on that field; the banner keeps the rest (session, network, rate limit).
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [newError, setNewError] = useState<string | null>(null);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setCurrentError(null);
    setNewError(null);
    if (!isOnline) return;
    if (!currentPassphrase || !newPassphrase) {
      if (!currentPassphrase) setCurrentError('Enter your current passphrase.');
      if (!newPassphrase) setNewError('Enter a new passphrase.');
      return;
    }

    setBusy(true);
    try {
      const res = await changePassphrase(currentPassphrase, newPassphrase);
      if (!res.ok) {
        const copy = accountFailureCopy(res, 'reauth');
        if (res.error === 'credentials') setCurrentError(copy);
        else if (res.error === 'weakPassphrase') setNewError(copy);
        else setFormError(copy);
        return;
      }
      pushToast({ message: 'Passphrase updated', variant: 'success' });
      await navigate({ to: '/account' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      {formError ? <Banner variant="danger">{formError}</Banner> : null}

      <Card title="Change passphrase">
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            Changing your passphrase re-wraps your encryption key without re-uploading your data,
            and signs out your other devices.
          </p>

          <TextField
            type="password"
            label="Current passphrase"
            value={currentPassphrase}
            onChange={(value) => {
              setCurrentPassphrase(value);
              setCurrentError(null);
            }}
            isDisabled={busy}
            autoComplete="current-password"
            {...(currentError !== null ? { errorMessage: currentError } : {})}
          />

          <PassphraseField
            label="New passphrase"
            value={newPassphrase}
            onChange={(value) => {
              setNewPassphrase(value);
              setNewError(null);
            }}
            username={identity?.username ?? null}
            isDisabled={busy}
            {...(newError !== null ? { errorMessage: newError } : {})}
          />

          <Button type="submit" variant="primary" fullWidth isDisabled={busy || !isOnline}>
            {busy ? 'Deriving encryption key…' : 'Update passphrase'}
          </Button>
        </div>
      </Card>
    </form>
  );
}

export function RecoveryKitManageFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const identity = useAccountIdentity();

  const [verifyInput, setVerifyInput] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifySuccess, setVerifySuccess] = useState(false);

  const [rotatePassphrase, setRotatePassphrase] = useState('');
  const [rotateBusy, setRotateBusy] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [rotatedKit, setRotatedKit] = useState<{
    readonly username: string;
    readonly recoveryKey: string;
  } | null>(null);

  if (rotatedKit) {
    return (
      <RecoveryKitStep
        username={rotatedKit.username}
        recoveryKey={rotatedKit.recoveryKey}
        submitLabel="Confirm new recovery kit"
        notice="Your previous recovery kit no longer works. Save and confirm this new 30-character recovery kit."
        onConfirm={async () => {
          await markRecoveryKitChecked();
          pushToast({ message: 'New recovery kit saved', variant: 'success' });
          await navigate({ to: '/account' });
        }}
      />
    );
  }

  const handleVerify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError(null);
    setVerifySuccess(false);
    if (!isOnline || !identity) return;

    const normalized = normalizeRecoveryKey(verifyInput);
    if (!normalized) {
      setVerifyError("That recovery key didn't match this account.");
      return;
    }

    setVerifyBusy(true);
    try {
      const res = await verifyRecoveryKit(identity.username, normalized);
      if (!res.ok) {
        setVerifyError(accountFailureCopy(res, 'verifyKit'));
        return;
      }
      await markRecoveryKitChecked();
      setVerifySuccess(true);
      setVerifyInput('');
      pushToast({ message: 'Recovery kit verified', variant: 'success' });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleRotate = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRotateError(null);
    if (!isOnline || !identity) return;
    if (!rotatePassphrase) {
      setRotateError('Enter your current passphrase to generate a new recovery kit.');
      return;
    }

    setRotateBusy(true);
    try {
      const res = await rotateRecoveryKit(rotatePassphrase);
      if (!res.ok) {
        setRotateError(accountFailureCopy(res, 'reauth'));
        return;
      }
      setRotatedKit({ username: identity.username, recoveryKey: res.recoveryKey });
    } finally {
      setRotateBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(e) => {
          void handleVerify(e);
        }}
        noValidate
      >
        <Card title="Verify existing kit">
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
              Confirm your saved 30-character recovery key matches this account without replacing
              it.
            </p>

            {verifyError ? <Banner variant="danger">{verifyError}</Banner> : null}
            {verifySuccess ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-[var(--radius-md)] bg-success-soft px-3.5 py-2.5 text-[length:var(--text-sm)] font-medium text-success-text"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Your recovery kit matches this account.</span>
              </div>
            ) : null}

            <TextField
              label="Saved recovery key"
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
              value={verifyInput}
              onChange={setVerifyInput}
              isDisabled={verifyBusy || rotateBusy}
              autoComplete="off"
            />

            <Button
              type="submit"
              variant="primary"
              isDisabled={verifyBusy || rotateBusy || !isOnline}
            >
              {verifyBusy ? 'Deriving encryption key…' : 'Verify existing kit'}
            </Button>
          </div>
        </Card>
      </form>

      <form
        onSubmit={(e) => {
          void handleRotate(e);
        }}
        noValidate
      >
        <Card title="Generate a new recovery kit">
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
              Lost or exposed your old kit? Enter your current passphrase to generate a replacement.
              Your old recovery kit stops working immediately.
            </p>

            {rotateError ? <Banner variant="danger">{rotateError}</Banner> : null}

            <TextField
              type="password"
              label="Current passphrase"
              value={rotatePassphrase}
              onChange={setRotatePassphrase}
              isDisabled={verifyBusy || rotateBusy}
              autoComplete="current-password"
            />

            <Button
              type="submit"
              variant="secondary"
              isDisabled={verifyBusy || rotateBusy || !isOnline}
            >
              {rotateBusy ? 'Deriving encryption key…' : 'Generate a new recovery kit'}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}

function formatSessionDate(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

/**
 * Q3-1s-13: an icon that fits the device. The server only knows the device name this app sent at sign-in (by
 * default the browser and platform, or one the user typed), so the name is all there is to go on.
 */
function sessionIcon(deviceName: string): LucideIcon {
  if (/\b(ipad|tablet)/i.test(deviceName)) return Tablet;
  if (/(iphone|android|phone|pixel|galaxy|mobile)/i.test(deviceName)) return Smartphone;
  if (/(imac|desktop|\bpc\b|workstation)/i.test(deviceName)) return Monitor;
  return Laptop;
}

export function SessionsFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<readonly AccountSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmSession, setConfirmSession] = useState<AccountSession | null>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);

  // The request in flight is cancelled when the screen goes away (or when the connection state changes), so a
  // navigation never has to cancel it (WebKit reports that as a console error), and sign-out can abort it too.
  const requests = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const signal = requests.current?.signal;
    const res = await listSessions(signal === undefined ? undefined : { signal });
    if (!res.ok) {
      if (res.error === 'cancelled') return;
      setError(accountFailureCopy(res, 'session'));
      return;
    }
    setSessions(res.sessions);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    if (isOnline) {
      void listSessions({ signal: controller.signal }).then((res) => {
        if (controller.signal.aborted) return;
        if (!res.ok) {
          if (res.error !== 'cancelled') setError(accountFailureCopy(res, 'session'));
          return;
        }
        setSessions(res.sessions);
      });
    }
    return () => {
      controller.abort();
    };
  }, [isOnline]);

  const handleConfirmRevoke = async () => {
    if (!confirmSession) return;
    const target = confirmSession;
    setConfirmSession(null);
    setRevokingId(target.id);
    setError(null);
    setStatusNote(null);
    try {
      const res = await revokeSession(target.id);
      if (!res.ok) {
        if (res.error === 'notFound') {
          setStatusNote('That session has already ended.');
          await load();
          return;
        }
        setError(accountFailureCopy(res, 'session'));
        return;
      }
      pushToast({ message: 'Session revoked', variant: 'success' });
      await load();
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {error ? <Banner variant="danger">{error}</Banner> : null}
      {statusNote ? <Banner variant="info">{statusNote}</Banner> : null}

      <Card title="Active sessions & devices">
        <div className="flex flex-col gap-3">
          {!isOnline && sessions === null ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Connect to the internet to inspect or revoke signed-in sessions.
            </p>
          ) : sessions === null ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              Loading active sessions…
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-line-subtle p-0">
              {[...sessions]
                .sort((a, b) => Number(b.current) - Number(a.current))
                .map((session) => {
                  const DeviceIcon = sessionIcon(session.deviceName);
                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <DeviceIcon
                          className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted"
                          aria-hidden="true"
                        />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="min-w-0 max-w-full font-semibold [overflow-wrap:anywhere] text-fg">
                              {session.deviceName}
                            </span>
                            {session.current ? (
                              <span className="rounded-[var(--radius-full)] bg-surface-selected px-2 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent-text">
                                This device
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[length:var(--text-xs)] text-fg-muted">
                            Signed in {formatSessionDate(session.createdAt)} · Last active{' '}
                            {formatSessionDate(session.lastUsedAt)}
                          </span>
                        </div>
                      </div>

                      {session.current ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onPress={() => {
                            void navigate({ to: '/account/$flow', params: { flow: 'signout' } });
                          }}
                        >
                          Sign out
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          isDisabled={!isOnline || revokingId === session.id}
                          onPress={(e) => {
                            setOpener(e.target instanceof HTMLElement ? e.target : null);
                            setConfirmSession(session);
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
        </div>
      </Card>

      <AlertDialog
        isOpen={confirmSession !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmSession(null);
        }}
        opener={opener}
        title={`Revoke ${confirmSession?.deviceName ?? 'session'}?`}
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setConfirmSession(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                void handleConfirmRevoke();
              }}
            >
              Revoke session
            </Button>
          </>
        }
      >
        Signs out {confirmSession?.deviceName ?? 'that device'} immediately. Local data already on
        that device stays there until someone signs in again.
      </AlertDialog>
    </div>
  );
}

export function ResetAccountFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const identity = useAccountIdentity();

  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [phraseError, setPhraseError] = useState<string | null>(null);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetKit, setResetKit] = useState<{
    readonly username: string;
    readonly recoveryKey: string;
  } | null>(null);

  if (resetKit) {
    return (
      <RecoveryKitStep
        username={resetKit.username}
        recoveryKey={resetKit.recoveryKey}
        submitLabel="Confirm new recovery kit"
        notice="Your previous passphrase and recovery kit no longer work. Save and confirm this new recovery kit."
        onConfirm={async () => {
          await markRecoveryKitChecked();
          pushToast({
            message: 'Encrypted account reset · Re-uploading local data',
            variant: 'success',
          });
          await navigate({ to: '/account' });
        }}
      />
    );
  }

  const username = identity?.username ?? '';
  const expectedPhrase = username ? resetConfirmation(username) : '';
  // Q3-1s-7: the phrase proves intent, not typing precision, so case and extra spaces don't matter (a phone
  // keyboard capitalises "Reset" on its own). The server still gets the exact phrase.
  const phraseMatches =
    expectedPhrase.length > 0 &&
    confirmText.trim().replace(/\s+/g, ' ').toUpperCase() === expectedPhrase.toUpperCase();

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setPhraseError(null);
    setPassphraseError(null);
    if (!isOnline || !username) return;
    if (!phraseMatches) {
      setPhraseError(
        confirmText.trim()
          ? "That doesn't match. Type RESET, a space and your username exactly as shown."
          : 'Type the phrase shown above to confirm.',
      );
      return;
    }
    if (!newPassphrase) {
      setPassphraseError('Choose a new passphrase for your reset account.');
      return;
    }

    setBusy(true);
    try {
      const res = await resetAccount(expectedPhrase, newPassphrase);
      if (!res.ok) {
        setFormError(accountFailureCopy(res, 'session'));
        return;
      }
      setResetKit({ username, recoveryKey: res.recoveryKey });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <Banner variant="warning" title="When to reset your encrypted account">
        Use this only if you lost your passphrase and recovery kit while still signed in here. It
        wipes the cloud copy, generates a brand-new encryption key, signs out other devices, and
        re-uploads this device&apos;s data.
      </Banner>

      {formError ? <Banner variant="danger">{formError}</Banner> : null}

      <Card title="Reset encrypted account">
        <div className="flex flex-col gap-4">
          <PassphraseField
            label="New passphrase"
            value={newPassphrase}
            onChange={(value) => {
              setNewPassphrase(value);
              setPassphraseError(null);
            }}
            username={username || null}
            isDisabled={busy}
            {...(passphraseError !== null ? { errorMessage: passphraseError } : {})}
          />

          <div className="flex flex-col gap-2">
            {/* Q3-1s-8: the phrase holds the username, one long token; on its own line it can wrap at 320 px
                with 200 % text instead of pushing the page sideways. */}
            <p id="reset-phrase" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              To confirm, type this phrase:{' '}
              <code className="block rounded-[var(--radius-sm)] bg-surface-sunken px-2 py-1 font-mono text-fg [overflow-wrap:anywhere]">
                {expectedPhrase}
              </code>
            </p>
            <TextField
              label="Confirmation phrase"
              aria-describedby="reset-phrase"
              value={confirmText}
              onChange={(value) => {
                setConfirmText(value);
                setPhraseError(null);
              }}
              isDisabled={busy}
              isInvalid={phraseError !== null}
              {...(phraseError !== null ? { errorMessage: phraseError } : {})}
              autoComplete="off"
            />
          </div>

          <Button type="submit" variant="danger" fullWidth isDisabled={busy || !isOnline}>
            {busy ? 'Deriving encryption key…' : 'Reset encrypted account'}
          </Button>
        </div>
      </Card>
    </form>
  );
}

export function DeleteAccountFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const identity = useAccountIdentity();
  const { pending } = useSyncStatus();
  const [passphrase, setPassphrase] = useState('');
  const [keepLocalCopy, setKeepLocalCopy] = useState(true);
  const [phase, setPhase] = useState<'checking' | 'deleting' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const busy = phase !== null;

  // Q3-1s-2: the button (or Enter in the field) only checks the passphrase; the deletion waits for the dialog.
  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline || busy) return;
    if (!passphrase) {
      setFormError('Enter your current passphrase to confirm account deletion.');
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    setPhase('checking');
    try {
      const res = await checkAccountPassphrase(passphrase);
      if (!res.ok) {
        setFormError(accountFailureCopy(res, 'reauth'));
        return;
      }
      setOpener(submitter instanceof HTMLElement ? submitter : null);
      setConfirmOpen(true);
    } finally {
      setPhase(null);
    }
  };

  const handleConfirm = async () => {
    setPhase('deleting');
    let left = false;
    try {
      const res = await deleteAccount(passphrase, { keepLocalCopy });
      if (!res.ok) {
        setConfirmOpen(false);
        setFormError(accountFailureCopy(res, 'reauth'));
        return;
      }
      if (!keepLocalCopy) {
        await clearDeviceAfterWipe();
      }
      pushToast({ message: 'Account deleted', variant: 'neutral' });
      left = true;
      await navigate({ to: '/account' });
    } finally {
      if (!left) setPhase(null);
    }
  };

  const handle = identity ? `@${identity.username}` : 'your account';

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <Banner variant="danger" title="Permanent cloud deletion">
        Permanently deletes your username, sessions, and all encrypted cloud records immediately
        (database point-in-time backups age out within 7 days).
      </Banner>

      {formError ? <Banner variant="danger">{formError}</Banner> : null}

      <Card title="Delete account">
        <div className="flex flex-col gap-4">
          <TextField
            type="password"
            label="Current passphrase"
            value={passphrase}
            onChange={(value) => {
              setPassphrase(value);
              setFormError(null);
            }}
            isDisabled={busy}
            autoComplete="current-password"
          />

          <Switch
            isSelected={keepLocalCopy}
            onChange={(value) => {
              setKeepLocalCopy(value);
              setFormError(null);
            }}
            isDisabled={busy}
            description={
              keepLocalCopy
                ? 'Your workouts, food diary and progress photos remain on this device in local-only mode.'
                : 'Also wipes all workouts, food logs, photos and settings from this device.'
            }
          >
            Keep a local copy of my data on this device
          </Switch>

          <Button type="submit" variant="danger" fullWidth isDisabled={busy || !isOnline}>
            {phase === 'checking' ? 'Checking passphrase…' : 'Delete account permanently'}
          </Button>
        </div>
      </Card>

      <AlertDialog
        isOpen={confirmOpen}
        onOpenChange={(open) => {
          if (!open && phase !== 'deleting') setConfirmOpen(false);
        }}
        opener={opener}
        title={`Delete ${handle} permanently?`}
        footer={
          <>
            <Button
              variant="secondary"
              isDisabled={phase === 'deleting'}
              onPress={() => {
                setConfirmOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              isDisabled={phase === 'deleting'}
              onPress={() => {
                void handleConfirm();
              }}
            >
              {phase === 'deleting' ? 'Deleting account…' : 'Delete account'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0">This can&apos;t be undone. It deletes:</p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            <li>Your account, your username and every signed-in session</li>
            <li>All your encrypted data in the cloud</li>
            {keepLocalCopy ? null : (
              <li>Everything on this device: workouts, food diary, progress photos and settings</li>
            )}
          </ul>
          {keepLocalCopy ? (
            <p className="m-0">Your data stays on this device in local-only mode.</p>
          ) : pending > 0 ? (
            <p className="m-0 font-semibold text-fg">
              {pending === 1
                ? "1 change on this device hasn't synced and will be lost too."
                : `${pending.toLocaleString()} changes on this device haven't synced and will be lost too.`}
            </p>
          ) : null}
        </div>
      </AlertDialog>
    </form>
  );
}

/** Why Sync now can't finish right now, said inside the remove-data dialog (Q3F-1s fix round). */
function signOutSyncProblem(state: SyncState, message: string | null): string | null {
  switch (state) {
    case 'offline':
      return "You're offline. Reconnect to sync before removing data.";
    case 'retrying':
      return "Couldn't reach the sync server. Try again in a moment.";
    case 'needsAttention':
      return message ?? 'Sync needs attention. Check the account page for details.';
    case 'updateRequired':
      return 'Update the app to sync before removing data.';
    case 'signedOut':
    case 'localOnly':
      return 'Sync is off on this device, so these changes exist only here.';
    default:
      return null;
  }
}

export function SignOutFlow() {
  const navigate = useNavigate();
  const syncStatus = useSyncStatus();
  const { pending } = syncStatus;
  const syncing = syncStatus.state === 'syncing';
  const backedUp = pending === 0 && syncStatus.state === 'upToDate';
  const canSync =
    syncStatus.state !== 'offline' &&
    syncStatus.state !== 'updateRequired' &&
    syncStatus.state !== 'signedOut' &&
    syncStatus.state !== 'localOnly';
  const syncProblem = signOutSyncProblem(syncStatus.state, syncStatus.message);
  const [mode, setMode] = useState<'keep' | 'remove'>('keep');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);

  const executeSignOut = async (removeData: boolean) => {
    setConfirmRemoveOpen(false);
    setBusy(true);
    setError(null);
    try {
      const res = await signOut({ removeData });
      if (!res.ok) {
        setError(accountFailureCopy(res, 'session'));
        return;
      }
      if (removeData) {
        await clearDeviceAfterWipe();
      } else {
        // Only now is this sign-out the user's own, so `/account` shows the calm signed-out card (B16-SYNC m-4). A
        // remove-all sign-out leaves no account, which `/account` shows as local-only and which needs no mark.
        markSignOutIntent();
      }
      pushToast({
        message: removeData ? 'Signed out and removed local data' : 'Signed out',
        variant: 'neutral',
      });
      await navigate({ to: '/account' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {error ? <Banner variant="danger">{error}</Banner> : null}

      <Card title="Sign out">
        <div className="flex flex-col gap-4">
          <RadioGroup
            label="What should happen to data on this device?"
            value={mode}
            onChange={(val) => {
              if (val === 'keep' || val === 'remove') setMode(val);
            }}
          >
            <Radio
              value="keep"
              description="Clears your encryption key on this device while keeping your workouts, food diary and pending changes safe locally."
            >
              Keep my data on this device
            </Radio>
            <Radio
              value="remove"
              description="Deletes the whole local database (including progress photos, caches and keys) and resets device preferences. Recommended on shared computers."
            >
              Remove all data from this device
            </Radio>
          </RadioGroup>

          <Button
            variant={mode === 'remove' ? 'danger' : 'primary'}
            fullWidth
            isDisabled={busy}
            onPress={(e) => {
              if (mode === 'remove') {
                setOpener(e.target instanceof HTMLElement ? e.target : null);
                setConfirmRemoveOpen(true);
              } else {
                void executeSignOut(false);
              }
            }}
          >
            {busy ? 'Signing out…' : 'Sign out'}
          </Button>
        </div>
      </Card>

      <AlertDialog
        isOpen={confirmRemoveOpen}
        onOpenChange={setConfirmRemoveOpen}
        opener={opener}
        closeFocusMode="none"
        title="Remove all data from this device?"
        footer={
          <>
            <Button
              variant="secondary"
              isDisabled={busy}
              onPress={() => {
                setConfirmRemoveOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              isDisabled={busy}
              onPress={() => {
                void executeSignOut(true);
              }}
            >
              Sign out &amp; remove data
            </Button>
          </>
        }
      >
        {/* Q3-1s-6: say whether anything would be lost, and offer to sync it first. */}
        <div className="flex flex-col gap-3">
          <p className="m-0">
            This deletes your workouts, food diary, settings and caches from this device. Progress
            photos are stored only on this device, so they can&apos;t be recovered.
          </p>
          {/* Q3F-1s fix round: "backed up" only once the outbox is empty and the last sync finished. A
              Merge sign-in keeps the engine syncing until its local records are queued and sent. */}
          {backedUp ? (
            <p className="m-0" data-testid="signout-pending">
              Everything else is backed up to your account.
            </p>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="m-0 font-semibold text-fg" data-testid="signout-pending">
                {pending === 1
                  ? "1 change hasn't synced yet and will be lost."
                  : pending > 1
                    ? `${pending.toLocaleString()} changes haven't synced yet and will be lost.`
                    : syncing
                      ? "Sync hasn't finished yet, so recent changes on this device may not be backed up."
                      : syncStatus.state === 'offline'
                        ? "Castiron can't confirm everything on this device is backed up while you're offline."
                        : "The last sync didn't finish, so recent changes on this device may not be backed up."}
              </p>
              {syncProblem ? (
                <p
                  className="m-0 text-[length:var(--text-sm)] text-fg-muted"
                  role="status"
                  data-testid="signout-sync-status"
                >
                  {syncProblem}
                </p>
              ) : null}
              {canSync ? (
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={busy || syncing}
                  onPress={() => {
                    // A rejection means `lifecycle.ts` could not load yet (logged by `@/sync`); the dialog keeps
                    // showing the sync status and the unsynced count, and another tap can try again.
                    syncNow().catch(() => undefined);
                  }}
                >
                  {syncing ? 'Syncing…' : 'Sync now'}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </AlertDialog>
    </div>
  );
}
