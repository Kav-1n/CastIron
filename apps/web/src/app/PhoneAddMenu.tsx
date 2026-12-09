/**
 * The add actions, and the phone "+" that opens them (NAV-A P9, option B).
 *
 * One list of add actions feeds three places, so their words, icons and order cannot drift apart:
 * - Today's quick actions: the registry's quick actions (`registry.quickActions`);
 * - the phone Add sheet: the same quick actions in the same order, then {@link MORE_ADD_ACTIONS};
 * - the desktop "+ Add" palette (`commands.tsx`): the same quick actions, then {@link MORE_ADD_ACTIONS}.
 *
 * The shell and the command palette import this module, and both are in the initial bundle, so it stays small: icons,
 * the button and types only. The sheet itself loads on demand (`PhoneAddSheetBody.tsx`) and reads the registry
 * there. Features may not import `src/app`, so Train and Progress get the "+" from the shell through
 * `@/ui/PhoneAddSlot`; More, which is in `src/app`, renders it directly.
 */
import { Component, Suspense, useState, type ReactNode } from 'react';
import { Camera, ClipboardCheck, Plus, Ruler } from 'lucide-react';
import type { QuickActionContribution } from './contributions';
import { quietChunk, retryableLazy } from '@/lib/quietLazy';
import { IconButton } from '@/ui/Button';

/** An add action listed after the quick actions: in the phone Add sheet and in the palette's Actions group. */
export interface MoreAddAction extends QuickActionContribution {
  /** `'checkInDue'`: the phone sheet lists it only while the weekly check-in is due, as Today shows its card. */
  readonly showWhen?: 'checkInDue';
}

/**
 * The add actions after Today's quick actions, in order. Their IDs are the palette commands they replace in the
 * palette (`checkin.open`, `body.logMeasurement`, `body.progressPhotos`), so the palette lists each once.
 */
export const MORE_ADD_ACTIONS: readonly MoreAddAction[] = [
  {
    id: 'checkin.open',
    label: 'Weekly check-in',
    icon: ClipboardCheck,
    to: '/check-in',
    showWhen: 'checkInDue',
  },
  { id: 'body.logMeasurement', label: 'Log measurement', icon: Ruler, to: '/body?sheet=measure' },
  { id: 'body.progressPhotos', label: 'Add progress photo', icon: Camera, to: '/body/photos' },
];

const loadSheet = quietChunk(() => import('./PhoneAddSheetBody'));
const LazyPhoneAddSheet = retryableLazy(loadSheet);

/**
 * A sheet chunk that cannot load (offline with nothing cached) must not take the page down with it: the "+" stays,
 * and the next press tries again (`PhoneAddMenu` remounts this boundary with a new key).
 */
class SheetChunkBoundary extends Component<
  { readonly onError: () => void; readonly children: ReactNode },
  { readonly failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(): void {
    this.props.onError();
  }
  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The phone "+" at the trailing end of a tab's title row (Train, Progress, More). It goes in the page header's
 * `status` slot with `statusHideOnDesktop`: from 1024 px the sidebar's "+ Add" opens the palette instead.
 */
export function PhoneAddMenu() {
  const [open, setOpen] = useState(false);
  // The sheet mounts on the first open and stays mounted, so closing it can animate and return focus.
  const [mounted, setMounted] = useState(false);
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  // Bumped after a failed load, so the next press mounts a fresh boundary and imports the chunk again.
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const preload = () => {
    loadSheet().catch(() => undefined);
  };
  return (
    <>
      <IconButton
        aria-label="Add"
        aria-haspopup="dialog"
        aria-expanded={open}
        variant="tinted"
        data-phone-add=""
        onHoverStart={preload}
        onFocus={preload}
        onPressStart={preload}
        onPress={(event) => {
          setOpener(event.target instanceof HTMLButtonElement ? event.target : null);
          if (failed) {
            setFailed(false);
            setAttempt((n) => n + 1);
          }
          setMounted(true);
          setOpen(true);
        }}
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
      </IconButton>
      {mounted ? (
        <SheetChunkBoundary
          key={attempt}
          onError={() => {
            setFailed(true);
            setOpen(false);
          }}
        >
          <Suspense fallback={null}>
            <LazyPhoneAddSheet isOpen={open} onOpenChange={setOpen} opener={opener} />
          </Suspense>
        </SheetChunkBoundary>
      ) : null}
    </>
  );
}

/**
 * The "+" as one element, so the shell can hand it to Train and Progress through `@/ui/PhoneAddSlot` without a new
 * context value on every render.
 */
export const PHONE_ADD_MENU = <PhoneAddMenu />;
