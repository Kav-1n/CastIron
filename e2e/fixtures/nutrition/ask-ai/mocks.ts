import type { BrowserContext, Page } from '@playwright/test';

/**
 * Browser mocks for the Ask AI specs (B5c), installed with `context.addInitScript` so they exist before the app loads.
 * Each call is appended to `window.__askAi` in call order. `share` keeps each `File` and `write` keeps each awaited
 * `image/png` `Blob`, so a test can look at the bytes in the page.
 */

export interface AskAiMockConfig {
  /** `matchMedia('(pointer: coarse)')` matches. */
  coarse: boolean;
  /** What `navigator.canShare` returns. */
  canShare: boolean;
  /** A `DOMException` name that makes `navigator.share` reject, or null. */
  shareReject: string | null;
  /** A `DOMException` name that makes `clipboard.writeText` reject, or null. */
  writeTextReject: string | null;
  /** A `DOMException` name that makes `clipboard.readText` reject, or null. */
  readTextReject: string | null;
  /** What `clipboard.readText` resolves with. */
  clipboardText: string;
}

export interface AskAiCall {
  call: 'writeText' | 'readText' | 'share' | 'write';
  text?: string;
  keys?: string[];
  files?: { name: string; type: string; size: number }[];
  types?: string[];
  count?: number;
  promise?: boolean;
}

declare global {
  interface Window {
    __askAi?: AskAiCall[];
    __askAiConfig?: AskAiMockConfig;
    __askAiFiles?: File[];
    __askAiBlobs?: Blob[];
  }
}

export const DEFAULT_MOCKS: AskAiMockConfig = {
  coarse: false,
  canShare: false,
  shareReject: null,
  writeTextReject: null,
  readTextReject: null,
  clipboardText: '',
};

/** Runs in the page before any script. Self-contained: Playwright serialises it. */
function installMocks(initial: AskAiMockConfig): void {
  const config: AskAiMockConfig = { ...initial };
  const calls: AskAiCall[] = [];
  const files: File[] = [];
  const blobs: Blob[] = [];
  window.__askAiConfig = config;
  window.__askAi = calls;
  window.__askAiFiles = files;
  window.__askAiBlobs = blobs;

  const rejectWith = (name: string): Promise<never> =>
    Promise.reject(new DOMException('mock rejection', name));

  class RecordingClipboardItem {
    readonly items: Record<string, Promise<Blob> | Blob>;
    readonly types: string[];
    constructor(items: Record<string, Promise<Blob> | Blob>) {
      this.items = items;
      this.types = Object.keys(items);
    }
    getType(type: string): Promise<Blob> {
      return Promise.resolve(this.items[type] as Blob);
    }
  }
  Object.defineProperty(window, 'ClipboardItem', {
    value: RecordingClipboardItem,
    configurable: true,
    writable: true,
  });

  const clipboard = {
    writeText(text: string): Promise<void> {
      calls.push({ call: 'writeText', text });
      return config.writeTextReject === null
        ? Promise.resolve()
        : rejectWith(config.writeTextReject);
    },
    readText(): Promise<string> {
      calls.push({ call: 'readText' });
      return config.readTextReject === null
        ? Promise.resolve(config.clipboardText)
        : rejectWith(config.readTextReject);
    },
    write(items: RecordingClipboardItem[]): Promise<void> {
      const first = items[0];
      const value = first?.items['image/png'];
      calls.push({
        call: 'write',
        count: items.length,
        types: first?.types ?? [],
        promise: value instanceof Promise,
      });
      return Promise.resolve(value).then((blob) => {
        if (blob instanceof Blob) blobs.push(blob);
      });
    },
  };
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });

  Object.defineProperty(navigator, 'share', {
    value(data: ShareData): Promise<void> {
      const shared = [...(data.files ?? [])];
      calls.push({
        call: 'share',
        keys: Object.keys(data),
        files: shared.map((file) => ({ name: file.name, type: file.type, size: file.size })),
      });
      files.push(...shared);
      return config.shareReject === null ? Promise.resolve() : rejectWith(config.shareReject);
    },
    configurable: true,
  });
  Object.defineProperty(navigator, 'canShare', {
    value: (): boolean => config.canShare,
    configurable: true,
  });

  const realMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query: string): MediaQueryList => {
    if (config.coarse && /\(\s*pointer\s*:\s*coarse\s*\)/.test(query)) {
      // The real list with `matches` forced on: its listeners and `media` keep working.
      const real = realMatchMedia(query);
      return new Proxy(real, {
        get: (target, property) => {
          if (property === 'matches') return true;
          const value: unknown = Reflect.get(target, property, target);
          return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
        },
      });
    }
    return realMatchMedia(query);
  };
}

/** Installs the mocks in every page of `context`, opened after this call. */
export async function installAskAiMocks(
  context: BrowserContext,
  config: Partial<AskAiMockConfig> = {},
): Promise<void> {
  await context.addInitScript(installMocks, { ...DEFAULT_MOCKS, ...config });
}

/** Changes the mocks on the page that is open now (a later navigation starts again from the installed config). */
export async function setAskAiMocks(page: Page, patch: Partial<AskAiMockConfig>): Promise<void> {
  await page.evaluate((next) => {
    Object.assign(window.__askAiConfig ?? {}, next);
  }, patch);
}

/** The calls recorded so far, in order. */
export async function askAiCalls(page: Page): Promise<AskAiCall[]> {
  return page.evaluate(() => [...(window.__askAi ?? [])]);
}
