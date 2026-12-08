/**
 * The first-use privacy notice (`content.md` §5.3). It shows over the inert page until the user decides:
 * `Continue` remembers the choice on this device; every other way of closing (`Not now`, Escape, the close button, a
 * click outside) is `Not now` and remembers nothing.
 */
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { NOTICE_CONTINUE, NOTICE_NOT_NOW, NOTICE_PARAGRAPHS, NOTICE_TITLE } from './copy';

export interface PrivacyNoticeProps {
  readonly isOpen: boolean;
  readonly onContinue: () => void;
  readonly onNotNow: () => void;
}

export function PrivacyNotice({ isOpen, onContinue, onNotNow }: PrivacyNoticeProps) {
  return (
    <ModalDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onNotNow();
      }}
      title={NOTICE_TITLE}
      // The page moves focus itself (to the heading, or to Ask AI on Route 3), so the two-frame restore can't land on <main>.
      closeFocusMode="none"
      dialogDataAttr={{ 'data-ask-ai-notice': '' }}
      footer={
        <>
          <Button variant="ghost" onPress={onNotNow}>
            {NOTICE_NOT_NOW}
          </Button>
          <Button variant="primary" autoFocus onPress={onContinue}>
            {NOTICE_CONTINUE}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[length:var(--text-base)] text-fg">
        {NOTICE_PARAGRAPHS.map((paragraph) => (
          <p key={paragraph} className="m-0">
            {paragraph}
          </p>
        ))}
      </div>
    </ModalDialog>
  );
}
