/**
 * The frame every library editor shares: a header with a real back link (iPhone only; on desktop the list stays
 * beside the editor), the item's title (`h1` on phone so every screen has one h1, `h2` on desktop where "Food
 * library" is the page's h1), and the primary Save button, kept in view while the form scrolls.
 * Also the calm panel shown for an id that nothing stores (deleted on another device, or a hand-edited URL).
 */
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { BACK_LABEL, isModifiedClick, useBackTarget } from '@/ui/PageHeader';
import { LIBRARY_COPY } from './copy';

export interface EditorHeaderConfig {
  readonly headingLevel: 1 | 2;
  readonly backHref: string;
  readonly backLabel: string;
  readonly backAriaLabel: string;
}

export interface EditorShellProps extends EditorHeaderConfig {
  readonly title: string;
  readonly formId: string;
  readonly saveLabel?: string;
  readonly isSaveDisabled: boolean;
  /** Leaves to the fixed parent (`backHref`) when there is no previous in-app page: drops the draft and navigates. */
  readonly onBack: () => void;
  /**
   * Runs before Back pops to the previous in-app page (the stack case): what `onBack` does besides navigating, such
   * as dropping the draft.
   */
  readonly onLeave?: () => void;
  readonly children: ReactNode;
}

const BACK_LINK_CLASS =
  'order-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2.5 text-[length:var(--text-sm)] font-medium text-fg-muted no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover hover:text-fg lg:hidden';

/**
 * The editor's back link (NAV-B F3): to the previous in-app page when there is one (Today, after the palette's "New
 * custom food"), named after it, else to the fixed parent (`backHref`, the list or a checked `returnTo`).
 */
function EditorBackLink({
  backHref,
  backLabel,
  backAriaLabel,
  onBack,
  onLeave,
}: Pick<EditorHeaderConfig, 'backHref' | 'backLabel' | 'backAriaLabel'> & {
  readonly onBack: () => void;
  readonly onLeave?: (() => void) | undefined;
}) {
  const target = useBackTarget({ to: backHref, label: backLabel, ariaLabel: backAriaLabel });
  return (
    <a
      href={target.href}
      aria-label={target.ariaLabel}
      data-back-source={target.fromStack ? 'stack' : 'fallback'}
      className={BACK_LINK_CLASS}
      onClick={(event) => {
        if (isModifiedClick(event)) return;
        if (target.fromStack) {
          onLeave?.();
          target.onClick(event);
          return;
        }
        event.preventDefault();
        onBack();
      }}
    >
      <ChevronLeft aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className={BACK_LABEL}>{target.label}</span>
    </a>
  );
}

export function EditorShell({
  title,
  headingLevel,
  backHref,
  backLabel,
  backAriaLabel,
  formId,
  saveLabel = LIBRARY_COPY.save,
  isSaveDisabled,
  onBack,
  onLeave,
  children,
}: EditorShellProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <section aria-label={title} className="flex min-w-0 flex-col" data-testid="library-editor">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:static lg:px-0 lg:pt-0">
        <EditorBackLink
          backHref={backHref}
          backLabel={backLabel}
          backAriaLabel={backAriaLabel}
          onBack={onBack}
          onLeave={onLeave}
        />
        {/* Below the width where all three fit on one row the title takes its own row under Back and Save (the DOM
            order stays Back, title, Save); it is never squeezed between them, so no word breaks (WCAG 1.4.10). */}
        <Heading className="order-3 m-0 min-w-0 basis-full break-words line-clamp-2 text-[length:var(--text-lg)] font-semibold text-fg min-[30rem]:order-2 min-[30rem]:flex-1 min-[30rem]:basis-0">
          {title}
        </Heading>
        <Button
          type="submit"
          form={formId}
          variant="primary"
          className="order-2 ms-auto min-[30rem]:order-3 min-[30rem]:ms-0"
          isDisabled={isSaveDisabled}
        >
          {saveLabel}
        </Button>
      </header>
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-0">{children}</div>
    </section>
  );
}

export function EditorLoading({ headingLevel, backLabel }: EditorHeaderConfig) {
  return (
    <div className="px-4 lg:px-0">
      {headingLevel === 1 ? <h1 className="sr-only">{backLabel}</h1> : null}
      <LoadingSkeleton lines={6} />
    </div>
  );
}

export function NotFoundPanel({
  headingLevel,
  backHref,
  backLabel,
  backAriaLabel,
  onBack,
}: EditorHeaderConfig & { readonly onBack: () => void }) {
  return (
    <div className="flex flex-col">
      {headingLevel === 1 ? (
        <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:hidden">
          <EditorBackLink
            backHref={backHref}
            backLabel={backLabel}
            backAriaLabel={backAriaLabel}
            onBack={onBack}
          />
          <h1 className="order-3 m-0 min-w-0 basis-full text-[length:var(--text-lg)] font-semibold text-fg">
            {LIBRARY_COPY.title}
          </h1>
        </header>
      ) : null}
      <div className="px-4 py-6 lg:px-0">
        <EmptyState
          title={LIBRARY_COPY.notFoundTitle}
          description={LIBRARY_COPY.notFoundBody}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                // A press event must not reach `onBack` (an editor's close takes an optional path).
                onBack();
              }}
            >
              {LIBRARY_COPY.backToLibrary}
            </Button>
          }
        />
      </div>
    </div>
  );
}
