/**
 * The client version sent in `X-Castiron-Client` and stored on `foreign` rows: the `appVersion` that `boot()`
 * receives, handed over by the boot sync step (`startSync(appVersion)`). A separate small module so the eager
 * lifecycle can set it without pulling the transport (and the protocol schemas) into the initial bundle.
 */
let configuredVersion: string | null = null;
let versionWaiters: ((version: string) => void)[] = [];

/** How long a request made before the boot sync step waits for the version before it fails as `invalid`. */
export const CLIENT_VERSION_WAIT_MS = 15_000;

/** Sets the version every transport sends (the boot sync step). Wakes requests waiting for it. */
export function setClientVersion(version: string): void {
  configuredVersion = version;
  const waiters = versionWaiters;
  versionWaiters = [];
  for (const wake of waiters) wake(version);
}

/** The configured client version, or null before the boot sync step. */
export function getClientVersion(): string | null {
  return configuredVersion;
}

/** Resolves with the version once it is configured, or null after {@link CLIENT_VERSION_WAIT_MS}. */
export function awaitClientVersion(): Promise<string | null> {
  if (configuredVersion !== null) return Promise.resolve(configuredVersion);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      versionWaiters = versionWaiters.filter((waiter) => waiter !== wake);
      resolve(null);
    }, CLIENT_VERSION_WAIT_MS);
    const wake = (version: string): void => {
      clearTimeout(timer);
      resolve(version);
    };
    versionWaiters.push(wake);
  });
}

/** Test seam: forgets the configured version (and drops waiters). */
export function resetClientVersionForTests(): void {
  configuredVersion = null;
  versionWaiters = [];
}
