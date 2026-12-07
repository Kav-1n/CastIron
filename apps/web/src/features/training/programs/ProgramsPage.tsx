/**
 * Programs & Starter Templates hub (`/train/programs`, PRD PG-2, PG-3, PG-8;
 * `screens/train.md` Route 5; B6b-1 deliverables 1, 3 & 6).
 */
import { useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Calendar, ChevronLeft, Plus } from 'lucide-react';
import type { TableRecord } from '@castiron/core/schema';
import { todayDay } from '@/lib/dates';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { pushToast } from '@/ui/Toast';
import { GymSwitcher } from '../components/GymSwitcher';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { PROGRAM_COPY } from '../progression/copy';
import { useActiveProgram, usePrograms, useRoutines } from '../routines/data';
import { endProgram, saveProgramWithSingleActive, programToPutInput } from './actions';
import { evaluateTemplateForGym } from './adapt';
import { ProgramEquipmentNotice } from './ProgramEquipmentNotice';
import { resolveUpNext } from './schedule';
import { ORDERED_PROGRAM_TEMPLATES } from './templates';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function formatScheduleSummary(program: TableRecord<'programs'>): string {
  if (program.schedule.type === 'rotation') {
    return `Rotation · ${String(program.routineIds.length)} ${program.routineIds.length === 1 ? 'routine' : 'routines'}`;
  }
  const labels = [...program.schedule.days]
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_SHORT[d] ?? String(d));
  return labels.join('/');
}

