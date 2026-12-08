import { IDS, TODAY, YESTERDAY } from './support/profile';
import { captureRoutes, type RouteCapture } from './support/routes';

/**
 * @food (Q3-2): the diary, Add Food (all five tabs), the scanner, Ask AI and the food library with its editors.
 * States beyond loaded/empty are in `food-states.visual.ts`.
 */

const TABS = ['search', 'recent', 'frequent', 'mine', 'quick'];

const ROUTES: readonly RouteCapture[] = [
  { slug: 'food', path: '/food', note: `Redirects to /food/${TODAY}.` },
  { slug: 'food-day-past', path: `/food/${YESTERDAY}`, note: 'A past, complete day.' },
  ...TABS.map((tab) => ({ slug: `food-day-add-${tab}`, path: `/food/${TODAY}/add?tab=${tab}` })),
  {
    slug: 'food-day-scan',
    path: `/food/${TODAY}/scan`,
    note: 'No camera in the capture browser: the scanner shows its camera-unavailable state and manual entry.',
  },
  { slug: 'food-day-ask-ai', path: `/food/${TODAY}/ask-ai` },
  { slug: 'food-library-foods', path: '/food/library/foods' },
  { slug: 'food-library-recipes', path: '/food/library/recipes' },
  { slug: 'food-library-meals', path: '/food/library/meals' },
  {
    slug: 'food-library-foods-id',
    path: `/food/library/foods/${IDS.customFood}`,
    note: 'Empty: the id does not exist in a first run.',
  },
  {
    slug: 'food-library-recipes-id',
    path: `/food/library/recipes/${IDS.recipe}`,
    note: 'Empty: the id does not exist in a first run.',
  },
  {
    slug: 'food-library-meals-id',
    path: `/food/library/meals/${IDS.meal}`,
    note: 'Empty: the id does not exist in a first run.',
  },
  { slug: 'food-library-foods-new', path: '/food/library/foods/new' },
  { slug: 'food-library-recipes-new', path: '/food/library/recipes/new' },
  { slug: 'food-library-meals-new', path: '/food/library/meals/new' },
];

captureRoutes('food', ROUTES);
