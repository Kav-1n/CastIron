import { BENCH, IDS } from './support/profile';
import { captureRoutes, type RouteCapture } from './support/routes';

/**
 * @train (Q3-3): the Train hub, past workouts, history, routines, programs, the exercise library and Progress.
 * The active logger, sheets and other states are in `train-states.visual.ts`.
 */

const ROUTES: readonly RouteCapture[] = [
  { slug: 'train', path: '/train' },
  {
    slug: 'train-workout-past',
    path: `/train/workout/${IDS.lastWorkout}`,
    note: 'A completed workout (Lower B, Friday). Empty: the id does not exist in a first run ("Workout not found", which has no h1).',
    ready: 'h1:visible, h2:visible',
  },
  { slug: 'train-history', path: '/train/history' },
  { slug: 'train-routines', path: '/train/routines' },
  {
    slug: 'train-routines-id',
    path: `/train/routines/${IDS.routines[0]}`,
    note: 'The routine editor (Upper A). Empty: the id does not exist in a first run.',
    known: ['Q3-3 routine editor slot name at 390'],
  },
  { slug: 'train-routines-new', path: '/train/routines/new' },
  { slug: 'train-programs', path: '/train/programs', known: ['Q3-3 /train/programs page header'] },
  {
    slug: 'train-programs-id',
    path: `/train/programs/${IDS.program}`,
    note: 'The active program. Empty: the id does not exist in a first run ("Program not found", which has no h1).',
    ready: 'h1:visible, h2:visible',
  },
  {
    slug: 'train-programs-new',
    path: '/train/programs/new?template=upperLower4',
    note: 'Creating a program from the Upper/Lower template.',
  },
  { slug: 'train-exercises', path: '/train/exercises' },
  {
    slug: 'train-exercises-id',
    path: `/train/exercises/${BENCH}`,
    known: [
      'Q3-3 exercise detail title repeated (header and hero)',
      'Q3-3 ExerciseDetailView fact labels',
    ],
  },
  {
    slug: 'train-exercises-new',
    path: '/train/exercises/new',
    known: ['Q3-3 /train/exercises/new CustomExerciseEditor'],
  },
  { slug: 'progress', path: '/progress' },
  { slug: 'progress-strength', path: '/progress/strength' },
  { slug: 'progress-exercise-id', path: `/progress/exercise/${encodeURIComponent(BENCH)}` },
  { slug: 'progress-volume', path: '/progress/volume' },
  { slug: 'progress-nutrition', path: '/progress/nutrition' },
];

captureRoutes('train', ROUTES);
