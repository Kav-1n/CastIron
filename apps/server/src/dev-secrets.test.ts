import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeDevSecrets, type DevSecretsDeps } from '../scripts/dev-secrets.ts';

interface Recorded {
  deps: DevSecretsDeps;
  calls: { file: string; args: readonly string[]; existed: string[]; size: number | null }[];
  logs: string[];
}

function fakeDeps(dir: string, platform: NodeJS.Platform, fail = false): Recorded {
  const recorded: Recorded = { calls: [], logs: [], deps: undefined as unknown as DevSecretsDeps };
  recorded.deps = {
    platform,
    username: 'dev-user',
    execFile: (file, args) => {
      const path = args[0] ?? '';
      let size: number | null;
      try {
        size = statSync(path).size;
      } catch {
        size = null;
      }
      recorded.calls.push({ file, args, existed: readdirSync(dir), size });
      return fail ? Promise.reject(new Error('icacls failed')) : Promise.resolve();
    },
    log: (line) => recorded.logs.push(line),
  };
  return recorded;
}

const secretOf = (text: string, name: string) =>
  new RegExp(`^${name}=([A-Za-z0-9_-]{43})$`, 'm').exec(text)?.[1];

describe('writeDevSecrets (F13)', () => {
  let dir: string;
  let target: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'castiron-dev-secrets-'));
    target = join(dir, '.dev.vars');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('on Windows restricts a temporary file with icacls, then renames it into place', async () => {
    const r = fakeDeps(dir, 'win32');
    expect(await writeDevSecrets(target, false, r.deps)).toBe(true);
    expect(r.calls).toHaveLength(1);
    const [call] = r.calls;
    expect(call?.file).toBe('icacls');
    const restricted = call?.args[0] ?? '';
    expect(restricted).not.toBe(target);
    expect(restricted.startsWith(`${target}.`) && restricted.endsWith('.tmp')).toBe(true);
    expect(call?.args.slice(1)).toEqual(['/inheritance:r', '/grant:r', 'dev-user:F']);
    // The real file didn't exist while the ACL was applied, and the temporary one was still empty (m4: the
    // secrets are written only after the restriction); afterwards only the real file remains.
    expect(call?.existed).not.toContain('.dev.vars');
    expect(call?.size).toBe(0);
    expect(readdirSync(dir)).toEqual(['.dev.vars']);
    const text = readFileSync(target, 'utf8');
    expect(secretOf(text, 'PEPPER')).toBeDefined();
    expect(secretOf(text, 'WRAP_KEY')).toBeDefined();
    expect(secretOf(text, 'PEPPER')).not.toBe(secretOf(text, 'WRAP_KEY'));
    expect(text).toContain('ENVIRONMENT=development');
    expect(r.logs.join('\n')).not.toContain(secretOf(text, 'PEPPER') ?? '-');
  });

  it('elsewhere sets mode 0600 without running icacls', async () => {
    const r = fakeDeps(dir, 'linux');
    expect(await writeDevSecrets(target, false, r.deps)).toBe(true);
    expect(r.calls).toHaveLength(0);
    // Windows has no POSIX permission bits to check.
    if (process.platform !== 'win32') expect(statSync(target).mode & 0o777).toBe(0o600);
  });

  it('a rerun keeps the existing bytes but rewrites them through a fresh restricted file; --force replaces them', async () => {
    await writeDevSecrets(target, false, fakeDeps(dir, 'win32').deps);
    const before = readFileSync(target);
    const rerun = fakeDeps(dir, 'win32');
    expect(await writeDevSecrets(target, false, rerun.deps)).toBe(false);
    expect(readFileSync(target).equals(before)).toBe(true);
    // Fix round 3 #1: the rerun restricts a new, empty temporary file, never the existing one in place.
    expect(rerun.calls).toHaveLength(1);
    const restricted = rerun.calls[0]?.args[0] ?? '';
    expect(restricted).not.toBe(target);
    expect(restricted.endsWith('.tmp')).toBe(true);
    expect(rerun.calls[0]?.size).toBe(0);
    expect(readdirSync(dir)).toEqual(['.dev.vars']);
    expect(rerun.logs.join('\n')).not.toContain(secretOf(before.toString('utf8'), 'PEPPER') ?? '-');
    expect(await writeDevSecrets(target, true, fakeDeps(dir, 'win32').deps)).toBe(true);
    expect(secretOf(readFileSync(target, 'utf8'), 'PEPPER')).not.toBe(
      secretOf(before.toString('utf8'), 'PEPPER'),
    );
  });

  it('leaves nothing behind when restricting fails', async () => {
    const r = fakeDeps(dir, 'win32', true);
    await expect(writeDevSecrets(target, false, r.deps)).rejects.toThrow('icacls failed');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a rerun whose restriction fails leaves the existing file untouched and no temporary file', async () => {
    await writeDevSecrets(target, false, fakeDeps(dir, 'win32').deps);
    const before = readFileSync(target);
    await expect(writeDevSecrets(target, false, fakeDeps(dir, 'win32', true).deps)).rejects.toThrow(
      'icacls failed',
    );
    expect(readdirSync(dir)).toEqual(['.dev.vars']);
    expect(readFileSync(target).equals(before)).toBe(true);
  });

  // m4: the real icacls, on Windows only (icacls and Windows ACLs don't exist elsewhere; the POSIX path is
  // covered by the 0600 test above). The file must end up with one explicit ACL entry, full control for
  // the current user, and nothing inherited from the directory.
  const realDeps = (logs: string[]): DevSecretsDeps => ({
    platform: 'win32',
    execFile: (file, args) =>
      Promise.resolve(execFileSync(file, args, { stdio: ['ignore', 'pipe', 'pipe'] })),
    username: userInfo().username,
    log: (line) => logs.push(line),
  });
  const aclEntries = (file: string): { acl: string; entries: string[] } => {
    const acl = execFileSync('icacls', [file], { encoding: 'utf8' });
    const entries = acl
      .split(/\r?\n/)
      .map((line) => line.replace(file, '').trim())
      .filter((line) => /:\(/.test(line));
    return { acl, entries };
  };

  it.skipIf(process.platform !== 'win32')(
    'on Windows the real icacls leaves only the current user, without inherited entries',
    async () => {
      const logs: string[] = [];
      expect(await writeDevSecrets(target, false, realDeps(logs))).toBe(true);
      const { acl, entries } = aclEntries(target);
      expect(entries).toHaveLength(1);
      expect(entries[0]?.toLowerCase()).toContain(`${userInfo().username.toLowerCase()}:(f)`);
      expect(acl).not.toContain('(I)');
      expect(secretOf(readFileSync(target, 'utf8'), 'PEPPER')).toBeDefined();
    },
  );

  // Fix round 3 #1: an explicit entry for another account (here Everyone, SID S-1-1-0) that someone added to
  // the existing file must not survive a rerun. Windows only, for the reason above.
  it.skipIf(process.platform !== 'win32')(
    'on Windows a rerun drops an explicit ACL entry for another account and keeps the bytes',
    async () => {
      const logs: string[] = [];
      expect(await writeDevSecrets(target, false, realDeps(logs))).toBe(true);
      const before = readFileSync(target);
      execFileSync('icacls', [target, '/grant', '*S-1-1-0:(R)'], { stdio: 'ignore' });
      expect(aclEntries(target).entries).toHaveLength(2);
      expect(await writeDevSecrets(target, false, realDeps(logs))).toBe(false);
      const { acl, entries } = aclEntries(target);
      expect(entries).toHaveLength(1);
      expect(entries[0]?.toLowerCase()).toContain(`${userInfo().username.toLowerCase()}:(f)`);
      expect(acl).not.toContain('(I)');
      expect(readFileSync(target).equals(before)).toBe(true);
      expect(readdirSync(dir)).toEqual(['.dev.vars']);
    },
  );
});