export function ProgramsPage() {
  const navigate = useNavigate();
  const programs = usePrograms();
  const activeProgram = useActiveProgram();
  const routines = useRoutines();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const today = todayDay();

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);

  const upNext = useMemo(() => resolveUpNext(activeProgram, today), [activeProgram, today]);

  const templateEvaluations = useMemo(
    () =>
      ORDERED_PROGRAM_TEMPLATES.map((spec) => evaluateTemplateForGym(spec.id, activeGym, lookup)),
    [activeGym, lookup],
  );

  const pastPrograms = useMemo(() => (programs ?? []).filter((p) => !p.active), [programs]);

  const handleEndProgram = async (program: TableRecord<'programs'>) => {
    const { undo } = await endProgram(program, today);
    pushToast({
      variant: 'undo',
      message: PROGRAM_COPY.endedToast(program.name),
      action: {
        label: 'Undo',
        onAction: async () => {
          await undo();
        },
      },
    });
  };

  const handleActivateProgram = async (program: TableRecord<'programs'>) => {
    await saveProgramWithSingleActive(
      {
        ...programToPutInput(program),
        active: true,
        endedDay: null,
      },
      today,
    );
    pushToast({ variant: 'success', message: PROGRAM_COPY.activatedToast(program.name) });
  };

  const loading = programs === undefined || routines === undefined;

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex items-center gap-2">
          <Link
            to="/train"
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            <span>Train</span>
          </Link>
          <h1 className="m-0 text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Programs
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GymSwitcher />
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={() => {
              void navigate({ to: '/train/programs/$id', params: { id: 'new' } });
            }}
          >
            Custom program
          </Button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 p-4 lg:p-6">
        {loading ? (
          <div className="flex flex-col gap-3">
            <LoadingSkeleton className="h-32 w-full" label="Loading active program" />
            <LoadingSkeleton className="h-32 w-full" label="Loading starter templates" />
          </div>
        ) : (
          <>
            {/* Active program card */}
            {activeProgram ? (
              <section aria-label="Active program" className="flex flex-col gap-3">
                <Card
                  variant="highlight"
                  title={activeProgram.name}
                  headingLevel={2}
                  headerAction={
                    <span className="inline-flex items-center rounded-[var(--radius-full)] bg-accent-soft px-2.5 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent-text">
                      Active
                    </span>
                  }
                >
                  <div className="flex flex-col gap-3">
                    <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                      {formatScheduleSummary(activeProgram)}
                      {upNext ? ` · Week ${String(upNext.weekNumber)}` : ''}
                      {activeProgram.deloadEveryWeeks !== null
                        ? ` · Deload: ${PROGRAM_COPY.deloadEveryNWeeks(activeProgram.deloadEveryWeeks).toLowerCase()}`
                        : ''}
                    </p>
                    {upNext ? (
                      <p className="m-0 text-[length:var(--text-sm)] text-fg">
                        <span className="text-fg-muted">{upNext.badgeLabel}: </span>
                        <strong>{routinesById.get(upNext.routineId)?.name ?? 'Routine'}</strong>
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to="/train/programs/$id"
                        params={{ id: activeProgram.id }}
                        className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-4 text-[length:var(--text-sm)] font-semibold text-fg no-underline hover:bg-surface-interactive-hover"
                      >
                        Edit
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => {
                          void handleEndProgram(activeProgram);
                        }}
                      >
                        End program
                      </Button>
                    </div>
                  </div>
                </Card>

                <ProgramEquipmentNotice
                  program={activeProgram}
                  routinesById={routinesById}
                  showEvenIfHidden
                />
              </section>
            ) : (
              <EmptyState
                title={PROGRAM_COPY.emptyTitle}
                description={PROGRAM_COPY.emptyDescription}
                action={
                  <Button
                    variant="secondary"
                    leadingIcon={<Calendar className="h-4 w-4" />}
                    onPress={() => {
                      void navigate({ to: '/train/programs/$id', params: { id: 'new' } });
                    }}
                  >
                    Build custom program
                  </Button>
                }
              />
            )}

            {/* Starter templates */}
            <section aria-labelledby="starter-templates-heading" className="flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h2
                  id="starter-templates-heading"
                  className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                >
                  Starter templates
                </h2>
                <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                  Evidence-based splits fitted to {activeGym.name}. Preview swaps and weekly muscle
                  volume before starting.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {templateEvaluations.map((ev) => (
                  <Card
                    key={ev.templateId}
                    title={ev.spec.name}
                    headingLevel={3}
                    headerAction={
                      <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
                        {ev.spec.daysPerWeek} days/wk
                      </span>
                    }
                  >
                    <div className="flex flex-col gap-3">
                      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                        {ev.spec.summary}
                      </p>
                      <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                        {ev.spec.progressionSummary}
                      </p>
                      <p
                        className={`m-0 text-[length:var(--text-xs)] font-medium ${
                          ev.offered ? 'text-accent-text' : 'text-warning-text'
                        }`}
                      >
                        {ev.fitLine}
                      </p>
                      <div>
                        <Button
                          variant={ev.offered ? 'primary' : 'secondary'}
                          size="sm"
                          isDisabled={!ev.offered}
                          onPress={() => {
                            void navigate({
                              to: '/train/programs/$id',
                              params: { id: 'new' },
                              search: { template: ev.templateId },
                            });
                          }}
                        >
                          Preview &amp; start
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>

            {/* Saved / past programs */}
            {pastPrograms.length > 0 ? (
              <section aria-labelledby="saved-programs-heading" className="flex flex-col gap-3">
                <h2
                  id="saved-programs-heading"
                  className="m-0 text-[length:var(--text-lg)] font-semibold text-fg"
                >
                  Other programs
                </h2>
                <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                  {pastPrograms.map((prog) => (
                    <li
                      key={prog.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-3.5"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="break-words text-[length:var(--text-base)] font-semibold text-fg">
                          {prog.name}
                        </span>
                        <span className="text-[length:var(--text-xs)] text-fg-muted">
                          {formatScheduleSummary(prog)}
                          {prog.endedDay ? ` · Ended ${prog.endedDay}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onPress={() => {
                            void handleActivateProgram(prog);
                          }}
                        >
                          Activate
                        </Button>
                        <Link
                          to="/train/programs/$id"
                          params={{ id: prog.id }}
                          className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-3 text-[length:var(--text-sm)] font-medium text-fg no-underline hover:bg-surface-interactive-hover"
                        >
                          Edit
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
