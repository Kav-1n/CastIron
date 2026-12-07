/**
 * The two diary-entry badges (NU-2): "Estimated" and "Check the label". Rows show the short badge; the entry sheet
 * shows each badge with its plain explanation ({@link EntryBadgeNotes}). Neither badge judges the food or the user.
 */
import { CircleHelp, ScanText } from 'lucide-react';

export type EntryBadgeKind = 'estimated' | 'checkLabel';

export const ENTRY_BADGE_TEXT: Readonly<
  Record<EntryBadgeKind, { readonly label: string; readonly explanation: string }>
> = {
  estimated: {
    label: 'Estimated',
    explanation: 'These values are an estimate, not from a label or database.',
  },
  checkLabel: {
    label: 'Check the label',
    explanation: 'These values look unusual for this food. Compare them with the package label.',
  },
};

/** The badges an entry carries, in display order. */
export function entryBadgeKinds(
  flags: { readonly estimated?: unknown; readonly checkLabel?: unknown } | undefined,
): EntryBadgeKind[] {
  const kinds: EntryBadgeKind[] = [];
  if (flags?.estimated === true) kinds.push('estimated');
  if (flags?.checkLabel === true) kinds.push('checkLabel');
  return kinds;
}

const ICON = { estimated: CircleHelp, checkLabel: ScanText } as const;

/** The short badges for a row. The explanation is read with the badge, so the badge never stands alone. */
export function EntryBadges({ kinds }: { readonly kinds: readonly EntryBadgeKind[] }) {
  if (kinds.length === 0) return null;
  return (
    <>
      {kinds.map((kind) => {
        const Icon = ICON[kind];
        return (
          <span
            key={kind}
            data-badge={kind}
            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-line-subtle px-2 py-0.5 text-[length:var(--text-xs)] font-medium text-fg-muted"
          >
            <Icon aria-hidden="true" className="size-3.5" />
            <span>{ENTRY_BADGE_TEXT[kind].label}</span>
            <span className="sr-only">. {ENTRY_BADGE_TEXT[kind].explanation}</span>
          </span>
        );
      })}
    </>
  );
}

/** Each badge with its explanation, for the entry sheet. */
export function EntryBadgeNotes({ kinds }: { readonly kinds: readonly EntryBadgeKind[] }) {
  if (kinds.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="About these values">
      {kinds.map((kind) => {
        const Icon = ICON[kind];
        return (
          <li key={kind} className="flex items-start gap-2 text-[length:var(--text-sm)]">
            <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span>
              <span className="font-medium text-fg">{ENTRY_BADGE_TEXT[kind].label}. </span>
              <span className="text-fg-muted">{ENTRY_BADGE_TEXT[kind].explanation}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
