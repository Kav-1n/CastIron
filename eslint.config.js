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

// Zod runs a `new Function('')` probe unless `jitless` is set first, which the CSP reports (ADR-0005). Only
// core/schema/zod.ts imports Zod; it sets `jitless` and re-exports `z` (B1 fix round 3).
const ZOD_MESSAGE_APPS =
  'Import z from @castiron/core/schema, never from zod: core sets Zod to jitless there, so the CSP never sees an eval probe (ADR-0005).';
const NO_ZOD = [{ name: 'zod', message: ZOD_MESSAGE_APPS }];
const NO_ZOD_SUBPATHS = [{ regex: '^zod/', message: ZOD_MESSAGE_APPS }];

// --- Web layers (ARCHITECTURE §2.1 web rows, B4a) ------------------------------------------------------

/** Relative paths not in normal form (`./..`, `/./`, `//`, `dir/..`) could dodge the layer rules below. */
const WEB_NORMAL_FORM = {
  regex: '^\\./\\.\\.(/|$)|/\\.(/|$)|//|(^|/)(?!\\.\\.?(/|$))[^/]+/\\.\\.(/|$)',
  message:
    'Write import paths in normal form (no "./..", "/./", "//" or "folder/.."), so the layer import rules apply (ARCHITECTURE §2.1).',
};

const LIB_FORBIDDEN = '(db|sync|ui|features|app|workers)';
const LIB_MESSAGE =
  'src/lib imports only @castiron/core and packages, never db, sync, ui, features, app or workers (ARCHITECTURE §2.1). Register a callback instead (e.g. db/diagnostics.ts registers the log sink).';
const LIB_RULES = [
  { regex: `^@/${LIB_FORBIDDEN}(/|$)`, message: LIB_MESSAGE },
  { regex: `^(\\.\\./)+${LIB_FORBIDDEN}(/|$)`, message: LIB_MESSAGE },
  WEB_NORMAL_FORM,
];

// Workers may reach into src only for lib/**, db/read/** and db/keys.ts (never the db write path). Packages
// (comlink, minisearch, hash-wasm, zxing-wasm, ...), `?url` assets and @castiron/core/* stay allowed.
const WORKER_ALLOWED = '(lib|db/read)(/|$)|db/keys(\\.ts)?$';
const WORKER_MESSAGE =
  'A worker may import from src only lib/**, db/read/** and db/keys.ts, never the db write path (ARCHITECTURE §2.1).';
function workerRules(depth) {
  return [
    { regex: `^@/(?!${WORKER_ALLOWED})`, message: WORKER_MESSAGE },
    { regex: `^(\\.\\./){${String(depth + 1)}}(?!${WORKER_ALLOWED})`, message: WORKER_MESSAGE },
    WEB_NORMAL_FORM,
  ];
}

// db/read/* is what workers import, so it must not pull in the write path: siblings, ../schema, ../open,
// lib, core and dexie only.
const DB_READ_MESSAGE =
  'db/read/* may import only its siblings, ../schema.ts, ../open.ts, lib, core and dexie, never the write path, because workers import it (ARCHITECTURE §2.1).';
const DB_READ_RULES = [
  { regex: '^\\.\\./(?!(schema|open)(\\.ts)?$|\\.\\./lib(/|$))', message: DB_READ_MESSAGE },
  { regex: '^@/(?!lib(/|$))', message: DB_READ_MESSAGE },
  WEB_NORMAL_FORM,
];

// Features may import only types from app/contributions.ts (the value ban is the typescript-eslint rule below).
const NO_APP_FROM_FEATURES = {
  regex: '^@/app(/(?!contributions(\\.ts)?$)|$)',
  message:
    'Features must not import from src/app, except types from "@/app/contributions" (ARCHITECTURE §2.1, §3.4).',
};
const CONTRIBUTIONS_TYPES_ONLY_PATHS = ['@/app/contributions', '@/app/contributions.ts'].map(
  (name) => ({
    name,
    allowTypeImports: true,
    message:
      'Features may import only types from app/contributions.ts (use `import type`); register contributions from the feature index instead (ARCHITECTURE §3.4).',
  }),
);

