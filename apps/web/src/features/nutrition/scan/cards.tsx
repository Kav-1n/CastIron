/**
 * The calm cards and the consent dialog of the scanner (B5b-1 deliverables 1, 3 and 4): one plain card per outcome that
 * isn't a found food, each with the next step as a button. No alarm colours or words; every button that navigates or
 * closes uses `isDisabled` while a write or lookup is running, never `isPending`.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import {
  CONSENT_ALWAYS,
  CONSENT_CREATE,
  CONSENT_ONCE,
  CONSENT_TITLE,
  LOOKUP_UNAVAILABLE_TEXT,
  LOOKUP_UNAVAILABLE_TITLE,
  NOT_PRODUCT_TEXT,
  OFFLINE_TEXT,
  OFFLINE_TITLE,
  OFF_DENIED_TEXT,
  OFF_FAILED_TEXT,
  OFF_FAILED_TITLE,
  OFF_PRIVACY_LINK,
  OFF_TRY_AGAIN,
  SCAN_AGAIN,
  SCAN_BACK_TO_FORM,
  SCAN_NOT_FOUND_ACTION,
  SCAN_SEARCH_FOODS,
  STORE_CODE_TEXT,
  STORE_CODE_TITLE,
  NOT_PRODUCT_TITLE,
} from './copy';
import type { ScanLookup } from './lookup';

export interface NoticeCardProps {
  readonly title: ReactNode;
  readonly headingLevel: 2 | 3;
  readonly children?: ReactNode;
  readonly actions: ReactNode;
}

/** A calm card: a title, a sentence or two and the next steps. */
export function NoticeCard({ title, headingLevel, children, actions }: NoticeCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const heading = useRef<HTMLHeadingElement | null>(null);
  // The card replaces the camera: its title takes focus so a screen reader hears what happened.
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div
      data-testid="scan-card"
      className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-5"
    >
      <Heading
        ref={heading}
        tabIndex={-1}
        className="m-0 text-[length:var(--text-lg)] font-semibold text-fg outline-none"
      >
        {title}
      </Heading>
      {children ? (
        <p className="m-0 text-[length:var(--text-sm)] leading-relaxed text-fg-muted">{children}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>
    </div>
  );
}

export type CardLookup = Exclude<ScanLookup, { kind: 'found' | 'needConsent' | 'waiting' }>;

export interface LookupCardProps {
  readonly lookup: CardLookup;
  readonly headingLevel: 2 | 3;
  readonly isDisabled: boolean;
  /** The scanner was opened from a form (`returnTo`): the only way on is back to it. */
  readonly returnFlow: boolean;
  readonly onScanAgain: () => void;
  readonly onCreate: (gtin14: string | null) => void;
  readonly onSearch: () => void;
  readonly onRetry: () => void;
  readonly onBackToForm: () => void;
  readonly onPrivacy: () => void;
}

/** The card for a lookup that ended without a food to log. */
export function LookupCard({
  lookup,
  headingLevel,
  isDisabled,
  returnFlow,
  onScanAgain,
  onCreate,
  onSearch,
  onRetry,
  onBackToForm,
  onPrivacy,
}: LookupCardProps) {
  const again = (
    <Button key="again" variant="ghost" isDisabled={isDisabled} onPress={onScanAgain}>
      {SCAN_AGAIN}
    </Button>
  );
  const search = (
    <Button key="search" variant="secondary" isDisabled={isDisabled} onPress={onSearch}>
      {SCAN_SEARCH_FOODS}
    </Button>
  );
  const create = (gtin14: string | null, primary = true) => (
    <Button
      key="create"
      variant={primary ? 'primary' : 'secondary'}
      isDisabled={isDisabled}
      onPress={() => {
        onCreate(gtin14);
      }}
    >
      {SCAN_NOT_FOUND_ACTION}
    </Button>
  );
  const retry = (
    <Button key="retry" variant="secondary" isDisabled={isDisabled} onPress={onRetry}>
      {OFF_TRY_AGAIN}
    </Button>
  );

  switch (lookup.kind) {
    case 'codeClass': {
      if (returnFlow) {
        return (
          <NoticeCard
            title={lookup.codeClass === 'notProduct' ? NOT_PRODUCT_TITLE : STORE_CODE_TITLE}
            headingLevel={headingLevel}
            actions={
              <Button variant="primary" isDisabled={isDisabled} onPress={onBackToForm}>
                {SCAN_BACK_TO_FORM}
              </Button>
            }
          >
            {lookup.codeClass === 'notProduct' ? NOT_PRODUCT_TEXT : STORE_CODE_TEXT}
          </NoticeCard>
        );
      }
      if (lookup.codeClass === 'notProduct') {
        return (
          <NoticeCard
            title={NOT_PRODUCT_TITLE}
            headingLevel={headingLevel}
            actions={[again, search]}
          >
            {NOT_PRODUCT_TEXT}
          </NoticeCard>
        );
      }
      return (
        <NoticeCard
          title={STORE_CODE_TITLE}
          headingLevel={headingLevel}
          actions={[
            // A variable-measure code carries a price or weight, so it never identifies one food.
            create(lookup.codeClass === 'variableMeasure' ? null : lookup.gtin14),
            search,
            again,
          ]}
        >
          {STORE_CODE_TEXT}
        </NoticeCard>
      );
    }
    case 'notFound':
      return (
        <NoticeCard
          title={
            <>
              Barcode <span className="font-mono tabular-nums">{lookup.gtin14}</span> wasn&apos;t
              found
            </>
          }
          headingLevel={headingLevel}
          actions={[
            create(lookup.gtin14),
            search,
            again,
            lookup.denied ? (
              <Button key="privacy" variant="ghost" isDisabled={isDisabled} onPress={onPrivacy}>
                {OFF_PRIVACY_LINK}
              </Button>
            ) : null,
          ]}
        >
          {lookup.denied ? OFF_DENIED_TEXT : null}
        </NoticeCard>
      );
    case 'offline':
      return (
        <NoticeCard
          title={OFFLINE_TITLE}
          headingLevel={headingLevel}
          actions={[create(lookup.gtin14), retry, again]}
        >
          <>
            {OFFLINE_TEXT} (<span className="font-mono tabular-nums">{lookup.gtin14}</span>)
          </>
        </NoticeCard>
      );
    case 'offFailed':
      return (
        <NoticeCard
          title={OFF_FAILED_TITLE}
          headingLevel={headingLevel}
          actions={[retry, create(lookup.gtin14, false), again]}
        >
          <>
            {OFF_FAILED_TEXT} (<span className="font-mono tabular-nums">{lookup.gtin14}</span>)
          </>
        </NoticeCard>
      );
    case 'unavailable':
      return (
        <NoticeCard
          title={LOOKUP_UNAVAILABLE_TITLE}
          headingLevel={headingLevel}
          actions={[create(lookup.gtin14), retry, again]}
        >
          <>
            {LOOKUP_UNAVAILABLE_TEXT} (
            <span className="font-mono tabular-nums">{lookup.gtin14}</span>)
          </>
        </NoticeCard>
      );
  }
}

export interface ConsentDialogProps {
  readonly isOpen: boolean;
  /** The text under the title: {@link consentBody} for a barcode, `CONSENT_SEARCH_NOTE` for a name search. */
  readonly body: string;
  readonly isDisabled: boolean;
  readonly onOnce: () => void;
  readonly onAlways: () => void;
  readonly onCreate: () => void;
  /** Closing the dialog (Escape, the ✕ button) asks nothing of Open Food Facts. */
  readonly onDismiss: () => void;
  /** Omit for a name search, which has nothing to create. */
  readonly showCreate?: boolean;
}

/** The first-use consent for Open Food Facts (ADR-0006 §3, K4): nothing is sent before one of the buttons. */
export function ConsentDialog({
  isOpen,
  body,
  isDisabled,
  onOnce,
  onAlways,
  onCreate,
  onDismiss,
  showCreate = true,
}: ConsentDialogProps) {
  return (
    <ModalDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
      title={CONSENT_TITLE}
      dialogDataAttr={{ 'data-testid': 'off-consent' }}
      footer={
        <>
          {showCreate ? (
            <Button variant="ghost" isDisabled={isDisabled} onPress={onCreate}>
              {CONSENT_CREATE}
            </Button>
          ) : null}
          <Button variant="secondary" isDisabled={isDisabled} onPress={onAlways}>
            {CONSENT_ALWAYS}
          </Button>
          <Button variant="primary" isDisabled={isDisabled} onPress={onOnce}>
            {CONSENT_ONCE}
          </Button>
        </>
      }
    >
      <p className="m-0 text-[length:var(--text-base)] leading-relaxed text-fg-muted">{body}</p>
    </ModalDialog>
  );
}
