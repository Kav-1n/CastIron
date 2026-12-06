// @vitest-environment node
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Drives the repo's real eslint.config.js for the web rows of ARCHITECTURE §2.1 (B4a deliverable 13). Only the
 * two import rules run, with type-aware parsing off, because the probe files do not exist on disk (a type-aware
 * parse of a missing file is a fatal error, which would otherwise read as "no restricted import").
 *
 * The vitest workspace runs from the repo root, so the file paths below are relative to it (as in core's
 * import-rules test).
 */
const RULES = new Set(['no-restricted-imports', '@typescript-eslint/no-restricted-imports']);
const eslint = new ESLint({
  ruleFilter: ({ ruleId }) => RULES.has(ruleId),
  overrideConfig: {
    languageOptions: { parserOptions: { project: false, projectService: false } },
  },
});

/** The import-rule messages for `code` linted as if it were at `filePath` (relative to the repo root). */
async function restricted(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(`${code}\nexport {};\n`, { filePath });
  expect(result, `ESLint returned no result for ${filePath}`).toBeDefined();
  const messages = result?.messages ?? [];
  expect(
    messages.filter((message) => message.fatal === true).map((message) => message.message),
    `fatal parse error for ${code} in ${filePath}`,
  ).toEqual([]);
  return messages
    .filter((message) => message.ruleId !== null && RULES.has(message.ruleId))
    .map((message) => message.message);
}

const WORKER = 'apps/web/src/workers/search.worker.ts';
const NESTED_WORKER = 'apps/web/src/workers/search/index.ts';
const FEATURE = 'apps/web/src/features/nutrition/Diary.tsx';
const DEEP_FEATURE = 'apps/web/src/features/nutrition/diary/Row.tsx';
const LIB = 'apps/web/src/lib/format.ts';
const DB_READ = 'apps/web/src/db/read/catalog.ts';
const DB_READ_TEST = 'apps/web/src/db/read/catalog.test.ts';
const UI = 'apps/web/src/ui/probe.tsx';
const DEEP_UI = 'apps/web/src/ui/chart/probe.tsx';
const DB = 'apps/web/src/db/probe.ts';
const DEEP_DB = 'apps/web/src/db/derived/probe.ts';
const SYNC = 'apps/web/src/sync/probe.ts';
const ROOT_FEATURE = 'apps/web/src/features/probe.ts';
const VERY_DEEP_FEATURE = 'apps/web/src/features/a/b/c/d/e/f/g/h/probe.ts';
const WORKER_TEST = 'apps/web/src/workers/search.worker.test.ts';

