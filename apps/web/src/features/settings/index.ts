/**
 * Public entry and shell contributions for Settings, Data, About, Diagnostics, Install & Update UX
 * (`apps/web/src/features/settings/index.ts`, B8 deliverables 1–4, 8–13).
 */
import type { FeatureContributions } from '@/app/contributions';
import {
  GeneralSettingsHost,
  InstallTodayCardHost,
  PrivacySettingsHost,
  StorageSettingsHost,
} from './hosts';
import { createSettingsRoutes } from './routes';

export const contributions: FeatureContributions = {
  routes: createSettingsRoutes,
  settingsSections: [
    {
      id: 'general',
      title: 'Units & Display',
      description: 'Units, week start, shortcuts and undo messages',
      Component: GeneralSettingsHost,
    },
    {
      id: 'privacy',
      title: 'Privacy & Data Lookups',
      description: 'Barcode lookups, encryption summary and data ownership',
      Component: PrivacySettingsHost,
    },
    {
      id: 'storage',
      title: 'Storage & App',
      description: 'On-device storage, persistence and Home Screen install',
      Component: StorageSettingsHost,
    },
  ],
  todayCards: [
    {
      id: 'settings.install',
      title: 'Add Castiron to your Home Screen',
      order: 10,
      Component: InstallTodayCardHost,
    },
  ],
  loadUpdateDeferral: () => import('./updateDeferral').then((mod) => mod.useWorkoutUpdateDeferral),
};

/** Shared file-download helper (`saveDownloadFile`) used by `/data` exports and `account` recovery kits. */
export { saveDownloadFile, type DownloadOutcome } from './download';

/** Lazy-loaded Diagnostics sync-attention message classifier (`B8-review.md` #5 contract test). */
export async function classifySyncAttentionMessage(message: string | null | undefined) {
  const mod = await import('./diagnostics/report');
  return mod.classifySyncAttentionMessage(message);
}
