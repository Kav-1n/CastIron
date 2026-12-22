/**
 * The review under the steps (`content.md` §5.7): the extracted lines go through B5a's Multi-Add review (matching on
 * the local search worker, editable rows), each row carries the `AI estimate` chip, and `Add all (n)` saves the ready
 * rows with `flags.estimated: true` and one shared `AI estimate` group. Energy and nutrients come from the matched
 * foods in the local database, never from the answer.
 */
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import type { Day } from '@/lib/dates';
import { useCatalogStatus } from '@/db';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
import { announcePolite } from '@/ui/Toast';
import {
  MultiAddReview,
  resolveLines,
  type ResolveOptions,
  type ReviewLine,
} from '../add/MultiAddPanel';
import { logEntries, shiftToDay } from '../data';
import { catalogNoticeStatus } from '../search/catalogBanner';
import { useCatalogSearchGateFor } from '../search/useCatalogSearchGate';
import {
  ESTIMATE_CHIP,
  ESTIMATE_NOTE,
  GROUP_LABEL,
  LEFT_OUT_NOTE,
  MATCHING_FOODS,
  MATCH_FAILED,
  SKIPPED_HIDE,
  SKIPPED_LIST_LABEL,
  SKIPPED_SHOW,
  SKIP_REASON_NO_AMOUNT,
  SKIP_REASON_UNREADABLE,
  addAllLabel,
  reviewHeading,
  reviewReadyAnnouncement,
  skippedSummary,
} from './copy';
import { SectionHeading } from './SectionHeading';
import type { FoundAnswer } from './PasteStep';

/** How long matching waits for the first catalog status read before it starts without it. */
export const CATALOG_STATUS_WAIT_MS = 2000;

export interface AskAiReviewProps {
  readonly answer: FoundAnswer;
  readonly day: Day;
  readonly today: Day;
  readonly sectionId: string | null;
  /** The place the Undo toast names (`Lunch`, or `Lunch, Mon 7 Dec` on another day). */
  readonly where: string;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string | undefined;
  /** A save went through: the page returns to the diary. */
  readonly onSaved: () => void;
}

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Now on today's page; the current time of day on the day being viewed otherwise. */
function loggedAtFor(day: Day, today: Day): number {
  return day === today ? Date.now() : shiftToDay(Date.now(), day);
}

function isReady(line: ReviewLine): boolean {
  return line.snapshot !== null && line.error === null && line.text === line.resolvedText;
}