const CASES: { file: string; code: string; banned: boolean }[] = [
  // dexie: only db/ and sync/.
  { file: FEATURE, code: "import Dexie from 'dexie';", banned: true },
  { file: DEEP_FEATURE, code: "import Dexie from 'dexie';", banned: true },
  { file: WORKER, code: "import Dexie from 'dexie';", banned: true },
  { file: LIB, code: "import Dexie from 'dexie';", banned: true },
  { file: 'apps/web/src/ui/Button.tsx', code: "import Dexie from 'dexie';", banned: true },
  { file: 'apps/web/src/db/write.ts', code: "import Dexie from 'dexie';", banned: false },
  { file: 'apps/web/src/sync/engine.ts', code: "import Dexie from 'dexie';", banned: false },

  // Workers: lib/**, db/read/**, db/keys.ts, core and packages only.
  { file: WORKER, code: "import { putRecord } from '@/db/write';", banned: true },
  { file: WORKER, code: "import { putRecord } from '../db/write.ts';", banned: true },
  { file: WORKER, code: "import { putRecord } from '@/db';", banned: true },
  { file: WORKER, code: "import { getDb } from '../db/open.ts';", banned: true },
  { file: WORKER, code: "import { x } from '../db/read/../write.ts';", banned: true },
  { file: WORKER, code: "import { x } from '@/lib/../db/write';", banned: true },
  { file: WORKER, code: "import { x } from './../db/write.ts';", banned: true },
  { file: WORKER, code: "import { x } from '@/features/nutrition';", banned: true },
  { file: WORKER, code: "import { x } from '@/ui';", banned: true },
  { file: WORKER, code: "import { x } from '@/sync';", banned: true },
  { file: NESTED_WORKER, code: "import { x } from '../../db/write.ts';", banned: true },
  { file: NESTED_WORKER, code: "import { x } from '../../../package.json';", banned: true },
  { file: WORKER, code: "import * as Comlink from 'comlink';", banned: false },
  { file: WORKER, code: "import MiniSearch from 'minisearch';", banned: false },
  { file: WORKER, code: "import { argon2id } from 'hash-wasm';", banned: false },
  { file: WORKER, code: "import { readBarcodes } from 'zxing-wasm/reader';", banned: false },
  {
    file: WORKER,
    code: "import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';",
    banned: false,
  },
  { file: WORKER, code: "import { log } from '@/lib/log';", banned: false },
  { file: WORKER, code: "import { log } from '../lib/log.ts';", banned: false },
  { file: WORKER, code: "import { listFoods } from '@/db/read/foods';", banned: false },
  { file: WORKER, code: "import { listFoods } from '../db/read/foods.ts';", banned: false },
  { file: WORKER, code: "import { k } from '@/db/keys';", banned: false },
  { file: WORKER, code: "import { k } from '../db/keys.ts';", banned: false },
  { file: WORKER, code: "import { normalize } from '@castiron/core/text';", banned: false },
  { file: WORKER, code: "import { helper } from './helper.ts';", banned: false },
  { file: NESTED_WORKER, code: "import { log } from '../../lib/log.ts';", banned: false },
  { file: NESTED_WORKER, code: "import { helper } from '../shared.ts';", banned: false },

  // Features: types only from app/contributions.ts, nothing else from app/.
  {
    file: FEATURE,
    code: "import { registerContribution } from '@/app/contributions';",
    banned: true,
  },
  { file: FEATURE, code: "import { contributions } from '@/app/contributions.ts';", banned: true },
  {
    file: DEEP_FEATURE,
    code: "import { contributions } from '@/app/contributions';",
    banned: true,
  },
  { file: FEATURE, code: "import { boot } from '@/app/boot';", banned: true },
  { file: FEATURE, code: "import { Shell } from '@/app/Shell';", banned: true },
  { file: DEEP_FEATURE, code: "import { router } from '@/app/router';", banned: true },
  {
    file: FEATURE,
    code: "import type { Contribution } from '@/app/contributions';",
    banned: false,
  },
  {
    file: DEEP_FEATURE,
    code: "import type { Contribution } from '@/app/contributions.ts';",
    banned: false,
  },
  { file: FEATURE, code: "import { putRecord } from '@/db';", banned: false },

  // lib never imports db, sync, ui, features, app or workers.
  { file: LIB, code: "import { getDb } from '@/db';", banned: true },
  { file: LIB, code: "import { getDb } from '../db/open.ts';", banned: true },
  { file: LIB, code: "import { x } from '@/sync';", banned: true },
  { file: LIB, code: "import { x } from '@/ui';", banned: true },
  { file: LIB, code: "import { x } from '@/features/nutrition';", banned: true },
  { file: LIB, code: "import { x } from '@/app/boot';", banned: true },
  { file: LIB, code: "import { x } from '../workers/search.worker.ts';", banned: true },
  { file: LIB, code: "import { x } from './../db/open.ts';", banned: true },
  { file: LIB, code: "import { kgToLb } from '@castiron/core/units';", banned: false },
  { file: LIB, code: "import { log } from './log.ts';", banned: false },

  // db/read never reaches the write path, because workers import it.
  { file: DB_READ, code: "import { putRecord } from '../write.ts';", banned: true },
  { file: DB_READ, code: "import { x } from '../index.ts';", banned: true },
  { file: DB_READ, code: "import { x } from '@/db/write';", banned: true },
  { file: DB_READ, code: "import { x } from '../housekeeping.ts';", banned: true },
  { file: DB_READ, code: "import { x } from './../write.ts';", banned: true },
  { file: DB_READ, code: "import { getDb } from '../open.ts';", banned: false },
  { file: DB_READ, code: "import type { CastironDb } from '../schema.ts';", banned: false },
  { file: DB_READ, code: "import { listAll } from './records.ts';", banned: false },
  { file: DB_READ, code: "import { log } from '../../lib/log.ts';", banned: false },
  { file: DB_READ, code: "import Dexie from 'dexie';", banned: false },

  // ui imports only lib, core and its packages (B4a review issue 4; the first two are the reviewer's probes).
  { file: UI, code: "import { put } from '@/db';", banned: true },
  { file: UI, code: "import { router } from '@/app/router';", banned: true },
  { file: UI, code: "import { x } from '@/sync';", banned: true },
  { file: UI, code: "import { x } from '@/features/nutrition';", banned: true },
  { file: UI, code: "import { x } from '@/workers/search.worker';", banned: true },
  { file: UI, code: "import { getDb } from '../db/open.ts';", banned: true },
  { file: DEEP_UI, code: "import { x } from '../../sync/index.ts';", banned: true },
  { file: UI, code: "import { log } from '@/lib/log';", banned: false },
  { file: UI, code: "import { log } from '../lib/log.ts';", banned: false },
  { file: UI, code: "import { Button } from 'react-aria-components';", banned: false },
  { file: UI, code: "import { Plus } from 'lucide-react';", banned: false },
  { file: UI, code: "import { kgToLb } from '@castiron/core/units';", banned: false },
  { file: DEEP_UI, code: "import { Icon } from '../Icon.tsx';", banned: false },

  // db imports only lib, core and dexie.
  { file: DB, code: "import { Button } from '@/ui/Button';", banned: true },
  { file: DB, code: "import { x } from '@/sync';", banned: true },
  { file: DB, code: "import { x } from '@/features/nutrition';", banned: true },
  { file: DB, code: "import { x } from '@/app/boot';", banned: true },
  { file: DB, code: "import { x } from '@/workers/search.worker';", banned: true },
  { file: DB, code: "import { x } from '../sync/engine.ts';", banned: true },
  { file: DEEP_DB, code: "import { x } from '../../ui/Button.tsx';", banned: true },
  { file: DB_READ_TEST, code: "import { x } from '../../sync/engine.ts';", banned: true },
  { file: DB, code: "import { log } from '../lib/log.ts';", banned: false },
  { file: DB, code: "import { liveQuery } from 'dexie';", banned: false },
  { file: DB, code: "import { useLiveQuery } from 'dexie-react-hooks';", banned: false },
  { file: DB, code: "import { getMeta } from './meta.ts';", banned: false },
  { file: DEEP_DB, code: "import { getDb } from '../open.ts';", banned: false },
  { file: DB_READ_TEST, code: "import { put } from '../write.ts';", banned: false },

  // sync imports db, lib and core; workers only as types.
  { file: SYNC, code: "import { Button } from '@/ui/Button';", banned: true },
  { file: SYNC, code: "import { x } from '@/features/nutrition';", banned: true },
  { file: SYNC, code: "import { x } from '@/app/boot';", banned: true },
  { file: SYNC, code: "import { x } from '../ui/Button.tsx';", banned: true },
  { file: SYNC, code: "import { deriveKeys } from '@/workers/crypto.worker';", banned: true },
  { file: SYNC, code: "import { deriveKeys } from '../workers/crypto.worker.ts';", banned: true },
  { file: SYNC, code: "import type { CryptoApi } from '@/workers/crypto.worker';", banned: false },
  { file: SYNC, code: "import { putMerged } from '@/db/write';", banned: false },
  { file: SYNC, code: "import { putMerged } from '../db/write.ts';", banned: false },
  { file: SYNC, code: "import { log } from '@/lib/log';", banned: false },
  { file: SYNC, code: "import Dexie from 'dexie';", banned: false },

  // Features use db and sync through their public entries only, and workers only as types.
  { file: FEATURE, code: "import { put } from '@/db/write';", banned: true },
  { file: FEATURE, code: "import { s } from '@/sync/status';", banned: true },
  { file: FEATURE, code: "import { w } from '@/workers/search.worker';", banned: true },
  { file: DEEP_FEATURE, code: "import { put } from '@/db/write.ts';", banned: true },
  { file: DEEP_FEATURE, code: "import { w } from '@/workers/search.worker.ts';", banned: true },
  {
    file: FEATURE,
    code: "import type { SearchApi } from '@/workers/search.worker';",
    banned: false,
  },
  { file: FEATURE, code: "import { status } from '@/sync';", banned: false },
  { file: FEATURE, code: "import { Button } from '@/ui/Button';", banned: false },
  { file: FEATURE, code: "import { training } from '@/features/training';", banned: false },

  // B4a re-review 1, new issue 1: the reviewer's 10 probes, each now an error.
  { file: FEATURE, code: "import { put } from './../../db/write.ts';", banned: true },
  { file: FEATURE, code: "import { put } from '@/lib/../db/write';", banned: true },
  { file: FEATURE, code: "import { boot } from '@/lib/../app/boot';", banned: true },
  { file: FEATURE, code: "import { s } from './../training/secret.ts';", banned: true },
  { file: ROOT_FEATURE, code: "import { put } from '../db/write.ts';", banned: true },
  { file: ROOT_FEATURE, code: "import { router } from '../app/router.ts';", banned: true },
  { file: WORKER_TEST, code: "import { Button } from '@/ui/Button';", banned: true },
  { file: WORKER_TEST, code: "import { router } from '@/app/router';", banned: true },
  { file: WORKER_TEST, code: "import { s } from '@/sync';", banned: true },
  { file: WORKER_TEST, code: "import { f } from '@/features/nutrition';", banned: true },
  // More of the same gaps: a root-level feature, a feature deeper than the per-depth blocks, relative worker tests.
  { file: ROOT_FEATURE, code: "import { s } from '../sync/status.ts';", banned: true },
  { file: ROOT_FEATURE, code: "import { put } from '@/db/write';", banned: true },
  { file: ROOT_FEATURE, code: "import { boot } from '@/app/boot';", banned: true },
  { file: ROOT_FEATURE, code: "import { put } from './../db/write.ts';", banned: true },
  {
    file: VERY_DEEP_FEATURE,
    code: "import { put } from '../../../../../../../../../db/write.ts';",
    banned: true,
  },
  { file: WORKER_TEST, code: "import { Button } from '../ui/Button.tsx';", banned: true },
  { file: WORKER_TEST, code: "import { s } from '../sync/engine.ts';", banned: true },
  { file: WORKER_TEST, code: "import { x } from './../app/boot.ts';", banned: true },
  // Allowed controls.
  { file: FEATURE, code: "import { put } from '@/db';", banned: false },
  { file: FEATURE, code: "import { s } from '@/sync';", banned: false },
  { file: ROOT_FEATURE, code: "import { put } from '@/db';", banned: false },
  { file: ROOT_FEATURE, code: "import { s } from '@/sync';", banned: false },
  { file: ROOT_FEATURE, code: "import { log } from '../lib/log.ts';", banned: false },
  { file: WORKER_TEST, code: "import { put } from '@/db';", banned: false },
  { file: WORKER_TEST, code: "import { put } from '../db/write.ts';", banned: false },
  { file: WORKER_TEST, code: "import { log } from '@/lib/log';", banned: false },
];

describe('web import rules (ARCHITECTURE §2.1)', () => {
  // Loading the config (and typescript-eslint) once takes several seconds on a cold start.
  beforeAll(async () => {
    await eslint.lintText('export {};\n', { filePath: WORKER });
  }, 120_000);

  it.each(CASES)('$file: $code (banned: $banned)', async ({ file, code, banned }) => {
    const messages = await restricted(file, code);
    if (banned) expect(messages.length, messages.join('\n')).toBeGreaterThan(0);
    else expect(messages, messages.join('\n')).toEqual([]);
  });

  it('keeps the Zod ban in every web layer', async () => {
    for (const file of [WORKER, FEATURE, LIB, DB_READ, 'apps/web/src/db/write.ts']) {
      expect(await restricted(file, "import { z } from 'zod';")).not.toEqual([]);
    }
  });
});
