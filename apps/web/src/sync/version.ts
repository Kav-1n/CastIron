/**
 * The client version sent in `X-Castiron-Client` and stored on `foreign` rows: the `appVersion` that `boot()`
 * receives, handed over by the boot sync step (`startSync(appVersion)` in `start.ts`). Also the boot step's own
 * state (the version it ran with and its listeners), which the lazily loaded lifecycle reads and releases. A small
 * module shared by the entry code, the lifecycle and the transport, so the lifecycle doesn't import `start.ts` and
 * the initial route doesn't pull the transport (and the protocol schemas).
 */
let configuredVersion: string | null = null;
let versionWaiters: ((version: string) => void)[] = [];
let bootVersion: string | null = null;
let bootListeners: (() => void) | null = null;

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

/** The boot sync step ran with `version`: sets the client version and remembers the boot. */
export function noteBoot(version: string): void {
  setClientVersion(version);
  bootVersion = version;
}

/** The app version the boot step ran with, or null before it ran. */
export function bootedVersion(): string | null {
  return bootVersion;
}

/** Keeps the boot step's unsubscribe function until {@link releaseBootListeners}. */
export function holdBootListeners(release: () => void): void {
  bootListeners = release;
}

/** Whether the boot step is listening for an account. */
export function hasBootListeners(): boolean {
  return bootListeners !== null;
}

/** Drops the boot listeners. The lifecycle calls it when it subscribes itself, and when sync stops for good. */
export function releaseBootListeners(): void {
  const release = bootListeners;
  bootListeners = null;
  release?.();
}

/** Test seam: drops the boot listeners and forgets the boot. */
export function resetBootForTests(): void {
  releaseBootListeners();
  bootVersion = null;
}

/** Test seam: forgets the configured version (and drops waiters). */
export function resetClientVersionForTests(): void {
  configuredVersion = null;
  versionWaiters = [];
}
