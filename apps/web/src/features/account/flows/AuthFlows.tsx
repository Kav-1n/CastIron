/**
 * Signed-out account flows: `signup` (AC-1, AC-5), `signin` (AC-2, ARCH §5.3), and
 * `recover` (AC-4, `msg_9f62dcab0060`).
 */
import { useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { checkUsername } from '@castiron/core/text';
import {
  createAccount,
  normalizeRecoveryKey,
  recover,
  signIn,
  type DataChoice,
  type DataChoiceReason,
} from '@/sync';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { useAccountIdentity } from '../data';
import {
  accountFailureCopy,
  inferDefaultDeviceName,
  usernameErrorCopy,
  validateDeviceNameInput,
} from '../errors';
import { markRecoveryKitChecked } from '../kitCheck';
import { PassphraseField } from './PassphraseField';
import { RecoveryKitStep } from './RecoveryKitStep';

interface PendingDataChoice {
  readonly reason: DataChoiceReason;
  readonly resolve: (decision: { readonly choice: DataChoice; readonly keepPhotos: boolean }) => void;
}

function DataTransitionChoiceCard({
  reason,
  onDecide,
}: {
  readonly reason: DataChoiceReason;
  readonly onDecide: (decision: { readonly choice: DataChoice; readonly keepPhotos: boolean }) => void;
}) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [keepPhotos, setKeepPhotos] = useState(true);

  const reasonNote =
    reason === 'differentAccount'
      ? 'This device currently holds data from a different account.'
      : reason === 'accountReset'
        ? 'Your account encryption key was reset on another device.'
        : 'This device already has workouts or nutrition logs saved locally.';

  return (
    <Card title="This device already has local data">
      <div className="flex flex-col gap-4">
        <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
          {reasonNote} Choose how you want to handle the data on this device:
        </p>

        <RadioGroup
          label="Local data handling"
          value={mode}
          onChange={(val) => {
            if (val === 'merge' || val === 'replace') setMode(val);
          }}
        >
          <Radio
            value="merge"
            description="Downloads your account data and combines it with this device. Account settings and targets history take priority if both exist."
          >
            Merge this device&apos;s data into my account
          </Radio>
          <Radio
            value="replace"
            description="Clears local workouts and diary entries before downloading your account."
          >
            Use my account&apos;s data and replace this device&apos;s local logs
          </Radio>
        </RadioGroup>

        {mode === 'replace' ? (
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
            <Switch
              isSelected={keepPhotos}
              onChange={setKeepPhotos}
              description="Progress photos never leave your device unless you delete them."
            >
              Keep local progress photos on this device
            </Switch>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="primary"
            onPress={() => {
              onDecide({ choice: mode, keepPhotos });
            }}
          >
            Continue &amp; sync
          </Button>
          <Button
            variant="ghost"
            onPress={() => {
              onDecide({ choice: 'cancel', keepPhotos: true });
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function SignupFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [deviceName, setDeviceName] = useState(() => inferDefaultDeviceName());
  const [submittedOnce, setSubmittedOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdKit, setCreatedKit] = useState<{
    readonly username: string;
    readonly recoveryKey: string;
  } | null>(null);

  if (createdKit) {
    return (
      <RecoveryKitStep
        username={createdKit.username}
        recoveryKey={createdKit.recoveryKey}
        submitLabel="Confirm recovery kit"
        onConfirm={async () => {
          await markRecoveryKitChecked();
          pushToast({
            message: 'Account created · Syncing your local data',
            variant: 'success',
          });
          await navigate({ to: '/account' });
        }}
      />
    );
  }

  const userCheck = checkUsername(username);
  const devCheck = validateDeviceNameInput(deviceName);

  const showUsernameErr =
    (username.length > 0 || submittedOnce) && !userCheck.ok
      ? usernameErrorCopy(userCheck.reason)
      : undefined;
  const showDeviceErr =
    (deviceName.length === 0 || submittedOnce) && !devCheck.ok ? devCheck.error : undefined;

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedOnce(true);
    setFormError(null);
    if (!isOnline) return;
    if (!userCheck.ok || !devCheck.ok) return;
    if (passphrase.length === 0) {
      setFormError('Enter or generate a passphrase to continue.');
      return;
    }

    setBusy(true);
    try {
      const res = await createAccount(userCheck.username, passphrase, devCheck.deviceName);
      if (!res.ok) {
        setFormError(accountFailureCopy(res, 'login'));
        return;
      }
      setCreatedKit({ username: userCheck.username, recoveryKey: res.recoveryKey });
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

      <Card title="Create encrypted account">
        <div className="flex flex-col gap-4">
          <TextField
            label="Username"
            placeholder="e.g. alex"
            value={username}
            onChange={setUsername}
            isDisabled={busy}
            autoComplete="username"
            description="3–32 characters: lowercase letters, numbers, dots, underscores or hyphens. No email needed."
            {...(showUsernameErr ? { errorMessage: showUsernameErr } : {})}
          />

          <PassphraseField
            label="Passphrase"
            value={passphrase}
            onChange={setPassphrase}
            username={userCheck.ok ? userCheck.username : username || null}
            isDisabled={busy}
          />

          <TextField
            label="Device name"
            value={deviceName}
            onChange={setDeviceName}
            isDisabled={busy}
            description="Shown in your active sessions list so you can recognise this device."
            {...(showDeviceErr ? { errorMessage: showDeviceErr } : {})}
          />

          <p className="m-0 rounded-[var(--radius-md)] bg-surface-sunken p-3 text-[length:var(--text-xs)] leading-relaxed text-fg-muted">
            If you lose both your passphrase and recovery kit with no signed-in device left, your
            cloud data cannot be recovered.
          </p>

          <Button
            type="submit"
            variant="primary"
            fullWidth
            isDisabled={busy || !isOnline}
          >
            {busy ? 'Deriving encryption key…' : 'Create account & upload local data'}
          </Button>
        </div>
      </Card>

      <Card title="Privacy summary">
        <div className="flex flex-col gap-2 text-[length:var(--text-xs)] leading-relaxed text-fg-muted">
          <p className="m-0">
            <strong className="font-semibold text-fg">What the sync server can see:</strong> your
            username, how many encrypted records you store, their sizes, and when your devices sync.
          </p>
          <p className="m-0">
            <strong className="font-semibold text-fg">What the sync server cannot see:</strong> your
            food diary, workouts, weights, targets, notes, or custom foods—they are encrypted on
            your device before upload.
          </p>
        </div>
      </Card>
    </form>
  );
}

export function SigninFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const existingIdentity = useAccountIdentity();

  const [username, setUsername] = useState(() => existingIdentity?.username ?? '');
  const [passphrase, setPassphrase] = useState('');
  const [deviceName, setDeviceName] = useState(
    () => existingIdentity?.deviceName ?? inferDefaultDeviceName(),
  );
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingChoice, setPendingChoice] = useState<PendingDataChoice | null>(null);

  if (pendingChoice) {
    return (
      <DataTransitionChoiceCard
        reason={pendingChoice.reason}
        onDecide={(decision) => {
          const resolve = pendingChoice.resolve;
          setPendingChoice(null);
          resolve(decision);
        }}
      />
    );
  }

  const devCheck = validateDeviceNameInput(deviceName);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline) return;

    const effectiveUsername = username.trim() || existingIdentity?.username || '';
    if (!effectiveUsername || !passphrase) {
      setFormError('Enter both your username and passphrase.');
      return;
    }
    if (!devCheck.ok) {
      setFormError(devCheck.error);
      return;
    }

    setBusy(true);
    let chosenPhotos = true;
    try {
      const res = await signIn(effectiveUsername, passphrase, devCheck.deviceName, {
        chooseData: (reason) =>
          new Promise<DataChoice>((resolve) => {
            setPendingChoice({
              reason,
              resolve: (decision) => {
                chosenPhotos = decision.keepPhotos;
                resolve(decision.choice);
              },
            });
          }),
        keepPhotos: () => chosenPhotos,
      });

      if (!res.ok) {
        if (res.error === 'cancelled') return;
        setFormError(accountFailureCopy(res, 'login'));
        return;
      }

      pushToast({ message: 'Signed in · Syncing your data', variant: 'success' });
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

      <Card title="Sign in">
        <div className="flex flex-col gap-4">
          <TextField
            label="Username"
            placeholder="Your username"
            value={username || (existingIdentity?.username ?? '')}
            onChange={setUsername}
            isDisabled={busy}
            autoComplete="username"
          />

          <TextField
            type="password"
            label="Passphrase"
            value={passphrase}
            onChange={setPassphrase}
            isDisabled={busy}
            autoComplete="current-password"
          />

          <TextField
            label="Device name"
            value={deviceName}
            onChange={setDeviceName}
            isDisabled={busy}
            {...(!devCheck.ok ? { errorMessage: devCheck.error } : {})}
          />

          <Button
            type="submit"
            variant="primary"
            fullWidth
            isDisabled={busy || !isOnline}
          >
            {busy ? 'Deriving encryption key…' : 'Sign in'}
          </Button>

          <div className="pt-1 text-center">
            <Link
              to="/account/$flow"
              params={{ flow: 'recover' }}
              className="text-[length:var(--text-sm)] font-medium text-accent-text underline"
            >
              Forgot passphrase? Use recovery kit
            </Link>
          </div>
        </div>
      </Card>
    </form>
  );
}

export function RecoverFlow({ isOnline }: { readonly isOnline: boolean }) {
  const navigate = useNavigate();
  const existingIdentity = useAccountIdentity();

  const [username, setUsername] = useState(() => existingIdentity?.username ?? '');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [deviceName, setDeviceName] = useState(
    () => existingIdentity?.deviceName ?? inferDefaultDeviceName(),
  );
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingChoice, setPendingChoice] = useState<PendingDataChoice | null>(null);
  const [recoveredKit, setRecoveredKit] = useState<{
    readonly username: string;
    readonly recoveryKey: string;
  } | null>(null);

  if (recoveredKit) {
    return (
      <RecoveryKitStep
        username={recoveredKit.username}
        recoveryKey={recoveredKit.recoveryKey}
        submitLabel="Confirm new recovery kit"
        notice="Your previous recovery kit no longer works. Save and confirm this newly rotated recovery kit."
        onConfirm={async () => {
          await markRecoveryKitChecked();
          pushToast({
            message: 'Account recovered. All other devices have been signed out.',
            variant: 'success',
          });
          await navigate({ to: '/account' });
        }}
      />
    );
  }

  if (pendingChoice) {
    return (
      <DataTransitionChoiceCard
        reason={pendingChoice.reason}
        onDecide={(decision) => {
          const resolve = pendingChoice.resolve;
          setPendingChoice(null);
          resolve(decision);
        }}
      />
    );
  }

  const devCheck = validateDeviceNameInput(deviceName);
  const normalizedKey = normalizeRecoveryKey(recoveryKeyInput);

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!isOnline) return;

    const effectiveUsername = (username.trim() || existingIdentity?.username || '').trim();
    if (!effectiveUsername) {
      setFormError('Enter your username to continue.');
      return;
    }
    if (!normalizedKey) {
      setFormError('Enter your full 30-character recovery key.');
      return;
    }
    if (!newPassphrase) {
      setFormError('Choose a new passphrase to protect your account.');
      return;
    }
    if (!devCheck.ok) {
      setFormError(devCheck.error);
      return;
    }

    setBusy(true);
    let chosenPhotos = true;
    try {
      const res = await recover(
        effectiveUsername,
        normalizedKey,
        newPassphrase,
        devCheck.deviceName,
        {
          chooseData: (reason) =>
            new Promise<DataChoice>((resolve) => {
              setPendingChoice({
                reason,
                resolve: (decision) => {
                  chosenPhotos = decision.keepPhotos;
                  resolve(decision.choice);
                },
              });
            }),
          keepPhotos: () => chosenPhotos,
        },
      );

      if (!res.ok) {
        if (res.error === 'cancelled') return;
        setFormError(accountFailureCopy(res, 'recoverStart'));
        return;
      }

      const checkedUser = checkUsername(effectiveUsername);
      setRecoveredKit({
        username: checkedUser.ok ? checkedUser.username : effectiveUsername,
        recoveryKey: res.recoveryKey,
      });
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

      <Card title="Recover account with kit">
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            Enter your username and 30-character recovery key, then choose a new passphrase.
            Recovering signs out other devices and generates a fresh recovery kit.
          </p>

          <TextField
            label="Username"
            placeholder="Your username"
            value={username || (existingIdentity?.username ?? '')}
            onChange={setUsername}
            isDisabled={busy}
            autoComplete="username"
          />

          <TextField
            label="Recovery key"
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            value={recoveryKeyInput}
            onChange={setRecoveryKeyInput}
            isDisabled={busy}
            autoComplete="off"
            description="Spaces, hyphens and lowercase letters are accepted automatically."
          />

          <PassphraseField
            label="New passphrase"
            value={newPassphrase}
            onChange={setNewPassphrase}
            username={username.trim() || existingIdentity?.username || null}
            isDisabled={busy}
          />

          <TextField
            label="Device name"
            value={deviceName}
            onChange={setDeviceName}
            isDisabled={busy}
            {...(!devCheck.ok ? { errorMessage: devCheck.error } : {})}
          />

          <Button
            type="submit"
            variant="primary"
            fullWidth
            isDisabled={busy || !isOnline}
          >
            {busy ? 'Deriving encryption key…' : 'Recover account'}
          </Button>
        </div>
      </Card>
    </form>
  );
}
