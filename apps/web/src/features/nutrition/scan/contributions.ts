/**
 * Eager contributions of the barcode scanner (B5b-1). This file is in the initial bundle, so it imports only icons,
 * strings and types: the scanner itself loads with its lazy route.
 */
import { ScanBarcode } from 'lucide-react';
import type { FeatureContributions } from '@/app/contributions';
import { todayDay } from '@/lib/dates';
import { SCAN_QUICK_ACTION } from './eagerCopy';

type QuickAction = NonNullable<FeatureContributions['quickActions']>[number];

/** TD-2: opens the scanner for today. */
export const scanQuickAction: QuickAction = {
  id: 'nutrition.scanBarcode',
  label: SCAN_QUICK_ACTION,
  icon: ScanBarcode,
  order: 13,
  run: ({ navigate }) => navigate(`/food/${todayDay()}/scan`),
};
