/**
 * Signed-in account management flows (`B8.md` deliverable 6, `screens/account-settings-data.md`
 * §3.4–§3.9, `msg_9f62dcab0060`): `passphrase`, `kit`, `sessions`, `reset`, `delete`, `signout`.
 */
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { resetConfirmation } from '@castiron/core/sync';
import { CheckCircle2, Laptop } from 'lucide-react';
import {
  changePassphrase,
  deleteAccount,
  listSessions,
  normalizeRecoveryKey,
  resetAccount,
  revokeSession,
  rotateRecoveryKit,
  signOut,
  verifyRecoveryKit,
  type AccountSession,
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
import { PassphraseField } from './PassphraseField';
import { RecoveryKitStep } from './RecoveryKitStep';

export function ChangePassphraseFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const identity = useAccountIdentity();
  const [currentPassphrase, setCurrentPassphrase] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline) return;
    if (!currentPassphrase || !newPassphrase) {
      setFormError('Enter your current passphrase and a new passphrase.');
      return;
    }

    setBusy(true);
    try {
      const res = await changePassphrase(currentPassphrase, newPassphrase);
      if (!res.ok) {
        setFormError(accountFailureCopy(res, 'reauth'));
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
            onChange={setCurrentPassphrase}
            isDisabled={busy}
            autoComplete="current-password"
          />

          <PassphraseField
            label="New passphrase"
            value={newPassphrase}
            onChange={setNewPassphrase}
            username={identity?.username ?? null}
            isDisabled={busy}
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

export function SessionsFlow({ isOnline }: { readonly isOnline: boolean }) {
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
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <Laptop className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted" aria-hidden="true" />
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
                    <Link
                      to="/account/$flow"
                      params={{ flow: 'signout' }}
                      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-3 text-[length:var(--text-sm)] font-semibold text-accent-text underline"
                    >
                      Sign out
                    </Link>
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
              ))}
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
  const phraseMatches = expectedPhrase.length > 0 && confirmText.trim() === expectedPhrase;

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline || !username) return;
    if (!phraseMatches) {
      setFormError(`Type "${expectedPhrase}" exactly to confirm.`);
      return;
    }
    if (!newPassphrase) {
      setFormError('Choose a new passphrase for your reset account.');
      return;
    }

    setBusy(true);
    try {
      const res = await resetAccount(confirmText.trim(), newPassphrase);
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
            onChange={setNewPassphrase}
            username={username || null}
            isDisabled={busy}
          />

          <TextField
            label={`Type "${expectedPhrase}" to confirm`}
            placeholder={expectedPhrase}
            value={confirmText}
            onChange={setConfirmText}
            isDisabled={busy}
            autoComplete="off"
          />

          <Button
            type="submit"
            variant="danger"
            fullWidth
            isDisabled={busy || !isOnline || !phraseMatches}
          >
            {busy ? 'Deriving encryption key…' : 'Reset encrypted account'}
          </Button>
        </div>
      </Card>
    </form>
  );
}

export function DeleteAccountFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const [passphrase, setPassphrase] = useState('');
  const [keepLocalCopy, setKeepLocalCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline) return;
    if (!passphrase) {
      setFormError('Enter your current passphrase to confirm account deletion.');
      return;
    }

    setBusy(true);
    try {
      const res = await deleteAccount(passphrase, { keepLocalCopy });
      if (!res.ok) {
        setFormError(accountFailureCopy(res, 'reauth'));
        return;
      }
      if (!keepLocalCopy) {
        await clearDeviceAfterWipe();
      }
      pushToast({ message: 'Account deleted', variant: 'neutral' });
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
            onChange={setPassphrase}
            isDisabled={busy}
            autoComplete="current-password"
          />

          <Switch
            isSelected={keepLocalCopy}
            onChange={setKeepLocalCopy}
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
            {busy ? 'Deriving encryption key…' : 'Delete account permanently'}
          </Button>
        </div>
      </Card>
    </form>
  );
}

export function SignOutFlow() {
  const navigate = useNavigate();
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
        This deletes all workouts, food diary entries, settings, caches and on-device progress
        photos from this browser. Unsynced local changes and progress photos cannot be recovered.
      </AlertDialog>
    </div>
  );
}
