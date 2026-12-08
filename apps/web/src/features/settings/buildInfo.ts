/**
 * Compile-time build metadata injected by `apps/web/vite.config.ts`, with safe fallbacks
 * for Vitest jsdom runs where `define` constants are not injected.
 */

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0';

export const BUILD_HASH: string = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
