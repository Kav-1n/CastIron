import { captureRoutes, type RouteCapture } from './support/routes';

/**
 * @shell (Q3-1): the shell, Today, More, Settings, Account, Data, About, Diagnostics and 404.
 * States beyond loaded/empty are in `shell-states.visual.ts`.
 */

const SETTINGS_SECTIONS = [
  'general',
  'privacy',
  'storage',
  'diary',
  'wellbeing',
  'training',
  'equipment',
];
const ACCOUNT_FLOWS = [
  'signup',
  'signin',
  'recover',
  'passphrase',
  'kit',
  'sessions',
  'reset',
  'delete',
  'signout',
];

const ROUTES: readonly RouteCapture[] = [
  { slug: 'today', path: '/today' },
  { slug: 'more', path: '/more', known: ['Q3-1 sync badge on its own row (/more)'] },
  { slug: 'settings', path: '/settings' },
  ...SETTINGS_SECTIONS.map((section) => ({
    slug: `settings-${section}`,
    path: `/settings/${section}`,
  })),
  { slug: 'account', path: '/account', known: ['Q3-1 sync badge on its own row (/account)'] },
  ...ACCOUNT_FLOWS.map((flow) => ({
    slug: `account-${flow}`,
    path: `/account/${flow}`,
    note: 'Signed out (the capture creates no account; see Q3-capture.md).',
  })),
  { slug: 'data', path: '/data' },
  { slug: 'about', path: '/about' },
  { slug: 'about-licenses', path: '/about/licenses' },
  { slug: 'diagnostics', path: '/diagnostics' },
  { slug: 'not-found', path: '/no-such-page', note: 'Unknown route (404).' },
];

captureRoutes('shell', ROUTES);
