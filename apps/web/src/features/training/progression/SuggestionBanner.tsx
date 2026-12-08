/**
 * 1-line progression suggestion reason banner inside `ExerciseSlotCard` (PRD PG-4; B6b-1 deliverable 5).
 */
import { Lightbulb } from 'lucide-react';
import type { MassUnit, Measure, PlannedSet, Suggestion } from '@castiron/core/schema';
import { formatSuggestionReason } from './copy';

export interface SuggestionBannerProps {
  readonly suggestion: Suggestion | null;
  readonly lastTopLoad: Measure<MassUnit> | null;
  readonly plannedSets: readonly PlannedSet[];
  readonly massUnit: MassUnit;
  readonly locale?: string;
}

export function SuggestionBanner({
  suggestion,
  lastTopLoad,
  plannedSets,
  massUnit,
  locale,
}: SuggestionBannerProps) {
  if (!suggestion) return null;
  const text = formatSuggestionReason({
    suggestion,
    lastTopLoad,
    plannedSets,
    massUnit,
    ...(locale ? { locale } : {}),
  });

  return (
    <p
      data-ui="progression-reason"
      className="m-0 flex items-center gap-1.5 rounded-[var(--radius-md)] border border-line-subtle bg-accent-soft px-2.5 py-1.5 text-[length:var(--text-xs)] font-medium text-accent-text"
    >
      <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}
