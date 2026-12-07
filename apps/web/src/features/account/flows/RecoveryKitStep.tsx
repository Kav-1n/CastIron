/**
 * Mandatory Recovery Kit display, `.txt` download, print view, 2-group confirmation, and
 * navigation blocker (`B8.md` deliverable 6, `B8-review.md` #4, `msg_9f62dcab0060`).
 */
import { useRef, useState } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { Copy, Download, Printer } from 'lucide-react';
import { saveDownloadFile } from '@/features/settings';
import { todayDay } from '@/lib/dates';
import { normalizeRecoveryKey } from '@/sync';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';

export const RECOVERY_GROUP_COUNT = 6;
export const RECOVERY_GROUP_SIZE = 5;

export function splitRecoveryKeyGroups(rawKey: string): readonly string[] {
  const canonical = normalizeRecoveryKey(rawKey);
  if (!canonical) {
    return rawKey
      .trim()
      .split(/[\s-]+/)
      .filter((part) => part.length > 0);
  }
  const groups: string[] = [];
  for (let i = 0; i < canonical.length; i += RECOVERY_GROUP_SIZE) {
    groups.push(canonical.slice(i, i + RECOVERY_GROUP_SIZE));
  }
  return groups;
}

export function formatRecoveryKeyHyphenated(rawKey: string): string {
  return splitRecoveryKeyGroups(rawKey).join('-');
}

/**
 * Normalizes a single 5-character group using B4b's `normalizeRecoveryKey` (Crockford base32:
 * uppercase, strip spaces/hyphens, map `I/L` -> `1` and `O` -> `0`, reject `U` or wrong length).
 */
export function normalizeSingleRecoveryGroup(input: string): string | null {
  const padded = `${input}-00000-00000-00000-00000-00000`;
  const normalized = normalizeRecoveryKey(padded);
  return normalized === null ? null : normalized.slice(0, RECOVERY_GROUP_SIZE);
}

export function doesRecoveryGroupMatch(expectedGroup: string, typedInput: string): boolean {
  const expectedNorm = normalizeSingleRecoveryGroup(expectedGroup);
  const typedNorm = normalizeSingleRecoveryGroup(typedInput);
  return expectedNorm !== null && typedNorm !== null && expectedNorm === typedNorm;
}

export function pickTwoDistinctGroupIndices(
  randomFn: () => number = () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return (buf[0] ?? 0) / 0x1_0000_0000;
  },
): readonly [number, number] {
  const first = Math.min(
    RECOVERY_GROUP_COUNT - 1,
    Math.floor(randomFn() * RECOVERY_GROUP_COUNT),
  );
  const offset = 1 + Math.min(RECOVERY_GROUP_COUNT - 2, Math.floor(randomFn() * (RECOVERY_GROUP_COUNT - 1)));
  const second = (first + offset) % RECOVERY_GROUP_COUNT;
  return first < second ? [first, second] : [second, first];
}

export function buildRecoveryKitTextFile(params: {
  readonly username: string;
  readonly recoveryKey: string;
  readonly createdDate: string;
}): string {
  const formattedKey = formatRecoveryKeyHyphenated(params.recoveryKey);
  return [
    'CASTIRON RECOVERY KIT',
    '=====================',
    '',
    `Account username: @${params.username}`,
    `Generated date:   ${params.createdDate}`,
    '',
    'Recovery key (30 characters):',
    formattedKey,
    '',
    'How to use this kit:',
    '1. Open Castiron -> Account & Sync -> Forgot passphrase? Use recovery kit.',
    '2. Enter your username and the 30-character recovery key above.',
    '3. Choose a new passphrase and save the newly rotated recovery kit.',
    '',
    'Security note:',
    '- Your passphrase is NEVER included in this file.',
    '- Store this kit somewhere private (a password manager or printed in a safe place).',
    '- If you lose both your passphrase and this recovery kit with no signed-in device left,',
    '  your encrypted cloud backup cannot be decrypted by anyone.',
    '',
  ].join('\n');
}

export interface RecoveryKitStepProps {
  readonly username: string;
  readonly recoveryKey: string;
  readonly submitLabel: string;
  readonly notice?: string;
  readonly onConfirm: () => void | Promise<void>;
}

