/**
 * The one place core imports Zod. Every other core module imports `z` (and Zod types) from here, so ES module
 * evaluation runs the `z.config` call below before any schema is constructed, in every realm that loads core: the
 * web main thread, its workers and the server.
 *
 * Why `jitless`: when the first object schema is built, Zod probes whether `eval` is allowed by running
 * `new Function('')`. The web app's Content Security Policy (ADR-0005; `apps/web/public/_headers`:
 * `script-src 'self' 'wasm-unsafe-eval'`, no `'unsafe-eval'`) blocks that call. Zod catches the error, but the
 * browser still reports a `securitypolicyviolation`, and the E2E suite asserts there are none. With `jitless: true`
 * Zod skips the probe and its compiled fast path; parsing results are the same.
 *
 * ESLint bans importing `zod` anywhere else in core and in the apps; they use `z` from `@castiron/core/schema`.
 */
import { z } from 'zod';

z.config({ jitless: true });

export { z };