/**
 * Layer bans of one src folder (ARCHITECTURE §2.1): `@/<layer>` and relative `../<layer>` imports of the listed
 * src folders. `(\.\./)+` matches any climb, so a file at any depth is covered.
 */
function layerBans(folders, message) {
  const names = `(${folders.join('|')})`;
  return [
    { regex: `^@/${names}(/|$)`, message },
    { regex: `^(\\.\\./)+${names}(/|$)`, message },
    WEB_NORMAL_FORM,
  ];
}

// ui/ imports only lib, core and its packages (react-aria-components, lucide-react, uplot).
const UI_RULES = layerBans(
  ['db', 'sync', 'features', 'app', 'workers'],
  'src/ui imports only lib, @castiron/core and its UI packages, never db, sync, features, app or workers (ARCHITECTURE §2.1). Pass data in through props.',
);
// db/ imports only lib, core, dexie and dexie-react-hooks.
const DB_RULES = layerBans(
  ['ui', 'sync', 'features', 'app', 'workers'],
  'src/db imports only lib, @castiron/core, dexie and dexie-react-hooks, never ui, sync, features, app or workers (ARCHITECTURE §2.1).',
);
// sync/ imports db, lib and core; workers only as types (the typescript-eslint rule below).
const SYNC_RULES = layerBans(
  ['ui', 'features', 'app'],
  'src/sync imports only db, lib and @castiron/core, never ui, features or app (ARCHITECTURE §2.1).',
);
// Features use db and sync only through their public entries (§5), and never a worker module's values. The relative
// bans cover files the per-depth escape rule misses (directly in features/, or deeper than its blocks), and the
// normal form stops "./.." and "@/lib/.." paths from dodging every feature rule (B4a re-review 1, new issue 1).
const FEATURE_LAYER_RULES = [
  {
    regex: '^(@/|(\\.\\./)+)(db|sync)/',
    message:
      'Features import db and sync only through their public entries ("@/db", "@/sync"), never their internals (ARCHITECTURE §2.1, §5).',
  },
  {
    regex: '^(\\.\\./)+app(/|$)',
    message:
      'Features must not import from src/app, except types from "@/app/contributions" (ARCHITECTURE §2.1, §3.4).',
  },
  WEB_NORMAL_FORM,
];
// Worker tests may seed data through db (the write path included), but keep the other worker layer bans.
const WORKER_TEST_RULES = layerBans(
  ['ui', 'sync', 'features', 'app'],
  'Worker tests may import db to seed test data, never ui, sync, features or app (ARCHITECTURE §2.1).',
);
const WORKERS_TYPES_ONLY_MESSAGE =
  'Import only types from src/workers (use `import type`); spawn workers through their public entry (ARCHITECTURE §2.1).';
const WORKERS_TYPES_ONLY = [
  { regex: '^@/workers(/|$)', allowTypeImports: true, message: WORKERS_TYPES_ONLY_MESSAGE },
  { regex: '^(\\.\\./)+workers(/|$)', allowTypeImports: true, message: WORKERS_TYPES_ONLY_MESSAGE },
];
const SYNC_TYPE_RULES = ['error', { patterns: WORKERS_TYPES_ONLY }];
const FEATURE_TYPE_RULES = [
  'error',
  { paths: CONTRIBUTIONS_TYPES_ONLY_PATHS, patterns: WORKERS_TYPES_ONLY },
];

