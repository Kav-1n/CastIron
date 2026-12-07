/**
 * The frame every library editor shares: a header with Back (iPhone only; on desktop the list stays beside the
 * editor), the editor's title as the page's h2, and the primary Save button, kept in view while the form scrolls.
 * Also the calm panel shown for an id that nothing stores (deleted on another device, or a hand-edited URL).
 */
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Feedback';
import { LIBRARY_COPY } from './copy';

export interface EditorShellProps {
  readonly title: string;
  readonly formId: string;
  readonly saveLabel?: string;
  readonly isSaveDisabled: boolean;
  readonly onBack: () => void;
  readonly children: ReactNode;
}

export function EditorShell({
  title,
  formId,
  saveLabel = LIBRARY_COPY.save,
  isSaveDisabled,
  onBack,
  children,
}: EditorShellProps) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col" data-testid="library-editor">
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:static lg:px-0 lg:pt-0">
        <Button
          variant="ghost"
          className="lg:hidden"
          aria-label={LIBRARY_COPY.back}
          leadingIcon={<ChevronLeft aria-hidden="true" className="size-5" />}
          onPress={onBack}
        >
          Back
        </Button>
        <h2 className="m-0 min-w-0 flex-1 break-words line-clamp-2 text-[length:var(--text-lg)] font-semibold text-fg">
          {title}
        </h2>
        <Button type="submit" form={formId} variant="primary" isDisabled={isSaveDisabled}>
          {saveLabel}
        </Button>
      </header>
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-0">{children}</div>
    </section>
  );
}

export function NotFoundPanel({ onBack }: { readonly onBack: () => void }) {
  return (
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
  );
}
