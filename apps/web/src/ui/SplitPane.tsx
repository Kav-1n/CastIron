import type { CSSProperties, ReactNode } from 'react';

export type SplitPaneVariant = 'main-inspector' | 'sidebar-detail';

export interface SplitPaneProps {
  /**
   * - `main-inspector`: `1fr` primary + `420px` sticky right inspector (Diary, Logger, Libraries).
   * - `sidebar-detail`: left nav list (`listWidth`, default `260px`) + `1fr` right detail (Settings, Routines).
   */
  readonly variant?: SplitPaneVariant;
  /** List-column width for `sidebar-detail` at `>= 1024 px` (defaults to `'260px'`). */
  readonly listWidth?: string;
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
  readonly className?: string;
}

/**
 * Responsive desktop split-pane layout primitive (`≥ 1024 px`, D1 `ia.md` §1.3).
 * Below `1024 px`, stacks cleanly in document order without horizontal overflow.
 */
export function SplitPane({
  variant = 'main-inspector',
  listWidth,
  primary,
  secondary,
  className = '',
}: SplitPaneProps) {
  if (variant === 'sidebar-detail') {
    const hasCustomWidth = listWidth !== undefined;
    return (
      <div
        data-split-pane="sidebar-detail"
        style={hasCustomWidth ? ({ '--split-list-w': listWidth } as CSSProperties) : undefined}
        className={`grid grid-cols-1 gap-6 ${hasCustomWidth ? 'lg:grid-cols-[var(--split-list-w)_minmax(0,1fr)]' : 'lg:grid-cols-[260px_minmax(0,1fr)]'} lg:items-start ${className}`.trim()}
      >
        <div className="min-w-0 lg:sticky lg:top-6">{primary}</div>
        <div className="min-w-0">{secondary}</div>
      </div>
    );
  }

  return (
    <div
      data-split-pane="main-inspector"
      className={`grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_var(--split-secondary-w)] lg:items-start ${className}`.trim()}
    >
      <div className="min-w-0">{primary}</div>
      <aside className="min-w-0 lg:sticky lg:top-6 lg:border-l lg:border-line-subtle lg:pl-6">
        {secondary}
      </aside>
    </div>
  );
}
