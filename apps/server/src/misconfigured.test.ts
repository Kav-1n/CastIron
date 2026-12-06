import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionContext } from 'hono';
import { ERROR_MESSAGES } from './errors.ts';
import { misconfiguredResponse } from './misconfigured.ts';
import { SECURITY_HEADERS } from './security-headers.ts';
import type { D1Like } from './db/d1.ts';

const SERVER_ERROR = { error: { code: 'server_error', message: ERROR_MESSAGES.server_error } };

function expectHardened(res: Response): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(res.headers.get(name), name).toBe(value);
  }
  expect(res.headers.get('Cache-Control')).toBe('no-store');
}

describe('misconfiguredResponse', () => {
  it('is a generic 500 with the security headers and no-store', async () => {
    const res = misconfiguredResponse(new Request('https://castiron.example/api/auth/session'));
    expect(res.status).toBe(500);
    expectHardened(res);
    expect(await res.json()).toEqual(SERVER_ERROR);
  });
});

describe('the Worker entry with an invalid configuration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers 500 with the hardened headers and logs variable names only', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { default: worker } = await import('./worker.ts');
    const secret = 'not-a-valid-origin-value';
    const res = await worker.fetch(
      new Request('https://castiron.example/api/auth/session'),
      {
        DB: {} as D1Like,
        ASSETS: { fetch: () => Promise.reject(new Error('unused')) },
        ORIGIN: secret,
      },
      {} as ExecutionContext,
    );
    expect(res.status).toBe(500);
    expectHardened(res);
    expect(await res.json()).toEqual(SERVER_ERROR);
    const logged = errors.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(logged).toContain('config_invalid');
    expect(logged).toContain('PEPPER');
    expect(logged).not.toContain(secret);
  });
});
