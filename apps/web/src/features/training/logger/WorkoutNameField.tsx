/**
 * Workout name in the logger header (UI-refresh B4; HV-1-review nit 8, `screens/train.md`).
 *
 * A one-line `<textarea>` that grows to two lines, then scrolls inside itself, so a long name is
 * never cut off at 390 px, on active and completed workouts alike. Enter commits (blur) instead of
 * adding a line break, and pasted line breaks become spaces: a workout name stays one line of text.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

export interface WorkoutNameFieldProps {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
  readonly onCommit: () => void;
}

const MAX_LINES = 2;

/** Sizes the textarea to its content, up to two lines (CSSOM writes are CSP-safe). */
function fitToContent(el: HTMLTextAreaElement): void {
  el.style.height = 'auto';
  const cs = window.getComputedStyle(el);
  const lineHeight = Number.parseFloat(cs.lineHeight);
  const borders = Number.parseFloat(cs.borderTopWidth) + Number.parseFloat(cs.borderBottomWidth);
  const padding = Number.parseFloat(cs.paddingTop) + Number.parseFloat(cs.paddingBottom);
  const max = Number.isFinite(lineHeight) ? lineHeight * MAX_LINES + padding + borders : Infinity;
  // `scrollHeight` covers content + padding; the border-box height adds the borders.
  const next = Math.min(el.scrollHeight + borders, max);
  if (Number.isFinite(next) && next > 0) el.style.height = `${String(Math.ceil(next))}px`;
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
    <textarea
      ref={ref}
      rows={1}
      aria-label="Workout name"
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
      onBlur={onCommit}
      className="block min-h-[36px] w-full resize-none overflow-y-auto rounded-[var(--radius-sm)] border border-transparent bg-transparent px-1 py-[5px] text-[length:var(--text-lg)] leading-[1.3] font-bold text-fg [overflow-wrap:anywhere] hover:border-line-subtle focus:border-line-control focus:bg-surface-raised disabled:text-fg"
    />
  );
}
