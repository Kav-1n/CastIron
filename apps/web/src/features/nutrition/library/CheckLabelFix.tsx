/**
 * The "Check the label" notice and its "Fix → save as my food" action (FD-4, NU-2), plugged into B5a's entry sheet
 * (`banner`, `extraActions`) and serving picker (`banner`). Eager-safe: no zod, no schema values, no `@/db`.
 *
 * The action opens `/food/library/foods/new` with `?fixEntryId=&barcode=&returnTo=` (each encoded once by
 * `libraryHref`) and `history.state.prefillCustomFood`, which the creator reads and validates.
 */
import { useNavigate } from '@tanstack/react-router';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { safeReturnTo } from '../returnTo';
import { LIBRARY_COPY } from './copy';
import { libraryHref } from './href';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Pre-fills the new custom food form; read as `unknown` and validated by `foods/prefill.ts`. */
    prefillCustomFood?: unknown;
  }
}

/** What the creator needs from the food or entry being fixed. */
export interface FixSource {
  readonly name: string;
  readonly brand: string | null;
  readonly barcode?: string | null | undefined;
  readonly per: {
    readonly amount: number;
    readonly unit: string;
    readonly nutrients: Readonly<Record<string, unknown>>;
  } | null;
  readonly portions: readonly { readonly label: string; readonly amount: number }[];
  readonly gPerMl?: number | null | undefined;
}

export interface CheckLabelFixProps {
  readonly source: FixSource;
  /** The diary entry to re-point at the new food; null when fixing a food that is not logged yet. */
  readonly entryId: string | null;
  /** Where Save returns to (a path under `/food/`); anything else is dropped and Save lands in the library. */
  readonly returnTo: string | null;
  readonly isDisabled?: boolean;
}

/** The "Fix → save as my food" button on its own (the entry sheet puts it beside Delete). */
export function CheckLabelFixButton({
  source,
  entryId,
  returnTo,
  isDisabled = false,
}: CheckLabelFixProps) {
  const navigate = useNavigate();
  return (
    <Button
      variant="secondary"
      isDisabled={isDisabled}
      onPress={() => {
        const back = safeReturnTo(returnTo);
        const href = libraryHref('foods', 'new', {
          ...(source.barcode ? { barcode: source.barcode } : {}),
          ...(entryId ? { fixEntryId: entryId } : {}),
          ...(back ? { returnTo: back } : {}),
        });
        void navigate({
          href,
          state: {
            prefillCustomFood: {
              name: source.name,
              brand: source.brand,
              barcode: source.barcode ?? null,
              per: source.per,
              portions: source.portions,
              gPerMl: source.gPerMl ?? null,
            },
          },
        });
      }}
    >
      {LIBRARY_COPY.checkLabelFix}
    </Button>
  );
}

/** The warning with the action (serving picker). */
export function CheckLabelBanner(props: CheckLabelFixProps) {
  return (
    <Banner variant="warning" actions={<CheckLabelFixButton {...props} />}>
      {LIBRARY_COPY.checkLabelBanner}
    </Banner>
  );
}

/** The warning alone (the entry sheet, whose Fix button sits beside Delete). */
export function CheckLabelNotice() {
  return <Banner variant="warning">{LIBRARY_COPY.checkLabelBanner}</Banner>;
}
