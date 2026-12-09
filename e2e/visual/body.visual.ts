import { captureRoutes, type RouteCapture } from './support/routes';

/**
 * @body (Q3-4): first run (`/` and `/welcome`), the six onboarding steps, Targets, the weekly check-in, Body and
 * Photos. Numbers-light and the other states are in `body-states.visual.ts`.
 */

const STEPS = ['units', 'focus', 'profile', 'goal', 'program', 'summary'];

const ROUTES: readonly RouteCapture[] = [
  {
    slug: 'root',
    path: '/',
    note: 'Redirects: to /today for a returning user (loaded), to /welcome on a first run (empty).',
  },
  { slug: 'welcome', path: '/welcome' },
  ...STEPS.map((step) => ({ slug: `onboarding-${step}`, path: `/onboarding/${step}` })),
  { slug: 'targets', path: '/targets' },
  { slug: 'check-in', path: '/check-in', note: 'Loaded: the weekly check-in due today.' },
  { slug: 'body', path: '/body' },
  { slug: 'body-photos', path: '/body/photos' },
];

captureRoutes('body', ROUTES);
