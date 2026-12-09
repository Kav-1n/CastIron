import { useId, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export type CardVariant = 'default' | 'interactive' | 'compact' | 'highlight';
export type CardHeaderVariant = 'default' | 'banded';

const CARD_PADDING: Readonly<Record<CardVariant, string>> = {
  default: 'p-[8px] min-[360px]:p-[12px] lg:p-[20px]',
  interactive: 'p-[8px] min-[360px]:p-[12px] lg:p-[20px]',
  compact: 'p-[8px] min-[360px]:p-[12px]',
  highlight: 'p-[8px] min-[360px]:p-[12px] lg:p-[20px]',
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
      className={`flex flex-col rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised shadow-[var(--shadow-sm)] ${CARD_SURFACE_ACCENT[variant]} ${banded ? 'overflow-hidden' : `gap-3 ${CARD_PADDING[variant]}`} ${className}`.trim()}
    >
      {hasHeader ? (
        <div
          className={
            banded
              ? [
                  'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2',
                  'border-b border-line-subtle bg-surface-sunken',
                  'px-[8px] py-[10px] min-[360px]:px-[12px] lg:px-[20px] lg:py-[12px]',
                ].join(' ')
              : 'flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2'
          }
        >
          {title ? (
            <HeadingTag
              id={titleId}
              className="m-0 min-w-0 text-[length:var(--text-lg)] font-bold leading-snug tracking-[var(--tracking-tight)] text-fg hyphens-auto break-words"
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
  const hasTrailing = trailing !== undefined && trailing !== null && trailing !== false;
  const rowWrapClass = hasTrailing ? 'flex-wrap' : 'flex-wrap min-[360px]:flex-nowrap';
  const leftBlockClass = hasTrailing
    ? 'flex min-w-0 flex-[1_1_8.5rem] items-center gap-[12px]'
    : 'flex min-w-0 flex-[1_1_220px] min-[360px]:flex-1 items-center gap-[12px]';
  const rowClass = [
    'flex min-h-[52px] w-full items-center justify-between',
    'gap-x-[12px] gap-y-[6px] px-[14px] py-[10px] lg:px-[16px]',
    rowWrapClass,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rowClass}>
      <div className={leftBlockClass}>
        {leadingIcon ? (
          <span
            className="inline-flex shrink-0 text-fg-muted [&>svg]:h-[20px] [&>svg]:w-[20px]"
            aria-hidden="true"
          >
            {leadingIcon}
          </span>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[length:var(--text-base)] font-medium text-fg hyphens-auto break-words">
            {title}
          </span>
          {subtitle ? (
            <span className="text-[length:var(--text-sm)] text-fg-muted break-words">
              {subtitle}
            </span>
          ) : null}
        </div>
      </div>
      {trailing || showChevron ? (
        <div className="ml-auto flex shrink-0 items-center gap-[8px]">
          {trailing ? (
            <span className="text-[length:var(--text-sm)] tabular-nums text-fg-muted">
              {trailing}
            </span>
          ) : null}
          {showChevron ? (
            <ChevronRight
              className="h-[16px] w-[16px] shrink-0 text-fg-tertiary"
              aria-hidden="true"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
