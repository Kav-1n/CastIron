/** `/check-in` (TG-2, TG-3, TG-7, WB-2, WB-4, WB-5): the weekly check-in page. */
import { useCallback, useEffect, useRef } from 'react';
import { NOTE_MAX } from '@castiron/core/schema';
import { useSettings, useTargets } from '@/db';
import { useWeightTrend } from '@/features/body';
import { Button } from '@/ui/Button';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { announcePolite } from '@/ui/Toast';
import { LowIntakeCard } from '../wellbeing/LowIntakeCard';
import { InputsCard, ProposedCard } from './ProposalCards';
import { StateCard } from './StateCards';
import { LastCheckInCard } from './LastCheckInCard';
import { MaintenanceBreakCard } from './MaintenanceBreakCard';
import { WhyThisNumber } from './WhyThisNumber';
import { DecisionFeedback } from './DecisionFeedback';
import { TextField } from '@/ui/TextField';
import {
  ALREADY_CHECKED_IN_COPY,
  CHECK_IN_TITLE,
  CHECK_IN_BUSY_COPY,
  CHECK_IN_LOADING_COPY,
  LIFE_STAGE_FORMULA_COPY,
  LOAD_ERROR_COPY,
  LOAD_ERROR_DESCRIPTION,
  LOAD_ERROR_TITLE,
  lifeStageNotice,
  NO_EARLIER_TARGETS_COPY,
} from './copy';
import { useCheckIns } from './due';
import { setCheckInHandlers } from './handlers';
import { isDueToday, isMaintenanceBreakDue, latestAdaptive, nextDueDay } from './schedule';
import { useTdee } from './tdee-cache';
import { useDecisionActions } from './useDecisionActions';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { useProposal } from './useProposal';
import { classify, type CheckInView, type OkProposal } from './view';

