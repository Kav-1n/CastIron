import {
  Component,
  createRef,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { assessProfile } from '@/features/targets';
import { log } from '@/lib/log';
import { onDeviceSessionDataRemoved } from '@/lib/storage';
import { announcePolite } from '@/ui/Toast';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { todayDay } from '@/lib/dates';
import { clearDraft, emptyDraft, writeDraft, type OnboardingDraft } from './draft';
import {
  finishOnboarding,
  planOnboarding,
  SETUP_FAILED_NOTICE,
  type OnboardingPlan,
} from './finish';
import { FocusStep } from './FocusStep';
import { GoalStep, isGoalWeightLowBmi } from './GoalStep';
import { loadOnboarding, saveUnits } from './load';
import { ProfileStep } from './ProfileStep';
import { onboardingSteps } from './slots';
import { stepTitle, visibleSteps } from './stepList';
import { isStepId, STEP_IDS, type StepId } from './steps';
import { SummaryStep } from './SummaryStep';
import { UnitsStep } from './UnitsStep';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | { readonly status: 'ready'; readonly draft: OnboardingDraft; readonly restart: number };

type PlanResult =
  { readonly status: 'error' } | { readonly status: 'ready'; readonly plan: OnboardingPlan };

/** A plan result belongs to the draft and attempt it was worked out for; any other pair means it is loading. */
interface PlanState {
  readonly draft: OnboardingDraft;
  readonly attempt: number;
  readonly result: PlanResult;
}

/** `/onboarding/$step`: the five-step setup (ON-2). Every answer lives in the draft until the summary's one write. */
export function OnboardingPage() {
  const stepParam: unknown = useParams({
    strict: false,
    select: (params: Record<string, unknown>): unknown => params.step,
  });
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // Removing this device's data (here or in another tab) starts the setup over: an empty draft on the first step,
  // never written back until the user answers again (WIPE-EPOCH). Each removal makes a new draft, so the flow remounts.
  const navigate = useNavigate();

  useEffect(
    () =>
      onDeviceSessionDataRemoved(() => {
        setLoad((previous) => ({
          status: 'ready',
          draft: emptyDraft(),
          restart: previous.status === 'ready' ? previous.restart + 1 : 1,
        }));
        void navigate({ to: `/onboarding/${STEP_IDS[0]}`, replace: true });
      }),
    [navigate],
  );

  useEffect(() => {
    let cancelled = false;
    loadOnboarding().then(
      (loaded) => {
        if (!cancelled)
          setLoad((current) =>
            current.status === 'loading'
              ? { status: 'ready', draft: loaded.draft, restart: 0 }
              : current,
          );
      },
      () => {
        if (!cancelled)
          setLoad((current) => (current.status === 'loading' ? { status: 'error' } : current));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const step = typeof stepParam === 'string' && isStepId(stepParam) ? stepParam : null;

  if (load.status === 'loading') {
    return (
      <div className="mx-auto w-full max-w-[560px] p-4">
        <LoadingSkeleton lines={5} label="Loading setup" />
      </div>
    );
  }
  if (load.status === 'error' || step === null) {
    return (
      <div className="mx-auto w-full max-w-[560px] p-4">
        <ErrorState
          title="Setup didn't load"
          description="Your data is safe on this device. Try again."
          onRetry={() => {
            setLoad({ status: 'loading' });
            setAttempt((value) => value + 1);
          }}
        />
      </div>
    );
  }
  return (
    <OnboardingFlow
      key={load.restart}
      step={step}
      initial={load.draft}
      writeInitial={load.restart === 0}
    />
  );
}

interface FlowProps {
  readonly step: StepId;
  readonly initial: OnboardingDraft;
  /** `false` after a removal of this device's data: the empty draft is kept only once the user answers. */
  readonly writeInitial: boolean;
}

/**
 * "Step N of M" as a labelled progress bar. Plain markup on purpose: the shared `ProgressBar` pulls React Aria's
 * number-formatting and label hooks into the initial route chunk (200 KB budget) as soon as a lazy route uses it.
 */
function StepProgress({ step, total }: { readonly step: number; readonly total: number }) {
  const label = `Step ${String(step)} of ${String(total)}`;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[length:var(--text-sm)] font-medium text-fg">{label}</span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={step}
        data-ui="progress-track"
        className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-surface-sunken"
      >
        <div
          data-ui="progress-fill"
          className="h-full rounded-[var(--radius-full)] bg-accent transition-[width] duration-[var(--duration-normal)]"
          style={{ width: `${String((step / total) * 100)}%` }}
        />
      </div>
    </div>
  );
}

/**
 * Step-local error boundary for lazy onboarding steps (`ProfileFields`, `ProgramOnboardingStep`, K62 / Q3-4-6).
 * Keeps the onboarding header (Back, Skip, StepProgress) usable and remounts the lazy step on Try again so
 * `retryableLazy` re-imports the chunk.
 */
export class StepChunkBoundary extends Component<
  {
    readonly step: StepId;
    readonly onFailedChange: (step: StepId, failed: boolean) => void;
    readonly onRecovered?: () => void;
    readonly children: ReactNode;
  },
  { readonly failed: boolean; readonly attempt: number }
> {
  override state = { failed: false, attempt: 0 };
  private pendingRecovery = false;
  private readonly errorRef = createRef<HTMLDivElement>();

  static getDerivedStateFromError(): { failed: true } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.pendingRecovery = false;
    log('warn', 'onboarding', 'step.chunkFailed', { step: this.props.step });
    this.props.onFailedChange(this.props.step, true);
  }

  override componentDidUpdate(
    _prevProps: Readonly<{ step: StepId }>,
    prevState: Readonly<{ failed: boolean; attempt: number }>,
  ): void {
    if (this.pendingRecovery && !this.state.failed) {
      this.pendingRecovery = false;
      this.props.onRecovered?.();
    } else if (this.state.failed && this.state.attempt > prevState.attempt) {
      this.errorRef.current?.focus({ preventScroll: true });
    }
  }

  override componentWillUnmount(): void {
    if (this.state.failed) {
      this.props.onFailedChange(this.props.step, false);
    }
  }

  override render(): ReactNode {
    if (!this.state.failed) {
      return <div key={this.state.attempt}>{this.props.children}</div>;
    }
    return (
      <div ref={this.errorRef} tabIndex={-1} className="outline-none">
        <ErrorState
          title="This step didn't load"
          description="Your answers are kept. Try again, or skip this step for now."
          onRetry={() => {
            this.pendingRecovery = true;
            this.props.onFailedChange(this.props.step, false);
            this.setState((prev) => ({
              failed: false,
              attempt: prev.attempt + 1,
            }));
          }}
        />
      </div>
    );
  }
}

function OnboardingFlow({ step, initial, writeInitial }: FlowProps) {
  const navigate = useNavigate();
  const slots = onboardingSteps;
  const [today] = useState(() => todayDay());
  const [draft, setDraft] = useState(initial);
  const steps = visibleSteps(slots, draft.focus);
  // Per-step state is keyed by the step it belongs to, so moving on resets it without an effect.
  const [slotState, setSlotState] = useState<{ step: StepId; valid: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failedAt, setFailedAt] = useState<StepId | null>(null);
  const [chunkFailedStep, setChunkFailedStep] = useState<StepId | null>(null);
  const [planState, setPlanState] = useState<PlanState | null>(null);
  const [planAttempt, setPlanAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  const index = steps.indexOf(step);
  const total = steps.length;
  const title = stepTitle(step, slots);
  const programHidden = step === 'program' && index === -1;
  const previous = index > 0 ? steps[index - 1] : undefined;
  const next = index >= 0 ? steps[index + 1] : undefined;

  const slotValid = slotState?.step === step ? slotState.valid : true;
  const failed = failedAt === step;
  const plan: { status: 'loading' } | PlanResult =
    planState?.draft === draft && planState.attempt === planAttempt
      ? planState.result
      : { status: 'loading' };

  const update = (patch: Partial<OnboardingDraft>) => {
    setDraft((current) => {
      const merged = { ...current, ...patch };
      // If switching focus to 'nutrition' hides the program step, drop any stale program choice.
      if (merged.focus === 'nutrition' && 'program' in merged.slots) {
        return {
          ...merged,
          slots: Object.fromEntries(
            Object.entries(merged.slots).filter(([key]) => key !== 'program'),
          ),
        };
      }
      return merged;
    });
    setFailedAt(null);
  };
  const setSlotValid = useCallback(
    (valid: boolean) => {
      setSlotState((prev) =>
        prev?.step === step && prev.valid === valid ? prev : { step, valid },
      );
    },
    [step],
  );
  const onStepChunkFailed = useCallback((failedStep: StepId, isFailed: boolean) => {
    setChunkFailedStep((current) =>
      isFailed ? failedStep : current === failedStep ? null : current,
    );
  }, []);
  const focusHeading = useCallback(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  // A reload keeps the draft.
  useEffect(() => {
    if (!writeInitial && draft === initial) return;
    writeDraft(draft);
  }, [draft, initial, writeInitial]);

  // The program step is hidden until a feature registers one.
  useEffect(() => {
    if (programHidden) void navigate({ to: '/onboarding/summary', replace: true });
  }, [programHidden, navigate]);

  // Focus moves to the step heading and the change is announced. Deferred: the shell focuses `main` on navigation.
  useEffect(() => {
    if (index < 0) return;
    announcePolite(`Step ${String(index + 1)} of ${String(total)}: ${title}`);
    const id = window.setTimeout(() => {
      heading.current?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(id);
    };
  }, [index, total, title]);

  // The summary's plan follows the draft.
  useEffect(() => {
    if (step !== 'summary') return;
    let cancelled = false;
    planOnboarding(draft, today).then(
      (result) => {
        if (!cancelled)
          setPlanState({ draft, attempt: planAttempt, result: { status: 'ready', plan: result } });
      },
      () => {
        if (!cancelled) setPlanState({ draft, attempt: planAttempt, result: { status: 'error' } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [step, draft, today, planAttempt]);

  if (programHidden) return null;

  const go = (target: StepId) => {
    void navigate({ to: `/onboarding/${target}` });
  };

  const assessment = assessProfile(draft.profile, today);
  const stepChunkFailed = chunkFailedStep === step;
  const canContinue = stepChunkFailed
    ? false
    : step === 'profile'
      ? assessment.valid
      : step === 'goal'
        ? !isGoalWeightLowBmi(draft, today)
        : step === 'program'
          ? slotValid
          : step === 'summary'
            ? plan.status === 'ready'
            : true;

  const finish = async (answers: OnboardingDraft) => {
    setBusy(true);
    setFailedAt(null);
    try {
      await finishOnboarding(answers);
      clearDraft();
      await navigate({ to: '/today' });
    } catch {
      setFailedAt(step);
      setBusy(false);
    }
  };

  const activeSlot = slots.find((candidate) => candidate.id === step);
  const slotFooter = activeSlot?.footer;

  const advance = async () => {
    if (busy || !canContinue) return;
    if (step === 'summary') {
      await finish(draft);
      return;
    }
    setBusy(true);
    setFailedAt(null);
    try {
      if (step === 'units') await saveUnits(draft.units);
      if (step === 'profile') update({ skippedProfile: false, skippedGoal: false });
      if (step === 'goal') update({ skippedGoal: false });
      if (activeSlot && slotFooter?.onPrimary) {
        const nextVal = slotFooter.onPrimary(draft.slots[activeSlot.id]);
        update({ slots: { ...draft.slots, [activeSlot.id]: nextVal } });
      }
      if (next !== undefined) go(next);
    } catch {
      setFailedAt(step);
    } finally {
      setBusy(false);
    }
  };

  const secondaryAction = () => {
    if (busy || !activeSlot || !slotFooter) return;
    if (slotFooter.onSecondary) {
      const nextVal = slotFooter.onSecondary(draft.slots[activeSlot.id]);
      update({ slots: { ...draft.slots, [activeSlot.id]: nextVal } });
    }
    if (next !== undefined) go(next);
  };

  const skip = async () => {
    if (busy) return;
    if (step === 'summary') {
      // Skipping the summary turns targets off but keeps everything else the user answered.
      await finish({ ...draft, skippedGoal: true });
      return;
    }
    if (step === 'profile') update({ skippedProfile: true, skippedGoal: true });
    if (step === 'goal') update({ skippedGoal: true });
    if (step === 'program') {
      update({
        slots: Object.fromEntries(Object.entries(draft.slots).filter(([key]) => key !== 'program')),
      });
    }
    // Skipping the profile also skips the goal: a goal needs the profile to mean anything.
    const after = step === 'profile' ? steps[steps.indexOf('goal') + 1] : next;
    if (after !== undefined) go(after);
  };

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    void advance();
  };

  const isSummary = step === 'summary';
  const SlotComponent = activeSlot?.Component;
  const visibleSlotIds = new Set<string>(steps);
  const slotSummaryLines = isSummary
    ? slots
        .filter((s) => visibleSlotIds.has(s.id))
        .map((s) => s.summaryLine?.(draft.slots[s.id]) ?? null)
        .filter((line): line is string => line !== null && line.length > 0)
    : [];

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="mx-auto flex min-h-full w-full max-w-[560px] flex-col lg:my-auto lg:min-h-0 lg:rounded-[var(--radius-lg)] lg:border lg:border-line-subtle lg:bg-surface-raised"
    >
      <header className="flex flex-col gap-2 px-4 pt-[calc(var(--space-2)+var(--safe-top))] pb-3 lg:pt-3">
        <div className="flex items-center justify-between gap-2">
          {previous === undefined ? (
            <span className="h-[44px] w-[44px]" aria-hidden="true" />
          ) : (
            <Button
              variant="ghost"
              isDisabled={busy}
              leadingIcon={<ChevronLeft className="h-5 w-5" aria-hidden="true" />}
              onPress={() => {
                go(previous);
              }}
            >
              Back
            </Button>
          )}
          <Button
            variant="ghost"
            isDisabled={busy}
            onPress={() => {
              void skip();
            }}
          >
            Skip
          </Button>
        </div>
        <StepProgress step={index + 1} total={total} />
      </header>

      <div className="flex flex-1 flex-col gap-5 px-4 pb-6">
        <h1
          ref={heading}
          tabIndex={-1}
          className="m-0 text-[length:var(--text-2xl)] font-bold tracking-tight text-fg outline-none"
        >
          {title}
        </h1>
        {step === 'units' ? <UnitsStep draft={draft} update={update} /> : null}
        {step === 'focus' ? <FocusStep draft={draft} update={update} /> : null}
        {step === 'profile' ? (
          <StepChunkBoundary
            key="profile"
            step="profile"
            onFailedChange={onStepChunkFailed}
            onRecovered={focusHeading}
          >
            <ProfileStep draft={draft} update={update} today={today} />
          </StepChunkBoundary>
        ) : null}
        {step === 'goal' ? <GoalStep draft={draft} update={update} today={today} /> : null}
        {SlotComponent === undefined ? null : (
          <StepChunkBoundary
            key={step}
            step={step}
            onFailedChange={onStepChunkFailed}
            onRecovered={focusHeading}
          >
            <Suspense fallback={<LoadingSkeleton lines={4} label="Loading" />}>
              <SlotComponent
                value={draft.slots[step]}
                onChange={(value) => {
                  update({ slots: { ...draft.slots, [step]: value } });
                }}
                setValid={setSlotValid}
              />
            </Suspense>
          </StepChunkBoundary>
        )}
        {isSummary && plan.status === 'loading' ? (
          <LoadingSkeleton lines={4} label="Working out your targets" />
        ) : null}
        {isSummary && plan.status === 'error' ? (
          <ErrorState
            title="Targets didn't load"
            description="Your answers are kept. Try again."
            onRetry={() => {
              setPlanAttempt((value) => value + 1);
            }}
          />
        ) : null}
        {isSummary && plan.status === 'ready' ? (
          <>
            <SummaryStep plan={plan.plan} units={draft.units} numbersLight={draft.numbersLight} />
            {slotSummaryLines.map((line) => (
              <p
                key={line}
                data-testid="onboarding-slot-summary"
                className="m-0 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised px-3.5 py-2.5 text-[length:var(--text-sm)] font-medium text-fg"
              >
                {line}
              </p>
            ))}
          </>
        ) : null}
        {failed ? <Banner variant="danger">{SETUP_FAILED_NOTICE}</Banner> : null}
      </div>

      <footer className="sticky bottom-0 border-t border-line-subtle bg-surface px-4 pt-3 pb-[calc(var(--space-3)+var(--safe-bottom))] lg:rounded-b-[var(--radius-lg)]">
        {slotFooter ? (
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isDisabled={busy || !canContinue}
            >
              {slotFooter.primaryLabel}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              fullWidth
              isDisabled={busy}
              onPress={secondaryAction}
            >
              {slotFooter.secondaryLabel}
            </Button>
          </div>
        ) : (
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isPending={busy}
            isDisabled={!canContinue}
          >
            {isSummary ? 'Start using Castiron' : 'Next'}
          </Button>
        )}
      </footer>
    </form>
  );
}
