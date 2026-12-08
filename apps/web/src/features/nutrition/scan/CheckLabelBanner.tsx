/**
 * The "Check the label" warning over the serving picker (B5b-1 deliverable 5), with the **Fix → save as my food** action
 * that carries the looked-up food to the custom-food editor (B5b-2) as router state and a `barcode` search param.
 */
import { useLocation, useNavigate } from '@tanstack/react-router';
import type { LoggableFood } from '@castiron/core/nutrition';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { safeReturnTo } from '../returnTo';
import { CHECK_LABEL_FIX, CHECK_LABEL_TEXT } from './copy';
import { newCustomFoodHref, prefillOf } from './prefill';

export interface CheckLabelBannerProps {
  readonly food: LoggableFood;
  /** The barcode to save the custom food under; null for a food found by name. */
  readonly barcode: string | null;
  /** Where the editor returns when this page's own address isn't a safe `returnTo`. */
  readonly fallbackReturnTo: string;
}

export function CheckLabelBanner({ food, barcode, fallbackReturnTo }: CheckLabelBannerProps) {
  const navigate = useNavigate();
  const returnTo = useLocation({
    select: (location) => safeReturnTo(`${location.pathname}${location.searchStr}`),
  });
  return (
    <Banner
      variant="warning"
      actions={
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            void navigate({
              href: newCustomFoodHref({ barcode, returnTo: returnTo ?? fallbackReturnTo }),
              state: { prefillCustomFood: prefillOf(food, barcode) },
            });
          }}
        >
          {CHECK_LABEL_FIX}
        </Button>
      }
    >
      {CHECK_LABEL_TEXT}
    </Banner>
  );
}
