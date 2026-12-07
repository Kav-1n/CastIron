import { createHash } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

// Each checkout gets its own default port (4310–4809, derived from its path) so parallel worktrees can run E2E at
// the same time without colliding. Set E2E_PORT to choose a port yourself.
function e2ePort(): number {
  const override = process.env.E2E_PORT;
  if (override !== undefined && override !== '') {
    const port = Number(override);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error(`E2E_PORT must be an integer from 1024 to 65535, got "${override}"`);
    }
    return port;
  }
  return 4310 + (createHash('sha256').update(process.cwd()).digest().readUInt16BE(0) % 500);
}

const PORT = e2ePort();
const baseURL = `http://localhost:${String(PORT)}`;

// E2E runs against the production build served by the Node entry (apps/server/src/node.ts), so the real
// security headers, CSP and cache rules apply. `npm run build` must run first (npm run ci does this).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Build-server rule (owner, 2026-12-07): one run never takes the whole shared machine (AGENTS.md, "Server CPU
  // rules"). `--workers=N` on the command line overrides it.
  workers: 2,
  forbidOnly: true,
  retries: 0,
  // WebKit under parallel load sometimes needs more than the default 5 s to show a heading (KNOWN_ISSUES K24).
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'iphone-webkit',
      // The descriptor's own viewport is 393×659 (Safari with its toolbars). The app is designed and tested at
      // 390×844 (AGENTS.md), the full screen of a 6.1-inch iPhone running the installed PWA.
      use: { ...devices['iPhone 15 Pro'], viewport: { width: 390, height: 844 } },
      // WebKit runs about 3–4 times slower than Chromium under parallel load (KNOWN_ISSUES K24).
      timeout: 60_000,
    },
    {
      name: 'desktop-webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
      timeout: 60_000,
    },
  ],
  webServer: {
    command: 'node apps/server/src/node.ts',
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORT),
      // Throwaway database so E2E never touches a developer's data.
      DB_PATH: ':memory:',
      // Test-only server config (ARCHITECTURE §9.8); fixed, public values that protect nothing.
      PEPPER: 'ZTJlLXRlc3QtcGVwcGVyLW5vdC1hLXJlYWwta2V5ISE',
      WRAP_KEY: 'ZTJlLXRlc3Qtd3JhcC1rZXktbm90LWEtcmVhbC1rZXk',
      ORIGIN: baseURL,
      ENVIRONMENT: 'development',
      // B4b: the browsers reach the server over loopback; trusting it as a proxy lets each sync test send its own
      // RFC 5737 client IP in X-Forwarded-For (e2e/support/client-ip.ts), so parallel tests don't share one
      // auth rate-limit budget. Requests without the header are still attributed to the loopback peer.
      TRUSTED_PROXIES: '127.0.0.1,::1',
    },
  },
});
