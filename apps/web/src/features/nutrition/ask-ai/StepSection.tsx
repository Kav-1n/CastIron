/**
 * One numbered step of Ask your AI: a `section` named by its heading (`h2`, or `h3` in the desktop pane), which starts with the visually hidden
 * `Step {i} of {total}: ` (food.md Route 8 Accessibility). The visible number badge is `aria-hidden`.
 */
import { useId, type ReactNode } from 'react';
import { stepPrefix } from './copy';
import { SectionHeading } from './SectionHeading';

export interface StepSectionProps {
  readonly index: number;
  readonly total: number;
  readonly title: string;
  readonly children: ReactNode;
}

export function StepSection({ index, total, title, children }: StepSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3" data-ask-ai-step={index}>
      <SectionHeading
        id={headingId}
        className="m-0 flex items-center gap-2 text-[length:var(--text-lg)] font-semibold text-fg"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-full)] bg-accent-soft text-[length:var(--text-sm)] font-semibold text-accent-text"
        >
          {index}
        </span>
        <span>
          <span className="sr-only">{stepPrefix(index, total)}</span>
          {/* A real space: an absolutely positioned span's own trailing space is dropped from the name. */}{' '}
          {title}
        </span>
      </SectionHeading>
      {children}
    </section>
  );
}
