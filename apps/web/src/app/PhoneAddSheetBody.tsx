/**
 * The phone Add sheet (NAV-A P9, option B), loaded on demand by `PhoneAddMenu`. It lists Today's quick actions (the
 * registry's, as Today gets them) with the same words, icons, order and button look, then the other add actions
 * ({@link MORE_ADD_ACTIONS}): the weekly check-in only while it is due, as Today shows its card. Picking an action
 * closes the sheet first, then runs the action.
 *
 * It reads the registry, which imports every feature; that is safe here because this module only loads lazily.
 */
import { useId, type ComponentType } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Camera, ClipboardCheck, Ruler } from 'lucide-react';
import type { ActionContext, QuickActionContribution, QuickActionIconProps } from './contributions';
import { MORE_ADD_ACTIONS, type MoreAddAction, type MoreAddActionId } from './PhoneAddMenu';
import { useAppRegistry } from './registry';
import { useCheckInDue } from '@/features/targets';
import { Button } from '@/ui/Button';
import { Sheet, restoreFocusAfterModalClose } from '@/ui/Dialog';

/**
 * The icons of the add actions after the quick actions, by ID. They live in this lazy chunk, not in the eager
 * {@link MORE_ADD_ACTIONS}, so they stay out of the initial bundle.
 */
export const MORE_ADD_ICONS: Readonly<
  Record<MoreAddActionId, ComponentType<QuickActionIconProps>>
> = {
  'checkin.open': ClipboardCheck,
  'body.logMeasurement': Ruler,
  'body.progressPhotos': Camera,
};

/** A row of the sheet: one of Today's quick actions, or one of {@link MORE_ADD_ACTIONS}. */
type AddAction = QuickActionContribution | MoreAddAction;

/** Runs an add action: its own `run`, else a visit to its `to`. */
export function runAddAction(action: AddAction, ctx: ActionContext): void {
  // Only quick actions can have a `run`; the other add actions always visit their `to`.
  const run: QuickActionContribution['run'] = 'run' in action ? action.run : undefined;
  if (run) void run(ctx);
  else if (action.to) void ctx.navigate(action.to);
}

/**
 * One quick action button in the sheet, drawn as Today draws its quick actions. Its own component so an action's
 * `useLabel` hook runs once per button (Q3-1-9): "Start workout" reads "Resume workout" here too while a workout runs.
 */
function AddActionButton({
  action,
  onRun,
}: {
  readonly action: QuickActionContribution;
  readonly onRun: (action: QuickActionContribution) => void;
}) {
  const Icon = action.icon;
  // `useLabel` is fixed for an action, and the button is keyed by the action's ID, so the hook order is stable.
  const label = action.useLabel?.() ?? action.label;
  return (
    <Button
      variant={action.variant === 'primary' ? 'primary' : 'secondary'}
      size="md"
      leadingIcon={<Icon className="h-4 w-4" />}
      onPress={() => {
        onRun(action);
      }}
      className="w-full min-w-0 [overflow-wrap:anywhere]"
    >
      {label}
    </Button>
  );
}

export const PHONE_ADD_SHEET_COPY = {
  title: 'Add',
  quickActions: 'Quick actions',
  more: 'More to log',
} as const;

export interface PhoneAddSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly opener: HTMLElement | null;
}

/** The add actions after the quick actions that show now: the check-in only while it is due. */
export function visibleMoreAddActions(checkInDue: boolean): readonly MoreAddAction[] {
  return MORE_ADD_ACTIONS.filter((action) => action.showWhen !== 'checkInDue' || checkInDue);
}

export default function PhoneAddSheet({ isOpen, onOpenChange, opener }: PhoneAddSheetProps) {
  const registry = useAppRegistry();
  const navigate = useNavigate();
  const checkInDue = useCheckInDue();
  const moreHeadingId = useId();

  // An action that visits another screen puts focus on its <main> once the sheet has gone, as the palette does.
  const ctx: ActionContext = {
    navigate: async (to: string) => {
      await navigate({ href: to });
      restoreFocusAfterModalClose(null);
    },
  };
  const pick = (action: AddAction) => {
    onOpenChange(false);
    runAddAction(action, ctx);
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={PHONE_ADD_SHEET_COPY.title}
      opener={opener}
    >
      <div className="flex min-w-0 flex-col gap-4" data-phone-add-sheet="">
        <div
          role="group"
          aria-label={PHONE_ADD_SHEET_COPY.quickActions}
          className="grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2"
        >
          {registry.quickActions.map((action) => (
            <AddActionButton key={action.id} action={action} onRun={pick} />
          ))}
        </div>
        <div role="group" aria-labelledby={moreHeadingId} className="flex min-w-0 flex-col">
          <p
            id={moreHeadingId}
            className="m-0 px-3 pb-1 text-[length:var(--text-xs)] font-semibold tracking-wide text-fg-muted uppercase"
          >
            {PHONE_ADD_SHEET_COPY.more}
          </p>
          {visibleMoreAddActions(checkInDue).map((action) => {
            const Icon = MORE_ADD_ICONS[action.id];
            return (
              <Button
                key={action.id}
                variant="ghost"
                size="md"
                leadingIcon={<Icon className="h-5 w-5 text-fg-muted" />}
                onPress={() => {
                  pick(action);
                }}
                className={[
                  'min-h-[48px] w-full min-w-0 justify-start! gap-3! px-3! text-left font-medium!',
                  '[overflow-wrap:anywhere]',
                ].join(' ')}
              >
                {action.label}
              </Button>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}
