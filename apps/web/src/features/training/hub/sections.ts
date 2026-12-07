/**
 * Ordered section descriptors for the `/train` hub (B6a deliverable 2).
 *
 * B6b appends Up next, Routines, Programs, "Choose a starter program" and the deload banner
 * here without rewriting `TrainHubPage.tsx`.
 */
import type { ComponentType } from 'react';
import type { TableRecord } from '@castiron/core/schema';

export interface TrainHubSectionContext {
  readonly activeWorkout: TableRecord<'workouts'> | null;
  readonly completedWorkouts: readonly TableRecord<'workouts'>[];
  readonly exerciseCount: number;
  readonly onStartEmpty: () => Promise<void>;
  readonly onResume: (workoutId: string) => void;
}

export interface TrainHubSectionDescriptor {
  readonly id: string;
  readonly order: number;
  /** Which desktop column this section prefers (`'left'` or `'right'`, or `'full'` for top banners). */
  readonly column: 'full' | 'left' | 'right';
  readonly Component: ComponentType<{ readonly ctx: TrainHubSectionContext }>;
}

/**
 * Sorts hub sections stably by ascending `order`.
 */
export function sortHubSections(
  sections: readonly TrainHubSectionDescriptor[],
): TrainHubSectionDescriptor[] {
  return [...sections].sort((a, b) => a.order - b.order);
}
