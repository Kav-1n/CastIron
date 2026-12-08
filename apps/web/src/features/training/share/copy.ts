/**
 * Centralized copy for the Workout Share Card (PRD TR-11, WB-1, WB-2; `docs/task-specs/B6b-2.md` §4).
 *
 * Sentence case, calm voice, zero emoji, zero exclamation marks.
 * Listed under "Copy for content.md" in `docs/notes/B6b-2.md`.
 */
export const SHARE_CARD_COPY = {
  buttonLabel: 'Share summary card',
  brandTitle: 'Castiron',
  durationLabel: 'Duration',
  workingSetsLabel: 'Working sets',
  prsLabel: 'PRs',
  exercisesHeading: 'Exercises',
  noExercisesLabel: 'No working sets logged',
  bodyweightPrefix: 'BW',
  moreExercises: (count: number): string =>
    count === 1 ? '+1 more exercise' : `+${String(count)} more exercises`,
  setCount: (count: number): string => (count === 1 ? '1 set' : `${String(count)} sets`),
  downloadedToast: 'Summary card downloaded',
  sharedToast: 'Summary card shared',
  failedToast: 'Could not generate summary card. Try again.',
} as const;
