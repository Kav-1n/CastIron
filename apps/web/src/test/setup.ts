import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The shared build server runs several suites at once (AGENTS.md, "Server CPU rules"). Under that load a lazy route
// or a first render can take longer than Testing Library's 1 s default for findBy* and waitFor; a page that never
// shows the element still fails, only later. vitest.config.ts raises the test timeout to match.
configure({ asyncUtilTimeout: 5_000 });

if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
  window.scrollTo = () => {};
}

afterEach(() => {
  cleanup();
});
