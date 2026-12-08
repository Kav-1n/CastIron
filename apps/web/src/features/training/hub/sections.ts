/**
 * Ordered section descriptors for the `/train` hub (B6a deliverable 2, B6b-1 deliverable 4).
 *
 * B6b-1 exports `EXTRA_HUB_SECTIONS` (Up next / Choose a starter program, Equipment notice,
 * desktop My Routines and Active Program cards). B6b-2 appends its deload banner here without
 * touching `TrainHubPage.tsx`.
 */
import type { ComponentType } from 'react';
import type { TableRecord } from '@castiron/core/schema';
import { HubDeloadBannerSection } from '../progression/DeloadBanner';
import {
  HubDesktopActiveProgramSection,
  HubDesktopRoutinesSection,
  HubUpNextSection,
} from '../programs/TrainHubProgramSections';

export interface TrainHubSectionContext {
  readonly activeWorkout: TableRecord<'workouts'> | null;
  readonly completedWorkouts: readonly TableRecord<'workouts'>[];
  readonly exerciseCount: number;
  readonly onStartEmpty: (opener?: HTMLElement | null) => void | Promise<void>;
  readonly onResume: (workoutId: string) => void;
}

export interface TrainHubSectionDescriptor {
  readonly id: string;
  readonly order: number;
  /** Which desktop column this section prefers (`'left'` or `'right'`, or `'full'` for top banners). */
  readonly column: 'full' | 'left' | 'right';
  readonly Component: ComponentType<{ readonly ctx: TrainHubSectionContext }>;
}

/** Extra hub sections contributed by B6b-1 and B6b-2 (deload banner). */
export const EXTRA_HUB_SECTIONS: readonly TrainHubSectionDescriptor[] = [
  { id: 'deload-banner', order: 5, column: 'full', Component: HubDeloadBannerSection },
  { id: 'up-next', order: 15, column: 'left', Component: HubUpNextSection },
  { id: 'desktop-routines', order: 35, column: 'left', Component: HubDesktopRoutinesSection },
  {
    id: 'desktop-active-program',
    order: 45,
    column: 'right',
    Component: HubDesktopActiveProgramSection,
  },
];

/**
 * Sorts hub sections stably by ascending `order`.
 */
export function sortHubSections(
  sections: readonly TrainHubSectionDescriptor[],
): TrainHubSectionDescriptor[] {
  return [...sections].sort((a, b) => a.order - b.order);
}