export function CheckInPage() {
  const today = useCurrentDay();
  const settings = useSettings();
  const targets = useTargets();
  const energyUnit = settings.units.energy;
  const massUnit = settings.units.mass;
  const numbersLight = settings.wellbeing.numbersLight;
  const { state, retry } = useProposal(today);
  const tdee = useTdee(today).value;
  const trend = useWeightTrend();
  const checkIns = useCheckIns();
  const actions = useDecisionActions(energyUnit);
  const containerRef = useRef<HTMLDivElement>(null);
  const focusHeading = useCallback(
    () => containerRef.current?.querySelector('h1')?.focus({ preventScroll: true }),
    [],
  );

  const view: CheckInView | null = numbersLight
    ? { kind: 'paused' }
    : state.status === 'ready'
      ? classify({
          input: state.input,
          proposal: state.proposal,
          fallback: state.fallback,
          numbersLight,
          tdee,
        })
      : null;

  const last = checkIns === undefined ? null : latestAdaptive(checkIns);
  const scheduleDue =
    checkIns === undefined ? true : isDueToday(checkIns, today, targets.checkInWeekday);
  // The decision controls are on screen only with the check-ins loaded and the "already checked in" card absent.
  const showingLast = last !== null && !scheduleDue;
  const decidable = checkIns !== undefined && !showingLast;

  // The proposal Accept would write, and the one Keep current reads (`null` while there is nothing to decide).
  const acceptProposal: OkProposal | null =
    !decidable || view === null
      ? null
      : view.kind === 'ok'
        ? view.proposal
        : view.kind === 'lifeStage'
          ? view.proposal
          : view.kind === 'invalid' && view.reason === 'customSplit'
            ? view.fallback
            : null;
  const keepProposal: OkProposal | null =
    view !== null && (view.kind === 'ok' || (view.kind === 'lifeStage' && view.proposal !== null))
      ? acceptProposal
      : null;
  const keepUnavailable = keepProposal !== null && keepProposal.inputs.previousTargets === null;
  // Why the palette commands do nothing when the decision controls are not on screen.
  const idleReason =
    view === null && state.status === 'error'
      ? LOAD_ERROR_COPY
      : showingLast
        ? ALREADY_CHECKED_IN_COPY
        : !decidable || view === null
          ? CHECK_IN_LOADING_COPY
          : null;

  // The palette commands run the same handlers as the buttons; with nothing to do they say so.
  const latest = useRef({ acceptProposal, keepProposal, keepUnavailable, idleReason, actions });
  useEffect(() => {
    latest.current = { acceptProposal, keepProposal, keepUnavailable, idleReason, actions };
  });
  useEffect(() => {
    setCheckInHandlers({
      accept: () => {
        const { acceptProposal: proposal, idleReason: why, actions: current } = latest.current;
        if (current.busy) announcePolite(CHECK_IN_BUSY_COPY);
        else if (proposal === null)
          announcePolite(why ?? 'There is no check-in to accept right now.');
        else current.run('accept', proposal);
      },
      keepCurrent: () => {
        const {
          keepProposal: proposal,
          keepUnavailable: none,
          idleReason: why,
          actions: current,
        } = latest.current;
        if (current.busy) announcePolite(CHECK_IN_BUSY_COPY);
        else if (proposal === null)
          announcePolite(why ?? 'There is no check-in to keep right now.');
        else if (none) announcePolite(NO_EARLIER_TARGETS_COPY);
        else current.run('keepCurrent', proposal);
      },
    });
    return () => {
      setCheckInHandlers(null);
    };
  }, []);

  let body;
  if (
    view === null ||
    (view.kind !== 'paused' && view.kind !== 'notAdaptive' && checkIns === undefined)
  ) {
    body =
      state.status === 'error' ? (
        <ErrorState title={LOAD_ERROR_TITLE} description={LOAD_ERROR_DESCRIPTION} onRetry={retry} />
      ) : (
        <LoadingSkeleton label="Loading your weekly check-in" lines={4} />
      );
  } else if (view.kind === 'paused' || view.kind === 'notAdaptive') {
    body = <StateCard view={view} energyUnit={energyUnit} lifeStageText="" lifeStageFormula="" />;
  } else if (last !== null && !scheduleDue) {
    body = (
      <LastCheckInCard
        last={last}
        nextDay={nextDueDay(last.effectiveFrom, targets.checkInWeekday)}
        energyUnit={energyUnit}
        onUndone={focusHeading}
      />
    );
  } else if (state.status === 'ready') {
    const input = state.input;
    const lifeStageText = lifeStageNotice(input.lifeStage, energyUnit, true);
    const decisionControls = (proposal: OkProposal, withKeep: boolean) => (
      <div className="flex flex-col gap-3">
        <TextField
          label="Note (optional)"
          value={actions.note}
          onChange={actions.setNote}
          maxLength={NOTE_MAX}
        />
        <DecisionFeedback actions={actions} />
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            variant="primary"
            isDisabled={actions.busy}
            onPress={() => {
              actions.run('accept', proposal);
            }}
          >
            Accept
          </Button>
          {withKeep ? (
            <Button
              variant="secondary"
              isDisabled={actions.busy || keepUnavailable}
              onPress={() => {
                actions.run('keepCurrent', proposal);
              }}
            >
              Keep current
            </Button>
          ) : null}
        </div>
        {withKeep && keepUnavailable ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {NO_EARLIER_TARGETS_COPY}
          </p>
        ) : null}
      </div>
    );
    if (view.kind === 'ok' || (view.kind === 'lifeStage' && view.proposal !== null)) {
      const proposal = view.kind === 'ok' ? view.proposal : (view.proposal as OkProposal);
      body = (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
          <InputsCard
            proposal={proposal}
            tdee={tdee}
            weeklyRateKg={trend?.weeklyRateKg}
            energyUnit={energyUnit}
            massUnit={massUnit}
          >
            <WhyThisNumber
              proposal={proposal}
              energyUnit={energyUnit}
              massUnit={massUnit}
              numbersLight={numbersLight}
            />
          </InputsCard>
          <ProposedCard
            proposal={proposal}
            energyUnit={energyUnit}
            today={today}
            top={
              view.kind === 'lifeStage' ? (
                <div className="flex flex-col gap-1 text-[length:var(--text-sm)] text-fg">
                  <p className="m-0">{lifeStageText}</p>
                  <p className="m-0 text-fg-muted">{LIFE_STAGE_FORMULA_COPY}</p>
                </div>
              ) : null
            }
          >
            {decisionControls(proposal, true)}
          </ProposedCard>
        </div>
      );
    } else if (view.kind === 'invalid' && view.reason === 'customSplit') {
      const fallback = view.fallback;
      body = (
        <StateCard
          view={view}
          energyUnit={energyUnit}
          lifeStageText=""
          lifeStageFormula=""
          splitFeedback={<DecisionFeedback actions={actions} />}
          splitActions={
            fallback === null ? null : (
              <Button
                variant="primary"
                isDisabled={actions.busy}
                onPress={() => {
                  actions.run('accept', fallback);
                }}
              >
                Accept balanced split
              </Button>
            )
          }
        />
      );
    } else {
      body = (
        <StateCard
          view={view}
          energyUnit={energyUnit}
          lifeStageText={lifeStageText}
          lifeStageFormula={LIFE_STAGE_FORMULA_COPY}
        />
      );
    }
  }

  const showBreak =
    state.status === 'ready' &&
    checkIns !== undefined &&
    view !== null &&
    view.kind !== 'paused' &&
    view.kind !== 'notAdaptive' &&
    state.input.goal === 'lose' &&
    state.input.lifeStage === 'none' &&
    isMaintenanceBreakDue(checkIns, today);

  return (
    <div ref={containerRef} className="mx-auto flex w-full max-w-[920px] flex-col gap-4 p-4 lg:p-6">
      <PageHeader
        title={CHECK_IN_TITLE}
        backLink={{ to: '/today', label: 'Today', ariaLabel: 'Back to Today', hideOnDesktop: true }}
        headingProps={{ tabIndex: -1 }}
      />
      <LowIntakeCard />
      {showBreak ? <MaintenanceBreakCard input={state.input} onSwitched={focusHeading} /> : null}
      {body}
    </div>
  );
}