/** Builds the web `no-restricted-imports` options for one kind of file. */
function webImportRules({
  allowDexie = false,
  featureEscapeDepth = null,
  extraPatterns = [],
} = {}) {
  const patterns = [
    ...NO_SERVER_FROM_WEB,
    NO_FEATURE_INTERNALS,
    ...NO_ZOD_SUBPATHS,
    ...extraPatterns,
  ];
  if (featureEscapeDepth !== null) {
    // Inside src/features/<area>/..., relative imports may not leave the area folder. Cross-area and
    // shared imports use the "@/" alias, which the NO_FEATURE_INTERNALS rule then constrains to index files.
    patterns.push({
      regex: `^(\\.\\./){${String(featureEscapeDepth + 1)},}`,
      message:
        'A feature must not reach outside its own folder with a relative import. Use "@/ui", "@/db", "@/lib" or "@/features/<other>" (index only).',
    });
  }
  return ['error', { paths: [...(allowDexie ? [] : [NO_DEXIE]), ...NO_ZOD], patterns }];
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
          '@castiron/core must not use Node APIs (ADR-0002). Web Crypto is a global, not an import.',
      })),
      {
        name: 'fast-check',
        message: 'fast-check is test tooling: only core tests and core/testing may import it (B1).',
      },
      {
        name: 'zod',
        message:
          'Import z from core/schema/zod.ts, never from zod: it sets Zod to jitless before any schema is built, for the CSP (ADR-0005).',
      },
    ],
    patterns: [
      { group: ['node:*'], message: '@castiron/core must not use Node APIs (ADR-0002).' },
      {
        regex: '^zod/',
        message: 'Import z from core/schema/zod.ts, never from a zod subpath (ADR-0005 CSP).',
      },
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

// ARCHITECTURE §2.1: which core module may import which. Core modules import each other with relative paths.
const CORE_MODULES = [
  'units',
  'schema',
  'sync',
  'nutrition',
  'training',
  'body',
  'text',
  'testing',
];

/**
 * Builds the `no-restricted-imports` options for one core module: the CORE_IMPORT_RULES bans, plus
 * - every bare specifier except `allowedBare` (this also bans `@castiron/core/*`; core imports itself relatively);
 * - relative imports into the core modules not in `allowedModules`;
 * - for `allowedFiles` (`'<module>/<file>.ts'`): relative imports into that module other than those files;
 * - relative paths not in normal form (`./..`, `/./`, `//`, `dir/..`), which could dodge the rules above;
 * - relative paths through a `src/` or `packages/` folder, and any that climb out of `packages/core/src`: more
 *   than `depth + 1` leading `../` for a file `depth` folders below its module folder.
 * `testing/` holds the fast-check arbitraries: only tests and `testing/` itself may import it.
 */
function coreImportRules({ module, allowedBare, allowedModules, allowedFiles = [], depth }) {
  const [, base] = CORE_IMPORT_RULES;
  const escape = '(\\.\\./)+';
  const reEscape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  // Modules reachable only through single files: banned as a whole, then the files are carved out below.
  const fileModules = [...new Set(allowedFiles.map((file) => file.split('/')[0]))];
  const forbidden = CORE_MODULES.filter(
    (name) => name !== module && !allowedModules.includes(name) && !fileModules.includes(name),
  );
  const bare = allowedBare.map((name) => `${reEscape(name)}(/|$)`);
  const allowedCore = [
    ...allowedModules.map((name) => `core/${name}`),
    ...allowedFiles.map((file) => `core/${file}`),
  ];
  const patterns = [
    ...base.patterns,
    {
      regex: bare.length === 0 ? '^[^./]' : `^(?!(${bare.join('|')}))[^./]`,
      message:
        allowedBare.length === 0
          ? `core/${module} imports no packages (ARCHITECTURE §2.1).`
          : `core/${module} may import only ${allowedBare.join(', ')} from outside core (ARCHITECTURE §2.1).`,
    },
    {
      regex: '^\\./\\.\\.(/|$)|/\\.(/|$)|//|(^|/)(?!\\.\\.?(/|$))[^/]+/\\.\\.(/|$)',
      message:
        'Write relative imports in normal form (no "./..", "/./", "//" or "folder/.."), so the core import rules apply (ARCHITECTURE §2.1).',
    },
    {
      regex: '^\\.\\.?/(.*/)?(src|packages)(/|$)',
      message:
        'Import a core module by its path inside packages/core/src, never through "src/" or "packages/" (ARCHITECTURE §2.1).',
    },
    {
      regex: `^(\\.\\./){${String(depth + 2)},}`,
      message: 'No relative import may leave packages/core/src (ARCHITECTURE §2.1).',
    },
  ];
  if (forbidden.length > 0) {
    patterns.push({
      regex: `^${escape}(${forbidden.join('|')})(/|$)`,
      message: `core/${module} may import only ${allowedCore.length === 0 ? 'its own files' : allowedCore.join(', ')} from core (ARCHITECTURE §2.1).`,
    });
  }
  for (const name of fileModules) {
    const files = allowedFiles
      .filter((file) => file.startsWith(`${name}/`))
      .map((file) => reEscape(file.slice(name.length + 1)));
    patterns.push({
      regex: `^${escape}${name}(/(?!(${files.join('|')})$)|$)`,
      message: `core/${module} may import only ${allowedCore.join(', ')} from core (ARCHITECTURE §2.1).`,
    });
  }
  if (module === 'units') {
    // "core/units imports nothing": no relative import may leave the folder.
    patterns.push({
      regex: `^${escape}`,
      message: 'core/units imports nothing (ARCHITECTURE §2.1).',
    });
  }
  return [
    'error',
    { paths: base.paths.filter((path) => !allowedBare.includes(path.name)), patterns },
  ];
}

/**
 * Folder levels below a module folder that get their own block: ESLint globs do not cross "/", and the climb-out
 * rule depends on the depth. A deeper file keeps the depth-0 (strictest) rules of the module's catch-all block.
 */
const CORE_DEPTHS = 6;

/** The `no-restricted-imports` blocks for files matching `glob(depth)`: a depth-0 catch-all, then one per depth. */
function coreBlocks(catchAll, glob, rules) {
  return [
    {
      files: [catchAll],
      rules: { 'no-restricted-imports': coreImportRules({ ...rules, depth: 0 }) },
    },
    ...Array.from({ length: CORE_DEPTHS + 1 }, (_, depth) => ({
      files: glob(depth),
      rules: { 'no-restricted-imports': coreImportRules({ ...rules, depth }) },
    })),
  ];
}

const CORE_SRC = 'packages/core/src';
const CORE_MODULE_RULES = [
  { module: 'units', allowedBare: [], allowedModules: [] },
  { module: 'schema', allowedBare: [], allowedModules: ['units'] },
  { module: 'sync', allowedBare: [], allowedModules: ['schema', 'units'] },
  { module: 'nutrition', allowedBare: [], allowedModules: ['schema', 'units', 'body'] },
  { module: 'training', allowedBare: [], allowedModules: ['schema', 'units'] },
  { module: 'body', allowedBare: [], allowedModules: ['schema', 'units'] },
  {
    module: 'text',
    allowedBare: [],
    allowedModules: ['units'],
    allowedFiles: ['schema/common.ts', 'schema/zod.ts'],
  },
];

// --- HTML / DOM injection bans (ARCHITECTURE §13 Threat 4, Q2-1) ---------------------------------------

const DOM_SINK_BANS_EXCEPT_INNER_HTML = [
  {
    selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
    message:
      'Never use dangerouslySetInnerHTML: render untrusted text as plain React nodes (ARCHITECTURE §13).',
  },
  {
    selector:
      'AssignmentExpression[left.type="MemberExpression"]:matches([left.property.name="outerHTML"], [left.property.value="outerHTML"])',
    message: 'Never assign outerHTML (ARCHITECTURE §13).',
  },
  {
    selector:
      'CallExpression[callee.type="MemberExpression"]:matches([callee.property.name="insertAdjacentHTML"], [callee.property.value="insertAdjacentHTML"])',
    message: 'Never call insertAdjacentHTML (ARCHITECTURE §13).',
  },
  {
    selector:
      'CallExpression[callee.type="MemberExpression"][callee.object.name="document"]:matches([callee.property.name=/^write(ln)?$/], [callee.property.value=/^write(ln)?$/])',
    message: 'Never call document.write or document.writeln (ARCHITECTURE §13).',
  },
  {
    selector:
      'CallExpression[callee.type="MemberExpression"][callee.object.property.name="document"]:matches([callee.property.name=/^write(ln)?$/], [callee.property.value=/^write(ln)?$/])',
    message: 'Never call document.write or document.writeln (ARCHITECTURE §13).',
  },
];

// --- Plain React.lazy ban (K36, K57) --------------------------------------------------------------------

// A plain `React.lazy` import has no unload guard: WebKit cancels a chunk download when the page navigates away, the
// import rejects, and the error boundary and the console guard report a failure that is only the page leaving. Use
// `retryableLazy` (a boundary with "Try again" above) or `quietChunk` from `lib/quietLazy.ts` instead.
const PLAIN_LAZY_MESSAGE =
  'Do not use React.lazy directly: use retryableLazy (an error boundary with "Try again" above it) or pass the loader through quietChunk, both from "@/lib/quietLazy", so a download cancelled by navigation is not reported (K36, K57). A call that already passes a quietChunk loader may carry an eslint-disable comment that says so.';
const PLAIN_LAZY_BANS = [
  {
    selector: 'ImportDeclaration[source.value="react"] > ImportSpecifier[imported.name="lazy"]',
    message: PLAIN_LAZY_MESSAGE,
  },
  {
    selector:
      'CallExpression[callee.type="MemberExpression"][callee.object.name="React"][callee.property.name="lazy"]',
    message: PLAIN_LAZY_MESSAGE,
  },
];

const DOM_SINK_BANS = [
  ...DOM_SINK_BANS_EXCEPT_INNER_HTML,
  {
    selector:
      'AssignmentExpression[left.type="MemberExpression"]:matches([left.property.name="innerHTML"], [left.property.value="innerHTML"])',
    message: 'Never assign innerHTML (ARCHITECTURE §13).',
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
    // Screenshots and reviewers' probe scripts (gitignored).
    '**/.shots/**',
  ]),

  // Plain JS (config files, scripts): recommended rules, Node globals, no type information.
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: { 'no-eval': 'error' },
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
      'no-eval': 'error',
      // Numbers and booleans in template strings are fine and read better than String() noise.
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
    },
  },

  // App and package source: ban dangerouslySetInnerHTML, innerHTML/outerHTML assignment,
  // insertAdjacentHTML, and document.write / document.writeln (ARCHITECTURE §13, Q2-1).
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...DOM_SINK_BANS] },
  },
  {
    // Named jsdom unit tests that reset/seed fixture DOM with `.innerHTML =`; all other sink bans stay active.
    files: ['apps/web/src/lib/theme.test.ts', 'apps/web/src/ui/focusRestore.test.ts'],
    rules: { 'no-restricted-syntax': ['error', ...DOM_SINK_BANS_EXCEPT_INNER_HTML] },
  },

  {
    // Web app source: plain `React.lazy` is banned (K57); lib/quietLazy.ts is the one place that wraps it, and tests may
    // use it. Repeats the DOM sink bans, since a later block replaces an earlier block's options.
    files: [`${WEB_SRC}/**/*.{ts,tsx}`],
    ignores: [
      `${WEB_SRC}/lib/quietLazy.ts`,
      `${WEB_SRC}/**/*.test.{ts,tsx}`,
      `${WEB_SRC}/**/test/**`,
    ],
    rules: { 'no-restricted-syntax': ['error', ...DOM_SINK_BANS, ...PLAIN_LAZY_BANS] },
  },

  // Apps: no direct Zod import (the web and server blocks below repeat this ban, since they replace the options).
  {
    files: ['apps/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { paths: NO_ZOD, patterns: NO_ZOD_SUBPATHS }] },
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
    files: [`${WEB_SRC}/ui/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ extraPatterns: UI_RULES }) },
  },
  {
    files: [`${WEB_SRC}/db/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({ allowDexie: true, extraPatterns: DB_RULES }),
    },
  },
  {
    files: [`${WEB_SRC}/sync/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({ allowDexie: true, extraPatterns: SYNC_RULES }),
      '@typescript-eslint/no-restricted-imports': SYNC_TYPE_RULES,
    },
  },
  {
    // DB_READ_RULES already ban every `@/` path but lib and every `../` path but schema, open and ../lib, so they
    // include the db layer bans.
    files: [`${WEB_SRC}/db/read/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({ allowDexie: true, extraPatterns: DB_READ_RULES }),
    },
  },
  {
    files: [`${WEB_SRC}/lib/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ extraPatterns: LIB_RULES }) },
  },
  // Workers: one block per folder depth, because the relative climb to src depends on it. A deeper file keeps
  // the depth-0 (strictest) rules of the catch-all block.
  {
    files: [`${WEB_SRC}/workers/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ extraPatterns: workerRules(0) }) },
  },
  ...Array.from({ length: 7 }, (_, depth) => ({
    files: [`${WEB_SRC}/workers/${'*/'.repeat(depth)}*.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ extraPatterns: workerRules(depth) }) },
  })),
  // Tests of the read helpers and workers may seed data through the write path (their folder's layer bans stay).
  {
    files: [`${WEB_SRC}/db/read/**/*.test.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({ allowDexie: true, extraPatterns: DB_RULES }),
    },
  },
  {
    files: [`${WEB_SRC}/workers/**/*.test.{ts,tsx}`],
    rules: { 'no-restricted-imports': webImportRules({ extraPatterns: WORKER_TEST_RULES }) },
  },
  // Features: no relative imports out of the area folder. One block per folder depth (eslint globs do not
  // cross "/"), because a later block replaces an earlier block's options for the same rule.
  {
    files: [`${WEB_SRC}/features/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({
        extraPatterns: [NO_APP_FROM_FEATURES, ...FEATURE_LAYER_RULES],
      }),
      '@typescript-eslint/no-restricted-imports': FEATURE_TYPE_RULES,
    },
  },
  ...Array.from({ length: 7 }, (_, depth) => ({
    files: [`${WEB_SRC}/features/*/${'*/'.repeat(depth)}*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': webImportRules({
        featureEscapeDepth: depth,
        extraPatterns: [NO_APP_FROM_FEATURES, ...FEATURE_LAYER_RULES],
      }),
    },
  })),

  // Core: pure.
  {
    files: ['packages/core/**/*.ts'],
    rules: { 'no-restricted-imports': CORE_IMPORT_RULES },
  },
  // Core modules: ARCHITECTURE §2.1. A later block replaces an earlier block's options, so each block
  // carries the full CORE_IMPORT_RULES bans.
  ...CORE_MODULE_RULES.flatMap((rules) =>
    coreBlocks(
      `${CORE_SRC}/${rules.module}/**/*.ts`,
      (depth) => [`${CORE_SRC}/${rules.module}/${'*/'.repeat(depth)}*.ts`],
      rules,
    ),
  ),
  // Core's tests and test support may use the test tooling and any core module, but nothing else changes.
  ...coreBlocks(
    `${CORE_SRC}/**/*.test.ts`,
    (depth) => [
      `${CORE_SRC}/*/${'*/'.repeat(depth)}*.test.ts`,
      `${CORE_SRC}/testing/${'*/'.repeat(depth)}*.ts`,
    ],
    {
      module: 'testing',
      allowedBare: ['vitest', 'fast-check'],
      allowedModules: CORE_MODULES,
    },
  ),
  {
    // The one core file that imports Zod: it sets `jitless` before any schema exists (ADR-0005 CSP).
    files: [`${CORE_SRC}/schema/zod.ts`],
    rules: {
      'no-restricted-imports': coreImportRules({
        module: 'schema',
        allowedBare: ['zod'],
        allowedModules: [],
        depth: 0,
      }),
    },
  },
  {
    // The import-rule test drives ESLint itself, and imports nothing from core.
    files: [`${CORE_SRC}/testing/import-rules.test.ts`],
    rules: {
      'no-restricted-imports': coreImportRules({
        module: 'testing',
        allowedBare: ['vitest', 'eslint'],
        allowedModules: [],
        depth: 0,
      }),
    },
  },
  {
    // The sideEffects test reads core's own package.json: it may climb one folder above src, nothing else changes.
    files: [`${CORE_SRC}/schema/side-effects.test.ts`],
    rules: {
      'no-restricted-imports': coreImportRules({
        module: 'testing',
        allowedBare: ['vitest'],
        allowedModules: [],
        depth: 1,
      }),
    },
  },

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
          paths: NO_ZOD,
          patterns: [
            {
              group: ['@castiron/web', '@castiron/web/**'],
              message: 'apps/server must not import apps/web.',
            },
            { regex: '(^|/)apps/web(/|$)', message: 'apps/server must not import apps/web.' },
            ...NO_ZOD_SUBPATHS,
          ],
        },
      ],
    },
  },
);
