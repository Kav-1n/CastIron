/**
 * A card whose title wraps instead of truncating (`ui/Card` ellipsises its heading, which cut "Adaptive expenditure is
 * warming up" at 390 px). Same surface as `ui/Card`; the section is named by its heading. A `ui/Card` option for a
 * wrapping title would replace this (see the B7c note's follow-ups).
 */
import { useId, type ReactNode } from 'react';

export interface TitledCardProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function TitledCard({ title, children }: TitledCardProps) {
  const titleId = useId();
  return (
    <section
      data-ui="card"
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]"
    >
      <h2
        id={titleId}
        className="m-0 min-w-0 text-[length:var(--text-lg)] leading-snug font-semibold break-words text-fg"
      >
        {title}
      </h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
