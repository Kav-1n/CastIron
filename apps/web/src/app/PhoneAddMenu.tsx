/**
 * NAV-A P9 design prototype (pictures only; never merged): the phone "+" in the page header of every tab root and the
 * sheet it opens. The sheet body (Today's quick actions, then the other log actions) loads lazily, see
 * `PhoneAddSheetBody.tsx`.
 */
import { Suspense, lazy, useState } from 'react';
import { Plus } from 'lucide-react';
import { IconButton } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';

const PhoneAddSheetBody = lazy(() => import('./PhoneAddSheetBody'));

export function PhoneAddMenu() {
  const [open, setOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        aria-label="Add"
        aria-haspopup="dialog"
        aria-expanded={open}
        variant="tinted"
        data-phone-add=""
        onPress={(event) => {
          setOpener(event.target instanceof HTMLElement ? event.target : null);
          setOpen(true);
        }}
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      <Sheet isOpen={open} onOpenChange={setOpen} title="Add" opener={opener}>
        <Suspense fallback={null}>
          <PhoneAddSheetBody
            onDone={() => {
              setOpen(false);
            }}
          />
        </Suspense>
      </Sheet>
    </>
  );
}
