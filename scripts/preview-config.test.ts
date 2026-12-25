// Tests of the preview config writer. Run with `node --test scripts/preview-config.test.ts` (part of test:scripts).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  GENERATED_MARK,
  REQUIRED_VARIABLES,
  buildPreviewConfig,
  writePreviewConfig,
  type Env,
} from './preview-config.ts';

const committed = readFileSync(new URL('../apps/server/wrangler.jsonc', import.meta.url), 'utf8');
const migrations = ['0001_init.sql'];
const env: Env = {
  PREVIEW_D1_DATABASE_ID: '11111111-2222-3333-4444-555555555555',
  PREVIEW_ORIGIN: 'https://castiron-preview.example.workers.dev',
  PREVIEW_MAX_USERS: '3',
  PREVIEW_ALLOW_SIGNUP: 'true',
  PREVIEW_WORKERS_DEV: 'true',
  PREVIEW_PREVIEW_URLS: 'false',
  PREVIEW_MIGRATION: '0001_init.sql',
};

const small = (extra: Record<string, unknown> = {}, id = '00000000-0000-0000-0000-000000000000') =>
  JSON.stringify({
    name: 'castiron',
    d1_databases: [{ binding: 'DB', database_name: 'castiron', database_id: id }],
    vars: { ENVIRONMENT: 'production', MAX_USERS: '500', ALLOW_SIGNUP: 'true' },
    ...extra,
  });

const fails = (run: () => unknown, message: RegExp): void => {
  assert.throws(run, { name: 'PreviewConfigError', message });
};

