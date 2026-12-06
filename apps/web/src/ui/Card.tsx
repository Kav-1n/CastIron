import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export type CardVariant = 'default' | 'interactive' | 'compact' | 'highlight';

const CARD_VARIANTS: Readonly<Record<CardVariant, string>> = {
  default: 'p-4',
  interactive: 'p-4 transition-colors duration-[var(--duration-fast)] hover:border-line-strong',
  compact: 'p-3',
  highlight: 'p-4 border-l-4 border-l-info',
};

export interface CardProps {
  readonly title?: string;
  readonly headingLevel?: 2 | 3;
  readonly headerAction?: ReactNode;
  readonly footer?: ReactNode;
  readonly variant?: CardVariant;
  readonly className?: string;
  readonly children: ReactNode;
}

export function Card({
  title,
  headingLevel = 2,
  headerAction,
  footer,
  variant = 'default',
  className = '',
  children,
}: CardProps) {
  const titleId = useId();
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <section
      data-ui="card"
      aria-labelledby={title ? titleId : undefined}
      className={`flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised shadow-[var(--shadow-sm)] ${CARD_VARIANTS[variant]} ${className}`.trim()}
    >
      {title || headerAction ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          {title ? (
            <HeadingTag
              id={titleId}
              className="m-0 min-w-0 truncate text-[length:var(--text-lg)] font-semibold leading-snug text-fg"
            >
              {title}
            </HeadingTag>
          ) : (
            <span />
          )}
          {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
        </div>
      ) : null}
      <div className="min-w-0">{children}</div>
      {footer ? <div className="border-t border-line-subtle pt-3">{footer}</div> : null}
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
          className="m-0 px-1 text-[length:var(--text-xs)] font-semibold tracking-wider text-fg-muted uppercase"
        >
          {title}
        </h2>
      ) : null}
      <div
        data-ui="card"
        className="divide-y divide-line-subtle overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised shadow-[var(--shadow-sm)]"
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
      className={`flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 ${className}`.trim()}
    >
      <div className="flex min-w-0 items-center gap-3">
        {leadingIcon ? (
          <span className="inline-flex shrink-0 text-fg-muted" aria-hidden="true">
            {leadingIcon}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-col">
          <span className="text-[length:var(--text-base)] font-medium text-fg">{title}</span>
          {subtitle ? (
            <span className="text-[length:var(--text-sm)] text-fg-muted">{subtitle}</span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {trailing ? (
          <span className="text-[length:var(--text-sm)] text-fg-muted">{trailing}</span>
        ) : null}
        {showChevron ? (
          <ChevronRight className="h-4 w-4 shrink-0 text-fg-tertiary" aria-hidden="true" />
        ) : null}
      </div>
    </div>
  );
}
