/**
 * Where a logged food came from. Wraps the shared `ui` pill and adds the two diary-only sources: quick add and
 * saved meals logged as one group. The full source is read out; the short text is what sighted users see.
 */
import type { FoodSource } from '@castiron/core/schema';

export type EntrySource = FoodSource | 'meal';

const META: Readonly<Record<EntrySource, { readonly short: string; readonly full: string }>> = {
  usda: { short: 'USDA', full: 'Source: USDA FoodData Central' },
  usdaBranded: { short: 'Branded', full: 'Source: USDA Branded Foods' },
  off: { short: 'OFF', full: 'Source: Open Food Facts' },
  custom: { short: 'Custom', full: 'Source: My custom food' },
  recipe: { short: 'Recipe', full: 'Source: My recipe' },
  meal: { short: 'Meal', full: 'Source: My saved meal' },
  quick: { short: 'Quick add', full: 'Source: Quick add' },
};

export interface ProvenancePillProps {
  readonly source: EntrySource;
  readonly className?: string;
}

/** The visible short label and a screen-reader-only full source, so no ARIA label sits on a plain span. */
export function ProvenancePill({ source, className = '' }: ProvenancePillProps) {
  const meta = META[source];
  return (
    <span
      data-ui="provenance-pill"
      className={`inline-flex shrink-0 items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted ${className}`.trim()}
    >
      <span aria-hidden="true">{meta.short}</span>
      <span className="sr-only">{meta.full}</span>
    </span>
  );
}

/** The full source text, for use in composed accessible names. */
export function provenanceText(source: EntrySource): string {
  return META[source].full;
}