export function AskAiReview({
  answer,
  day,
  today,
  sectionId,
  where,
  energyUnit,
  numbersLight,
  locale,
  onSaved,
}: AskAiReviewProps) {
  const [lines, setLines] = useState<ReviewLine[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const saveGuard = useRef(false);
  const skippedId = useId();
  const catalog = useCatalogStatus();
  const { prepare } = useCatalogSearchGateFor(catalog);
  const catalogStatus = catalogNoticeStatus(catalog);
  // The first status read normally answers within milliseconds. If it has not answered by now (a hung database read),
  // matching starts anyway as if the database were loading: rows that find nothing are matched again once it is
  // ready, and an unknown status shows no notice.
  const [statusWaitOver, setStatusWaitOver] = useState(false);
  const catalogKnown = catalogStatus !== 'unknown' || statusWaitOver;
  useEffect(() => {
    if (catalogKnown) return undefined;
    const timer = window.setTimeout(() => {
      setStatusWaitOver(true);
    }, CATALOG_STATUS_WAIT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [catalogKnown]);
  // Read when matching starts: rows that find nothing while the database loads are matched again by the review once
  // it is ready (CATALOG-NOTICE), so this match never runs twice.
  const matchOptions = useEffectEvent((): ResolveOptions => ({
    whileLoading: catalogStatus === 'loading' || catalogStatus === 'unknown',
    prepare,
  }));

  // Matching starts when the review opens; a newer `Find foods` mounts a fresh review, so this one's result is dropped.
  // It waits for the one read that tells whether the database is still loading, so a row that finds nothing is known
  // to need matching again.
  useEffect(() => {
    if (!catalogKnown) return undefined;
    let current = true;
    resolveLines(
      answer.items.map((item) => item.parsed),
      matchOptions(),
    ).then(
      (resolved) => {
        if (!current) return;
        setLines(resolved);
        const ready = resolved.filter(isReady).length;
        announcePolite(reviewReadyAnnouncement(ready, resolved.length));
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [answer, catalogKnown]);

  // The heading takes focus, and the review scrolls into view, when it opens.
  useEffect(() => {
    const target = heading.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [answer]);

  const ready = (lines ?? []).filter(isReady);
  const skipped = answer.skipped.filter(
    (line) => line.reason === 'noAmount' || line.reason === 'unreadable',
  );
  const count = lines === null ? answer.items.length : lines.length;

  const save = (): void => {
    if (saveGuard.current || ready.length === 0) return;
    saveGuard.current = true;
    setSaving(true);
    const group = { id: crypto.randomUUID(), label: GROUP_LABEL };
    const loggedAt = loggedAtFor(day, today);
    const items = ready.map((line) => ({
      snapshot: line.snapshot as NutritionSnapshot,
      placement: { day, sectionId, loggedAt, group, flags: { estimated: true } },
    }));
    void logEntries(items, where)
      .then((ids) => {
        if (ids !== null) onSaved();
      })
      .finally(() => {
        saveGuard.current = false;
        setSaving(false);
      });
  };

  return (
    <section
      aria-labelledby={`${skippedId}-heading`}
      className="flex flex-col gap-3"
      data-ask-ai-review
    >
      <SectionHeading
        id={`${skippedId}-heading`}
        ref={heading}
        tabIndex={-1}
        className="m-0 text-[length:var(--text-lg)] font-semibold text-fg outline-none"
      >
        {reviewHeading(count)}
      </SectionHeading>
      <div
        role="note"
        className="flex items-start gap-3 rounded-[var(--radius-md)] border border-line-subtle border-l-4 border-l-info bg-info-soft px-4 py-3 text-info-text"
      >
        <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <p className="m-0 min-w-0 flex-1 text-[length:var(--text-sm)] leading-relaxed">
          {ESTIMATE_NOTE}
        </p>
      </div>
      {failed ? (
        <p className="m-0 text-[length:var(--text-sm)] text-danger-text" data-ask-ai-match-failed>
          {MATCH_FAILED}
        </p>
      ) : lines === null ? (
        <LoadingSkeleton lines={Math.min(answer.items.length, 4)} label={MATCHING_FOODS} />
      ) : (
        <>
          <MultiAddReview
            lines={lines}
            energyUnit={energyUnit}
            numbersLight={numbersLight}
            onChange={setLines}
            estimateChip={ESTIMATE_CHIP}
            {...(locale ? { locale } : {})}
          />
          {lines.length > ready.length ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{LEFT_OUT_NOTE}</p>
          ) : null}
        </>
      )}
      {skipped.length > 0 ? (
        <div className="flex flex-col items-start gap-1">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {skippedSummary(skipped.length)}
          </p>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showSkipped}
            aria-controls={skippedId}
            trailingIcon={
              <ChevronDown
                aria-hidden="true"
                className={`size-4 transition-transform motion-reduce:transition-none ${showSkipped ? 'rotate-180' : ''}`}
              />
            }
            onPress={() => {
              setShowSkipped((value) => !value);
            }}
          >
            {showSkipped ? SKIPPED_HIDE : SKIPPED_SHOW}
          </Button>
          <ul
            id={skippedId}
            aria-label={SKIPPED_LIST_LABEL}
            hidden={!showSkipped}
            className="m-0 flex w-full min-w-0 list-none flex-col gap-2 p-0"
          >
            {skipped.map((line, index) => (
              <li
                key={`${String(index)}-${line.replyLine}`}
                className="min-w-0 text-[length:var(--text-sm)] text-fg [overflow-wrap:anywhere]"
              >
                <span>{line.text}</span>
                <span className="text-fg-muted">
                  {' · '}
                  {line.reason === 'noAmount' ? SKIP_REASON_NO_AMOUNT : SKIP_REASON_UNREADABLE}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] z-[var(--z-sticky)] -mx-4 border-t border-line-subtle bg-surface px-4 py-3 lg:bottom-0 lg:-mx-6 lg:px-6">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          isDisabled={ready.length === 0 || saving}
          onPress={save}
        >
          {addAllLabel(ready.length)}
        </Button>
      </div>
    </section>
  );
}
