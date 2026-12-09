import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

export interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly className?: string;
  /** 1 when the empty state is the whole page (its title is then the page's only h1); 2 inside a page (default). */
  readonly headingLevel?: 1 | 2;
}

export function EmptyState({
  title,
  description,
  action,
  className = '',
  headingLevel = 2,
}: EmptyStateProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <div
      className={`flex flex-col items-start gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-5 shadow-[var(--shadow-sm)] ${className}`.trim()}
    >
      <div className="flex flex-col gap-1">
        <Heading className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg">
          {title}
        </Heading>
        {description ? (
          <p className="m-0 max-w-[var(--measure-prose)] text-[length:var(--text-sm)] leading-relaxed text-fg-muted">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export type LoadingSkeletonRadius = 'md' | 'lg';

export interface LoadingSkeletonProps {
  readonly className?: string;
  readonly lines?: number;
  readonly label?: string;
  readonly radius?: LoadingSkeletonRadius;
}

export function LoadingSkeleton({
  className = 'h-24 w-full',
  lines,
  label = 'Loading',
  radius = 'md',
}: LoadingSkeletonProps) {
  if (lines && lines > 0) {
    return (
      <div role="status" aria-label={label} className={`flex flex-col gap-2 ${className}`.trim()}>
        {Array.from({ length: lines }, (_, index) => (
          <div
            key={index}
            aria-hidden="true"
            className="h-4 motion-safe:animate-pulse rounded-[var(--radius-sm)] bg-surface-sunken last:w-3/4"
          />
        ))}
      </div>
    );
  }
  const radiusClass = radius === 'lg' ? 'rounded-[var(--radius-lg)]' : 'rounded-[var(--radius-md)]';
  return (
    <div
      role="status"
      aria-label={label}
      className={`motion-safe:animate-pulse ${radiusClass} bg-surface-sunken ${className}`.trim()}
    />
  );
}

export interface ErrorStateProps {
  readonly title: string;
  readonly description?: string;
  readonly onRetry?: () => void;
  readonly secondaryAction?: ReactNode;
  readonly className?: string;
}

export function ErrorState({
  title,
  description,
  onRetry,
  secondaryAction,
  className = '',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      data-ui="card"
      className={`flex flex-col items-start gap-3 rounded-[var(--radius-md)] border border-line-subtle border-l-[3px] border-l-danger bg-surface-raised p-4 shadow-[var(--shadow-sm)] lg:p-5 ${className}`.trim()}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-text" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[length:var(--text-lg)] font-bold tracking-[var(--tracking-tight)] text-fg">
            {title}
          </h2>
          {description ? (
            <p className="m-0 max-w-[var(--measure-prose)] text-[length:var(--text-sm)] text-fg-muted">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {onRetry || secondaryAction ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onRetry ? (
            <Button variant="secondary" size="sm" onPress={onRetry}>
              Try again
            </Button>
          ) : null}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

export type ProvenanceSource = 'usda' | 'usdaBranded' | 'off' | 'custom' | 'recipe' | 'meal';

const PROVENANCE_META: Readonly<
  Record<ProvenanceSource, { readonly short: string; readonly full: string }>
> = {
  usda: { short: 'USDA', full: 'Source: USDA FoodData Central' },
  usdaBranded: { short: 'Branded', full: 'Source: USDA Branded Foods' },
  off: { short: 'OFF', full: 'Source: Open Food Facts' },
  custom: { short: 'Custom', full: 'Source: My custom food' },
  recipe: { short: 'Recipe', full: 'Source: My recipe' },
  meal: { short: 'Meal', full: 'Source: My saved meal' },
};

export interface ProvenancePillProps {
  readonly source: ProvenanceSource;
  readonly className?: string;
}

export function ProvenancePill({ source, className = '' }: ProvenancePillProps) {
  const meta = PROVENANCE_META[source];
  return (
    <span
      aria-label={meta.full}
      className={`inline-flex items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted ${className}`.trim()}
    >
      {meta.short}
    </span>
  );
}
