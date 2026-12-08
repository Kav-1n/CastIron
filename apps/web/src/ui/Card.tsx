import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export type CardVariant = 'default' | 'interactive' | 'compact' | 'highlight';
export type CardHeaderVariant = 'default' | 'banded';

const CARD_PADDING: Readonly<Record<CardVariant, string>> = {
  default: 'p-3 lg:p-5',
  interactive: 'p-3 lg:p-5',
  compact: 'p-3',
  highlight: 'p-3 lg:p-5',
};

const CARD_SURFACE_ACCENT: Readonly<Record<CardVariant, string>> = {
  default: '',
  interactive:
    'motion-safe:transition-colors duration-[var(--duration-fast)] hover:border-line-strong',
  compact: '',
  highlight: 'border-l-[3px] border-l-accent',
};

export interface CardProps {
  readonly title?: string;
  readonly headingLevel?: 2 | 3;
  readonly headerAction?: ReactNode;
  readonly headerVariant?: CardHeaderVariant;
  readonly footer?: ReactNode;
  readonly variant?: CardVariant;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Card({
  title,
  headingLevel = 2,
  headerAction,
  headerVariant = 'default',
  footer,
  variant = 'default',
  className = '',
  children,
}: CardProps) {
  const titleId = useId();
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';
  const banded = headerVariant === 'banded';
  const hasHeader = Boolean(title || headerAction);

  return (
    <section
      data-ui="card"
      data-highlight={variant === 'highlight' ? 'true' : undefined}
      aria-labelledby={title ? titleId : undefined}
      className={`relative flex flex-col overflow-x-clip rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised shadow-[var(--shadow-sm)] ${CARD_SURFACE_ACCENT[variant]} ${banded ? 'overflow-hidden' : `gap-3 ${CARD_PADDING[variant]}`} ${className}`.trim()}
    >
      {hasHeader ? (
        <div
          className={
            banded
              ? 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line-subtle bg-surface-sunken px-3 py-2.5 lg:px-5 lg:py-3'
              : 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2'
          }
        >
          {title ? (
            <HeadingTag
              id={titleId}
              className="m-0 min-w-0 text-[length:var(--text-lg)] font-bold leading-snug tracking-[var(--tracking-tight)] text-fg [overflow-wrap:anywhere]"
            >
              {title}
            </HeadingTag>
          ) : (
            <span />
          )}
          {headerAction ? (
            <div className="flex max-w-full flex-wrap items-center gap-2">{headerAction}</div>
          ) : null}
        </div>
      ) : null}
      <div className={banded ? `min-w-0 ${CARD_PADDING[variant]}` : 'min-w-0'}>{children}</div>
      {footer ? (
        <div
          className={
            banded
              ? 'border-t border-line-subtle px-3 py-3 lg:px-5'
              : 'border-t border-line-subtle pt-3'
          }
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export interface ListGroupProps {
  readonly title?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export function ListGroup({ title, className = '', children }: ListGroupProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={`flex flex-col gap-2 ${className}`.trim()}
    >
      {title ? (
        <h2
          id={headingId}
          className="m-0 px-1 text-[length:var(--text-2xs)] font-bold tracking-[var(--tracking-caps)] text-fg-tertiary uppercase"
        >
          {title}
        </h2>
      ) : null}
      <div
        data-ui="card"
        className="divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised shadow-[var(--shadow-sm)]"
      >
        {children}
      </div>
    </section>
  );
}

export interface ListRowProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly leadingIcon?: ReactNode;
  readonly trailing?: ReactNode;
  readonly showChevron?: boolean;
  readonly className?: string;
}

/** Visual inner layout for list rows (used inside Links, Buttons, or static rows). */
export function ListRowContent({
  title,
  subtitle,
  leadingIcon,
  trailing,
  showChevron = false,
  className = '',
}: ListRowProps) {
  return (
    <div
      className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 lg:px-4 ${className}`.trim()}
    >
      <div className="flex min-w-0 items-center gap-3">
        {leadingIcon ? (
          <span className="inline-flex shrink-0 text-fg-muted" aria-hidden="true">
            {leadingIcon}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-col">
          <span className="text-[length:var(--text-base)] font-medium text-fg [overflow-wrap:anywhere]">
            {title}
          </span>
          {subtitle ? (
            <span className="text-[length:var(--text-sm)] text-fg-muted">{subtitle}</span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {trailing ? (
          <span className="text-[length:var(--text-sm)] tabular-nums text-fg-muted">
            {trailing}
          </span>
        ) : null}
        {showChevron ? (
          <ChevronRight className="h-4 w-4 shrink-0 text-fg-tertiary" aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}
