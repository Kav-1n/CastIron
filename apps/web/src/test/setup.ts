import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
  window.scrollTo = () => {};
}

afterEach(() => {
  cleanup();
});