export function RecoveryKitStep({
  username,
  recoveryKey,
  submitLabel,
  notice,
  onConfirm,
}: RecoveryKitStepProps) {
  const groups = splitRecoveryKeyGroups(recoveryKey);
  const formattedKey = groups.join('-');
  const [[firstIdx, secondIdx]] = useState(() => pickTwoDistinctGroupIndices());

  const [firstInput, setFirstInput] = useState('');
  const [secondInput, setSecondInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const confirmedRef = useRef(false);
  const [confirmedState, setConfirmedState] = useState(false);

  const blocker = useBlocker({
    shouldBlockFn: () => !confirmedRef.current,
    enableBeforeUnload: !confirmedState,
    disabled: confirmedState,
    withResolver: true,
  });

  const expectedFirst = groups[firstIdx] ?? '';
  const expectedSecond = groups[secondIdx] ?? '';
  const firstMatches = doesRecoveryGroupMatch(expectedFirst, firstInput);
  const secondMatches = doesRecoveryGroupMatch(expectedSecond, secondInput);
  const bothConfirmed = firstMatches && secondMatches;

  const firstTouchedInvalid =
    firstInput.trim().length >= RECOVERY_GROUP_SIZE && !firstMatches;
  const secondTouchedInvalid =
    secondInput.trim().length >= RECOVERY_GROUP_SIZE && !secondMatches;

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(formattedKey);
      pushToast({ message: 'Recovery key copied', variant: 'success' });
    } catch {
      pushToast({
        message: "Couldn't copy automatically — select the key above to copy it.",
        variant: 'error',
      });
    }
  };

  const handleDownloadKit = async () => {
    const dateStr = todayDay();
    const content = buildRecoveryKitTextFile({
      username,
      recoveryKey: formattedKey,
      createdDate: dateStr,
    });
    const safeUser = username.replace(/[^a-z0-9._-]/gi, '') || 'account';
    const file = new File([content], `castiron-recovery-kit-${safeUser}.txt`, {
      type: 'text/plain;charset=utf-8',
    });
    await saveDownloadFile(file);
  };

  const handlePrintKit = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleSubmitConfirm = async () => {
    if (!bothConfirmed || submitting) return;
    setSubmitting(true);
    confirmedRef.current = true;
    setConfirmedState(true);
    try {
      await onConfirm();
    } catch (err) {
      confirmedRef.current = false;
      setConfirmedState(false);
      setSubmitting(false);
      throw err;
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {notice ? <Banner variant="warning">{notice}</Banner> : null}

      <Card title="Save your recovery kit">
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            Store this 30-character recovery key in your password manager or print it now. We never
            see this key and cannot recover your encrypted cloud data without it.
          </p>

          <div
            data-testid="recovery-kit-groups"
            aria-label={`Recovery key for @${username}`}
            className="grid grid-cols-2 gap-2.5 rounded-[var(--radius-md)] border border-line-strong bg-surface-sunken p-4 sm:grid-cols-3 print:border-black print:bg-white print:text-black"
          >
            {groups.map((grp, idx) => (
              <div
                key={`grp-${String(idx)}`}
                className="flex flex-col gap-0.5 rounded-[var(--radius-sm)] bg-surface-raised px-3 py-2 text-center print:border print:border-black print:bg-white"
              >
                <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
                  Group {String(idx + 1)}
                </span>
                <span className="font-[family-name:var(--font-mono)] text-[length:var(--text-base)] font-bold tracking-widest text-fg select-all">
                  {grp}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Copy className="h-4 w-4" />}
              onPress={() => {
                void handleCopyKey();
              }}
            >
              Copy key
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Download className="h-4 w-4" />}
              onPress={() => {
                void handleDownloadKit();
              }}
            >
              Download kit (.txt)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Printer className="h-4 w-4" />}
              onPress={handlePrintKit}
            >
              Print kit
            </Button>
          </div>
        </div>
      </Card>

      <Card title="Confirm you saved it" className="print:hidden">
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Enter group {String(firstIdx + 1)} and group {String(secondIdx + 1)} from your recovery
            key to continue.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              label={`Group ${String(firstIdx + 1)}`}
              placeholder="XXXXX"
              value={firstInput}
              onChange={setFirstInput}
              autoComplete="off"
              {...(firstTouchedInvalid
                ? { errorMessage: `Doesn't match group ${String(firstIdx + 1)}.` }
                : {})}
            />
            <TextField
              label={`Group ${String(secondIdx + 1)}`}
              placeholder="XXXXX"
              value={secondInput}
              onChange={setSecondInput}
              autoComplete="off"
              {...(secondTouchedInvalid
                ? { errorMessage: `Doesn't match group ${String(secondIdx + 1)}.` }
                : {})}
            />
          </div>

          <Button
            variant="primary"
            fullWidth
            isDisabled={!bothConfirmed || submitting}
            onPress={() => {
              void handleSubmitConfirm();
            }}
          >
            {submitting ? 'Saving…' : submitLabel}
          </Button>
        </div>
      </Card>

      <AlertDialog
        isOpen={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open && blocker.status === 'blocked') {
            blocker.reset();
          }
        }}
        title="Leave without confirming your recovery kit?"
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                if (blocker.status === 'blocked') blocker.reset();
              }}
            >
              Stay and confirm
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                if (blocker.status === 'blocked') blocker.proceed();
              }}
            >
              Leave anyway
            </Button>
          </>
        }
      >
        If you leave before saving and confirming this recovery kit, you won&apos;t see this exact
        key again unless you generate a new kit using your passphrase.
      </AlertDialog>
    </div>
  );
}
