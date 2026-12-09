import { useId, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Banner } from '@/ui/Banner';
import { BrandMark } from '@/ui/BrandMark';
import { Button } from '@/ui/Button';
import { isIosSafari, isStandalone, useInstallPrompt } from '@/lib/install';
import { clearDraft } from './draft';
import { SETUP_FAILED_NOTICE, skipSetup } from './finish';
import { InstallSteps } from './InstallSteps';

const FACTS = [
  'Works offline, no account',
  'Free forever, zero ads',
  'Optional E2E encrypted sync',
] as const;

const TIP = "Add to Home Screen to keep your data safe from Safari's 7-day cleanup.";

/** `/welcome`: the privacy promise, the install tip (ON-4) and the three ways in (ON-1). */
export function WelcomePage() {
  const navigate = useNavigate();
  const install = useInstallPrompt();
  const [showSteps, setShowSteps] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [failed, setFailed] = useState(false);
  const stepsId = useId();
  const showIosTip = isIosSafari() && !isStandalone();

  const skip = async () => {
    setSkipping(true);
    setFailed(false);
    try {
      await skipSetup();
      // An abandoned draft must not come back when setup is run again later in this tab.
      clearDraft();
      await navigate({ to: '/today' });
    } catch {
      setFailed(true);
      setSkipping(false);
    }
  };

  return (
    <div className="flex min-h-full w-full justify-center bg-surface-canvas px-4 pt-[calc(var(--space-8)+var(--safe-top))] pb-[calc(var(--space-6)+var(--safe-bottom))]">
      <div className="flex w-full max-w-[520px] flex-col items-center gap-6 lg:my-auto">
        <BrandMark className="h-14 w-14" />
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="m-0 text-[length:var(--text-3xl)] font-bold tracking-tight text-fg">
            Castiron
          </h1>
          <p className="m-0 text-[length:var(--text-base)] text-fg-muted">
            Strength training and nutrition, calm and yours.
          </p>
        </div>

        <ul className="m-0 flex w-full list-none flex-col gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4">
          {FACTS.map((fact) => (
            <li
              key={fact}
              className="flex items-start gap-2 text-[length:var(--text-base)] text-fg"
            >
              <span
                aria-hidden="true"
                className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
              />
              <span>{fact}</span>
            </li>
          ))}
        </ul>

        {showIosTip ? (
          <section
            aria-label="Install on your Home Screen"
            className="flex w-full flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle border-l-4 border-l-info bg-surface-raised p-4"
          >
            <p className="m-0 text-[length:var(--text-base)] text-fg">{TIP}</p>
            <div>
              <Button
                variant="soft"
                aria-expanded={showSteps}
                aria-controls={stepsId}
                onPress={() => {
                  setShowSteps((open) => !open);
                }}
              >
                How to install
              </Button>
            </div>
            <div id={stepsId} hidden={!showSteps}>
              {showSteps ? <InstallSteps /> : null}
            </div>
          </section>
        ) : null}

        {install.canPrompt ? (
          <Button
            variant="soft"
            fullWidth
            onPress={() => {
              void install.prompt();
            }}
          >
            Install Castiron
          </Button>
        ) : null}

        {failed ? <Banner variant="danger">{SETUP_FAILED_NOTICE}</Banner> : null}

        <div className="flex w-full flex-col gap-3">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            isDisabled={skipping}
            onPress={() => {
              void navigate({ to: '/onboarding/units' });
            }}
          >
            Get started
          </Button>
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            isDisabled={skipping}
            onPress={() => {
              void navigate({ to: '/account/signin' });
            }}
          >
            I already have an account
          </Button>
        </div>

        <Button
          variant="ghost"
          isPending={skipping}
          onPress={() => {
            void skip();
          }}
        >
          Skip setup and go straight to app
        </Button>
      </div>
    </div>
  );
}
