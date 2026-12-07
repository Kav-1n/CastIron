import { useSettings } from '@/db';

/**
 * Whether Numbers-light is on (WB-2): every energy figure and body-weight number is hidden. Reads `useSettings()`, so
 * it is live and starts from the synchronous boot snapshot (no flash of numbers).
 */
export function useNumbersLight(): boolean {
  return useSettings().wellbeing.numbersLight;
}
