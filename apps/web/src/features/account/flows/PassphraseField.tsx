/**
 * Reusable new-passphrase input with 1-tap 6-word EFF passphrase generator, Copy button,
 * Show/Hide toggle, and live worker-backed validation (`checkPassphrase`, `B8.md` deliverable 6).
 */
import { useEffect, useState } from 'react';
import { Copy, Sparkles } from 'lucide-react';
import { checkPassphrase, generatePassphrase } from '@/sync';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { passphraseReasonCopy } from '../errors';

export interface PassphraseFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly username: string | null;
  readonly isDisabled?: boolean;
  readonly autoComplete?: string;
  /** An error from the form (an empty field on submit, a server refusal); the live rule check takes precedence. */
  readonly errorMessage?: string;
}

export function PassphraseField({
  label,
  value,
  onChange,
  username,
  isDisabled = false,
  autoComplete = 'new-password',
  errorMessage,
}: PassphraseFieldProps) {
  const [liveError, setLiveError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (value.length === 0) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void checkPassphrase(value, username).then((res) => {
        if (!active) return;
        setLiveError(res.ok ? null : passphraseReasonCopy(res.reason));
      });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [username, value]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const phrase = await generatePassphrase();
      onChange(phrase);
      setLiveError(null);
    } catch {
      // `account.ts` could not load (logged by `@/sync`); the button comes back so another tap can try again.
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ message: 'Passphrase copied', variant: 'success' });
    } catch {
      pushToast({
        message: "Couldn't copy passphrase automatically.",
        variant: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <TextField
        type="password"
        label={label}
        value={value}
        onChange={(next) => {
          onChange(next);
          if (next.length === 0) setLiveError(null);
        }}
        isDisabled={isDisabled}
        autoComplete={autoComplete}
        description="15–128 characters, or generate a random 6-word passphrase below."
        {...(value.length > 0 && liveError
          ? { errorMessage: liveError }
          : errorMessage !== undefined
            ? { errorMessage }
            : {})}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<Sparkles className="h-4 w-4" />}
          isDisabled={isDisabled || generating}
          onPress={() => {
            void handleGenerate();
          }}
        >
          Generate 6-word passphrase
        </Button>
        {value.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Copy className="h-4 w-4" />}
            isDisabled={isDisabled}
            onPress={() => {
              void handleCopy();
            }}
          >
            Copy passphrase
          </Button>
        ) : null}
      </div>
    </div>
  );
}
