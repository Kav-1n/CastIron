import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { boot } from '@/app/boot';
import { preloadToday } from '@/app/preloadToday';
import { registerServiceWorker } from '@/app/pwa';
import { router } from '@/app/router';
// By file, not through the `@/db` barrel: the bundler moves into the entry chunk every module that the entry's static
// imports reach, once a lazy chunk uses it. (`sideEffects` in package.json also lets it skip unused re-exports.)
import { DbEventBanner } from '@/db/DbEventBanner';
import { loadCatalog } from '@/db/catalogStatus';
import { onCaughtError } from '@/lib/caughtErrors';
import { initInstallPrompt } from '@/lib/installPrompt';
import { initTheme } from '@/lib/theme';
import { ErrorState } from '@/ui/Feedback';
// Statically: Today imports `@/sync`, so it is in the entry chunk anyway (a dynamic import here would be ineffective).
// It is small; the engine and the account code load on demand.
import { startSync } from '@/sync';
import '@fontsource-variable/figtree';
import '@/app/styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

if (import.meta.env.PROD) registerServiceWorker();

// Until boot finishes, only the database banner renders: a blocked open waits for other windows to close.
// `onCaughtError` logs a failed lazy card once, not once per boundary it passes (K72).
const root = createRoot(container, { onCaughtError });
root.render(
  <StrictMode>
    <DbEventBanner />
  </StrictMode>,
);

/** Boots, then renders the app (or the storage error screen). A function rather than a top-level await. */
async function start(): Promise<void> {
  try {
    await boot({
      appVersion: __APP_VERSION__,
      preloadToday: (noticeHints) => {
        preloadToday(noticeHints);
      },
      loadCatalog: () => loadCatalog(),
      startSync: (appVersion) => startSync(appVersion),
    });
  } catch {
    // boot() has logged the failure code. Without local storage the app cannot run, so say so and offer a retry.
    root.render(
      <StrictMode>
        <DbEventBanner />
        <main className="mx-auto max-w-2xl p-6">
          <ErrorState
            title="Castiron can't open its data on this device"
            description="This browser blocked local storage, or it isn't available in this window (some private modes turn it off). Allow site data for Castiron, then try again."
            onRetry={() => {
              window.location.reload();
            }}
          />
        </main>
      </StrictMode>,
    );
    return;
  }
  root.render(
    <StrictMode>
      <DbEventBanner />
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

initTheme();
initInstallPrompt();
void start();
