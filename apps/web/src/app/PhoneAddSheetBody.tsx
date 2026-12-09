/**
 * NAV-A P9 design prototype (pictures only; never merged): the body of the phone "Add" sheet. It lists Today's quick
 * actions with the same words, icons and order, then the other log actions the desktop palette lists. It loads lazily
 * because the registry imports every feature, and feature pages render the "+" (a static import would be a cycle).
 */
import { useNavigate } from '@tanstack/react-router';
import { Camera, ClipboardCheck, Ruler } from 'lucide-react';
import type { QuickActionContribution } from './contributions';
import { useAppRegistry } from './registry';
import { useCheckInDue } from '@/features/targets/checkin/due';
import { Button } from '@/ui/Button';

function SheetQuickAction({
  action,
  onRun,
}: {
  readonly action: QuickActionContribution;
  readonly onRun: (action: QuickActionContribution) => void;
}) {
  const Icon = action.icon;
  const label = action.useLabel?.() ?? action.label;
  return (
    <Button
      variant={action.variant ?? 'secondary'}
      size="md"
      leadingIcon={<Icon className="h-4 w-4" />}
      onPress={() => {
        onRun(action);
      }}
      className="w-full"
    >
      {label}
    </Button>
  );
}

const ROW =
  'flex min-h-[48px] w-full cursor-pointer items-center gap-3 rounded-[8px] px-3 py-2 text-left text-[length:var(--text-base)] [overflow-wrap:anywhere] font-medium text-fg hover:bg-surface-interactive-hover';

export default function PhoneAddSheetBody({ onDone }: { readonly onDone: () => void }) {
  const registry = useAppRegistry();
  const navigate = useNavigate();
  const due = useCheckInDue();
  const go = (to: string) => {
    onDone();
    void navigate({ href: to });
  };
  const run = (action: QuickActionContribution) => {
    onDone();
    if (action.run) void action.run({ navigate: (to: string) => navigate({ href: to }) });
    else if (action.to) void navigate({ href: action.to });
  };
  return (
    <div className="flex flex-col gap-4">
      <div
        role="group"
        aria-label="Quick actions"
        className="grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2"
      >
        {registry.quickActions.map((action) => (
          <SheetQuickAction key={action.id} action={action} onRun={run} />
        ))}
      </div>
      <div role="group" aria-label="More to log" className="flex flex-col">
        <p className="m-0 px-3 pb-1 text-[length:var(--text-xs)] font-semibold uppercase tracking-wide text-fg-muted">
          More to log
        </p>
        {due ? (
          <button type="button" className={ROW} onClick={() => go('/check-in')}>
            <ClipboardCheck className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden="true" />
            Weekly check-in
          </button>
        ) : null}
        <button type="button" className={ROW} onClick={() => go('/body?sheet=measure')}>
          <Ruler className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden="true" />
          Log measurement
        </button>
        <button type="button" className={ROW} onClick={() => go('/body/photos')}>
          <Camera className="h-5 w-5 shrink-0 text-fg-muted" aria-hidden="true" />
          Add progress photo
        </button>
      </div>
    </div>
  );
}