void describe('buildPreviewConfig', () => {
  void it('takes the committed config and changes only the preview values', () => {
    const config = buildPreviewConfig(committed, env, migrations);
    assert.equal(config['name'], 'castiron-preview');
    assert.deepEqual(config['d1_databases'], [
      {
        binding: 'DB',
        database_name: 'castiron-preview',
        database_id: env['PREVIEW_D1_DATABASE_ID'],
        migrations_dir: 'migrations',
      },
    ]);
    assert.deepEqual(config['vars'], {
      ENVIRONMENT: 'production',
      MAX_USERS: '3',
      ALLOW_SIGNUP: 'true',
      ORIGIN: env['PREVIEW_ORIGIN'],
    });
    assert.equal(config['workers_dev'], true);
    assert.equal(config['preview_urls'], false);
    assert.equal(config['main'], 'src/worker.ts');
    assert.deepEqual(config['triggers'], { crons: ['17 3 * * *'] });
  });

  void it('names every missing variable', () => {
    for (const name of REQUIRED_VARIABLES) {
      fails(
        () => buildPreviewConfig(committed, { ...env, [name]: ' ' }, migrations),
        new RegExp(`${name} is missing`),
      );
    }
    assert.throws(
      () => buildPreviewConfig(committed, {}, migrations),
      (err: Error) => REQUIRED_VARIABLES.every((name) => err.message.includes(name)),
    );
  });

  void it('rejects badly formed values without printing them', () => {
    const bad: [string, string][] = [
      ['PREVIEW_D1_DATABASE_ID', 'castiron'],
      ['PREVIEW_D1_DATABASE_ID', '00000000-0000-0000-0000-000000000000'],
      ['PREVIEW_ORIGIN', 'https://castiron.example.workers.dev'],
      ['PREVIEW_ORIGIN', 'https://castiron-preview.example.workers.dev/'],
      ['PREVIEW_ORIGIN', 'http://castiron-preview.example.workers.dev'],
      ['PREVIEW_MAX_USERS', '-1'],
      ['PREVIEW_ALLOW_SIGNUP', 'yes'],
      ['PREVIEW_WORKERS_DEV', '1'],
      ['PREVIEW_PREVIEW_URLS', 'False'],
    ];
    for (const [name, value] of bad) {
      assert.throws(
        () => buildPreviewConfig(committed, { ...env, [name]: value }, migrations),
        (err: Error) => err.message.includes(name) && !err.message.includes(`"${value}"`),
        `${name}=${value}`,
      );
    }
  });

  void it('refuses the database id of the committed (live) config, in any letter case', () => {
    const live = 'ABCDEF01-2222-3333-4444-555555555555';
    fails(
      () =>
        buildPreviewConfig(
          small({}, live),
          { ...env, PREVIEW_D1_DATABASE_ID: live.toLowerCase() },
          migrations,
        ),
      /live database/,
    );
  });

  void it('refuses a build that Workers Builds runs for another Worker, such as the live one', () => {
    fails(
      () =>
        buildPreviewConfig(
          committed,
          { ...env, WRANGLER_CI_OVERRIDE_NAME: 'castiron' },
          migrations,
        ),
      /belongs to the Worker "castiron"/,
    );
  });

  void it('builds in Workers Builds only from the preview branch', () => {
    const ci = { ...env, WORKERS_CI: '1', WRANGLER_CI_OVERRIDE_NAME: 'castiron-preview' };
    assert.ok(buildPreviewConfig(committed, { ...ci, WORKERS_CI_BRANCH: 'preview' }, migrations));
    fails(
      () => buildPreviewConfig(committed, { ...ci, WORKERS_CI_BRANCH: 'main' }, migrations),
      /only the branch "preview"/,
    );
    fails(() => buildPreviewConfig(committed, ci, migrations), /only the branch "preview"/);
  });

  void it('stops on a migration that was not applied and says which', () => {
    const newer = ['0002_more.sql', '0001_init.sql', '0003_last.sql', 'README.md'];
    fails(
      () => buildPreviewConfig(committed, env, newer),
      /0002_more\.sql, 0003_last\.sql\..*set PREVIEW_MIGRATION to "0003_last\.sql"/,
    );
    fails(
      () => buildPreviewConfig(committed, { ...env, PREVIEW_MIGRATION: '0009_x.sql' }, migrations),
      /newest one here is "0001_init\.sql"/,
    );
    assert.ok(buildPreviewConfig(committed, { ...env, PREVIEW_MIGRATION: '0003_last.sql' }, newer));
  });

  void it('stops on committed keys that could point the preview at something live', () => {
    for (const extra of [{ routes: ['example.com/*'] }, { kv_namespaces: [] }, { env: {} }]) {
      fails(() => buildPreviewConfig(small(extra), env, migrations), /does not know/);
    }
    fails(
      () => buildPreviewConfig(small({ d1_databases: [{}, {}] }), env, migrations),
      /exactly one D1 database/,
    );
    fails(
      () => buildPreviewConfig(small({ vars: { PEPPER: 'x' } }), env, migrations),
      /PEPPER must never be in "vars"/,
    );
    fails(() => buildPreviewConfig('{', env, migrations), /not valid JSONC/);
  });
});

void describe('writePreviewConfig', () => {
  const root = mkdtempSync(join(tmpdir(), 'preview-config-'));
  after(() => {
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(join(root, 'migrations'));
  writeFileSync(join(root, 'migrations', '0001_init.sql'), '');
  writeFileSync(join(root, 'wrangler.jsonc'), committed);
  const target = join(root, 'wrangler.preview.jsonc');

  void it('writes nothing on a failure, overwrites its own file and keeps a hand-made one', () => {
    assert.throws(() => writePreviewConfig(root, {}));
    assert.throws(() => readFileSync(target), { code: 'ENOENT' });

    assert.equal(writePreviewConfig(root, env), target);
    writePreviewConfig(root, { ...env, PREVIEW_MAX_USERS: '7' });
    const text = readFileSync(target, 'utf8');
    assert.ok(text.startsWith(GENERATED_MARK));
    assert.match(text, /"MAX_USERS": "7"/);

    writeFileSync(target, '// mine\n{}\n');
    fails(() => writePreviewConfig(root, env), /not written by this script/);
    assert.equal(readFileSync(target, 'utf8'), '// mine\n{}\n');
  });
});
