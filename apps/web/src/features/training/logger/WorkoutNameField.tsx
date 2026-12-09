/**
 * Workout name in the logger header (UI-refresh B4; HV-1-review nit 8, `screens/train.md`).
 *
 * A one-line `<textarea>` that grows to two lines, then scrolls inside itself, so a long name is
 * never cut off at 390 px, on active and completed workouts alike. Enter commits (blur) instead of
 * adding a line break, and pasted line breaks become spaces: a workout name stays one line of text.
 * Past two lines, the resting field ends in an ellipsis and carries the full name as its `title` (Q3-3-21).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import './workoutNameField.css';

export interface WorkoutNameFieldProps {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly onCommit: () => void;
}

const MAX_LINES = 2;

/**
 * Sizes the textarea to its content, up to two lines (CSSOM writes are CSP-safe).
 *
 * Past two lines the field is "clamped": `data-clamped` swaps its vertical padding for the same
 * margin (see the class list), so the scroll viewport is exactly two lines tall and the top of a
 * third line never peeks through the bottom padding. The outer size does not change.
 */
function fitToContent(el: HTMLTextAreaElement): void {
  // Measure unclamped: with the padding in place, `scrollHeight` is content + padding.
  delete el.dataset.clamped;
  el.style.height = 'auto';
  const cs = window.getComputedStyle(el);
  const lineHeight = Number.parseFloat(cs.lineHeight);
  const borders = Number.parseFloat(cs.borderTopWidth) + Number.parseFloat(cs.borderBottomWidth);
  const padding = Number.parseFloat(cs.paddingTop) + Number.parseFloat(cs.paddingBottom);
  const needed = el.scrollHeight + borders;
  if (!Number.isFinite(lineHeight)) {
    if (needed > 0) el.style.height = `${String(Math.ceil(needed))}px`;
    return;
  }
  const twoLines = lineHeight * MAX_LINES;
  // Half a pixel of slack: sub-pixel line heights round `scrollHeight` up.
  if (needed > twoLines + padding + borders + 0.5) {
    el.dataset.clamped = '';
    el.style.height = `${String(Math.ceil(twoLines + borders))}px`;
  } else if (needed > 0) {
    el.style.height = `${String(Math.ceil(needed))}px`;
  }
}

export function WorkoutNameField({ value, disabled, onChange, onCommit }: WorkoutNameFieldProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (ref.current) fitToContent(ref.current);
  }, [value]);

  // Re-fit when the width changes (rotation, split view, text zoom), never on our own height writes.
  // The re-fit runs in the next frame: a height write inside the observer callback can resize the
  // header again in the same frame, which WebKit reports as a "ResizeObserver loop" error.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let lastWidth = el.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return;
      lastWidth = el.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        fitToContent(el);
      });
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="workout-name">
      <textarea
        ref={ref}
        rows={1}
        aria-label="Workout name"
        title={value}
        disabled={disabled}
        maxLength={200}
        value={value}
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value.replace(/[\r\n]+/g, ' '));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          // Back to the first line, where the resting ellipsis belongs.
          e.currentTarget.scrollTop = 0;
          onCommit();
        }}
        className="block min-h-[44px] w-full resize-none overflow-y-auto rounded-[var(--radius-sm)] border border-transparent bg-transparent px-1 py-[9px] text-[length:var(--text-lg)] data-[clamped]:my-[9px] data-[clamped]:min-h-0 data-[clamped]:py-0 leading-[1.3] font-bold text-fg [overflow-wrap:anywhere] hover:border-line-subtle focus:border-line-control focus:bg-surface-raised disabled:text-fg"
      />
    </div>
  );
}
