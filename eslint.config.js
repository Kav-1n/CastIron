import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import { builtinModules } from 'node:module';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

// eslint-plugin-jsx-a11y is intentionally absent: its latest release (6.10.2) peers on ESLint <= 9 and this
// repo is on ESLint 10 (ADR-0002 §3 allows this). Accessibility is covered by axe in the Playwright suite
// and by React Aria Components. Add the plugin once it supports ESLint 10.

const TS_FILES = ['**/*.{ts,tsx}'];
const WEB_SRC = 'apps/web/src';

// --- Architecture boundaries (ADR-0002 §1 "Dependency rules") -----------------------------------------

const NO_SERVER_FROM_WEB = [
  {
    group: ['@castiron/server', '@castiron/server/**'],
    message:
      'apps/web must never import apps/server (ADR-0002). Share code through @castiron/core.',
  },
  {
    regex: '(^|/)apps/server(/|$)',
    message:
      'apps/web must never import apps/server (ADR-0002). Share code through @castiron/core.',
  },
];

const NO_FEATURE_INTERNALS = {
  regex: '(^|/)features/[^/]+/(?!index(\\.tsx?)?$).+',
  message:
    'Import another feature only through its index.ts (e.g. "@/features/training"), never its internals (ADR-0002).',
};

const NO_DEXIE = {
  name: 'dexie',
  message:
    'Only src/db/ and src/sync/ may import dexie. Read data with useLiveQuery from dexie-react-hooks via a db/ repository (ADR-0002).',
};

/** Builds the web `no-restricted-imports` options for one kind of file. */
function webImportRules({ allowDexie = false, featureEscapeDepth = null } = {}) {
  const patterns = [...NO_SERVER_FROM_WEB, NO_FEATURE_INTERNALS];
  if (featureEscapeDepth !== null) {
    // Inside src/features/<area>/..., relative imports may not leave the area folder. Cross-area and
    // shared imports use the "@/" alias, which the NO_FEATURE_INTERNALS rule then constrains to index files.
    patterns.push({
      regex: `^(\\.\\./){${String(featureEscapeDepth + 1)},}`,
      message:
        'A feature must not reach outside its own folder with a relative import. Use "@/ui", "@/db", "@/lib" or "@/features/<other>" (index only).',
    });
  }
  return ['error', { paths: allowDexie ? [] : [NO_DEXIE], patterns }];
}

const NODE_BUILTINS = builtinModules.flatMap((name) => [name, `node:${name}`]);
const CORE_IMPORT_RULES = [
  'error',
  {
    paths: [
      ...['react', 'react-dom', 'dexie', 'dexie-react-hooks', 'hono'].map((name) => ({
        name,
        message:
          '@castiron/core is pure TypeScript: no UI, storage or server frameworks (ADR-0002).',
      })),
      ...NODE_BUILTINS.map((name) => ({
        name,
        message:
          '@castiron/core must not use Node APIs (ADR-0002). Only crypto.randomUUID/getRandomValues are allowed.',
      })),
    ],
    patterns: [
      { group: ['node:*'], message: '@castiron/core must not use Node APIs (ADR-0002).' },
      {
        group: ['@castiron/web', '@castiron/web/**', '@castiron/server', '@castiron/server/**'],
        message: '@castiron/core is a leaf package; apps depend on it, never the reverse.',
      },
      {
        regex: '(^|/)apps/(web|server)(/|$)',
        message: '@castiron/core must not import from apps/.',
      },
    ],
  },
];

export default defineConfig(
  globalIgnores([
    '**/node_modules/**',
    '**/dist/**',
    '**/coverage/**',
    '**/.wrangler/**',
    '**/playwright-report/**',
    '**/test-results/**',
    'apps/web/dev-dist/**',
    'apps/web/public/**',
  ]),

  // Plain JS (config files, scripts): recommended rules, Node globals, no type information.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // All TypeScript: strict, type-checked.
  {
    files: TS_FILES,
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        // Several tsconfigs per package (DOM vs service worker vs Workers vs Node), so list them all.
        project: [
          './tsconfig.json',
          './e2e/tsconfig.json',
          './apps/*/tsconfig*.json',
          './packages/*/tsconfig*.json',
          './tools/*/tsconfig*.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Numbers and booleans in template strings are fine and read better than String() noise.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
    },
  },

  // Web app: browser globals, React hooks rules, import boundaries.
  {
    files: [`${WEB_SRC}/**/*.{ts,tsx}`],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: { 'no-restricted-imports': webImportRules() },
  },
  {
    // The service worker has worker globals, not window.
    files: [`${WEB_SRC}/sw.ts`],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: [`${WEB_SRC}/db/**/*.{ts,tsx}`, `${WEB_SRC}/sync/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ allowDexie: true }) },
  },
  // Features: no relative imports out of the area folder. One block per folder depth (eslint globs do not
  // cross "/"), because a later block replaces an earlier block's options for the same rule.
  ...Array.from({ length: 7 }, (_, depth) => ({
    files: [`${WEB_SRC}/features/*/${'*/'.repeat(depth)}*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ featureEscapeDepth: depth }) },
  })),

  // Core: pure.
  {
    files: ['packages/core/**/*.ts'],
    rules: { 'no-restricted-imports': CORE_IMPORT_RULES },
  },
  // Core's test files may use the test tooling, but nothing else changes.

  // Server and tooling run on Node.
  {
    files: ['apps/server/**/*.ts', 'tools/**/*.ts', 'scripts/**/*.ts', 'e2e/**/*.ts', '*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/server/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@castiron/web', '@castiron/web/**'],
              message: 'apps/server must not import apps/web.',
            },
            { regex: '(^|/)apps/web(/|$)', message: 'apps/server must not import apps/web.' },
          ],
        },
      ],
    },
  },
);
