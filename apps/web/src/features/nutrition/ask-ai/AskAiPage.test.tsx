import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASK_AI_PROMPT } from '@castiron/core/text';
import { defaultSettings, putMany, useSettings, type SettingsValue } from '@/db';
import { todayDay } from '@/lib/dates';
import { announceAssertive, announcePolite, pushToast } from '@/ui/Toast';
import { AskAiPage } from './AskAiPage';
import {
  ASK_COPY_PHOTO,
  ASK_COPY_PROMPT,
  ASK_SHARE_BUTTON,
  ESTIMATE_NOTE,
  LEFT_OUT_NOTE,
  MATCH_FAILED,
  PHOTO_CANT_OPEN,
  PHOTO_CHANGE,
  PHOTO_CHOOSE,
  PHOTO_CHOOSE_ANOTHER,
  PHOTO_PREPARING,
  PHOTO_READY,
  PROMPT_COPIED,
  SHARE_FAILED,
  reviewReadyAnnouncement,
} from './copy';
import { preparePhoto, toPng } from './photo';
import {
  ANSWER,
  LABELLED_ANSWER,
  installBrowser,
  installFakeSearch,
  preparedPhoto,
  restoreBrowser,
  type BrowserFakes,
  type BrowserOptions,
} from './test/support';

// These jsdom suites render a whole screen with React Aria; under a loaded machine one interaction test can pass the
// 5 s default.
vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({})),
  useSearch: vi.fn(() => ({})),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: routerState.current };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  putMany: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
  announceAssertive: vi.fn(),
}));

vi.mock('./photo', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  preparePhoto: vi.fn(),
  toPng: vi.fn(),
}));

const DAY = todayDay();
const NOTICE_KEY = 'castiron.askAi.noticeSeen';

let settings: SettingsValue;
let fakes: BrowserFakes;
let sectionId: string;

function sectionIdOf(index: number): string {
  const section = settings.diary.sections[index];
  if (!section) throw new Error('no section');
  return section.id;
}

/** Renders the page with the notice already accepted unless `notice` is true. */
function open(options: BrowserOptions & { readonly notice?: boolean } = {}) {
  const { notice = false, ...browser } = options;
  // user-event installs its own clipboard stub in setup(); the fakes go in after it.
  const user = userEvent.setup();
  fakes = installBrowser(browser);
  installFakeSearch();
  if (!notice) window.localStorage.setItem(NOTICE_KEY, 'true');
  const view = render(<AskAiPage day={DAY} search={{ section: sectionId }} />);
  return { user, ...view };
}

function fileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  return input;
}

async function pickPhoto(
  user: ReturnType<typeof userEvent.setup>,
  container: HTMLElement,
): Promise<void> {
  await user.upload(fileInput(container), new File(['raw'], 'meal.jpg', { type: 'image/jpeg' }));
  await screen.findByText(PHOTO_READY);
}

function box(): HTMLTextAreaElement {
  return screen.getByRole('textbox', { name: "Your AI's answer" });
}

async function expectAccessible(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    // jsdom has no layout, so colours can't be computed here; the Playwright axe suites check contrast.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

beforeEach(() => {
  settings = defaultSettings();
  sectionId = sectionIdOf(1);
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(preparePhoto).mockImplementation(() => Promise.resolve(preparedPhoto()));
  vi.mocked(toPng).mockImplementation(() => Promise.resolve(new Blob(['png'])));
  navigateMock.mockClear();
  vi.mocked(announcePolite).mockClear();
  vi.mocked(announceAssertive).mockClear();
  vi.mocked(putMany).mockReset();
  vi.mocked(putMany).mockImplementation(() => Promise.resolve([]));
  vi.mocked(pushToast).mockClear();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  restoreBrowser();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('Ask your AI: privacy notice', () => {
  it('shows over the page on the first visit with Continue focused', async () => {
    open({ notice: true });
    const dialog = await screen.findByRole('dialog', { name: 'Before you send a photo' });
    expect(within(dialog).getByRole('button', { name: 'Continue' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Not now' })).toBeInTheDocument();
  });

  it('Continue remembers the choice, closes the notice and focuses the title', async () => {
    const { user } = open({ notice: true });
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(window.localStorage.getItem(NOTICE_KEY)).toBe('true');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Ask your AI' })).toHaveFocus();
    });
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('Not now and Escape go back to the Quick tab with focus on Ask AI, and save nothing', async () => {
    const first = open({ notice: true });
    await first.user.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(navigateMock).toHaveBeenCalledTimes(1);
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { focusAskAi: true },
    });
    expect(window.localStorage.getItem(NOTICE_KEY)).toBeNull();
    cleanup();
    restoreBrowser();
    navigateMock.mockClear();

    const second = open({ notice: true });
    await screen.findByRole('dialog');
    await second.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { focusAskAi: true },
    });
    expect(window.localStorage.getItem(NOTICE_KEY)).toBeNull();
  });

  it('stays closed when the choice was already saved, and focuses the title', async () => {
    open();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Ask your AI' })).toHaveFocus();
    });
  });

  it('shows on every visit but still works after Continue when storage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { user } = open({ notice: true });
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: PHOTO_CHOOSE })).toBeEnabled();
    expect(screen.getByRole('button', { name: ASK_COPY_PROMPT })).toBeEnabled();
  });
});

describe('Ask your AI: photo step', () => {
  it('picks images only, with no capture attribute', () => {
    const { container } = open();
    const input = fileInput(container);
    expect(input.getAttribute('accept')).toBe('image/*');
    expect(input.hasAttribute('capture')).toBe(false);
    expect(input.multiple).toBe(false);
  });

  it('starts empty, then prepares, then shows the photo and keeps one button for it', async () => {
    let finish: (value: ReturnType<typeof preparedPhoto>) => void = () => undefined;
    vi.mocked(preparePhoto).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { user, container } = open();
    expect(screen.getByText('Choose a photo first.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Your meal photo' })).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: PHOTO_CHOOSE });

    await user.upload(fileInput(container), new File(['raw'], 'meal.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('button', { name: new RegExp(PHOTO_PREPARING) })).toBe(button);
    expect(announcePolite).toHaveBeenCalledWith(PHOTO_PREPARING);

    await act(async () => {
      finish(preparedPhoto());
      await Promise.resolve();
    });
    expect(await screen.findByRole('button', { name: PHOTO_CHANGE })).toBe(button);
    expect(screen.getByRole('img', { name: 'Your meal photo' })).toHaveAttribute(
      'src',
      'blob:fake-1',
    );
    expect(screen.getByText(PHOTO_READY)).toBeInTheDocument();
    expect(announcePolite).toHaveBeenCalledWith(PHOTO_READY);
    expect(screen.queryByText('Choose a photo first.')).not.toBeInTheDocument();
  });

  it('Remove drops the photo, revokes its URL and gives focus back to the photo button', async () => {
    const { user, container } = open();
    await pickPhoto(user, container);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(fakes.revokeObjectURL).toHaveBeenCalledWith('blob:fake-1');
    expect(screen.getByRole('button', { name: PHOTO_CHOOSE })).toHaveFocus();
    expect(announcePolite).toHaveBeenCalledWith('Photo removed.');
    expect(screen.queryByRole('img', { name: 'Your meal photo' })).not.toBeInTheDocument();
    expect(screen.getByText('Choose a photo first.')).toBeInTheDocument();
  });

  it('a new pick drops the old photo at once and revokes its URL', async () => {
    const { user, container } = open();
    await pickPhoto(user, container);
    expect(fakes.revokeObjectURL).not.toHaveBeenCalled();
    await user.upload(
      fileInput(container),
      new File(['raw2'], 'second.jpg', { type: 'image/jpeg' }),
    );
    expect(fakes.revokeObjectURL).toHaveBeenCalledWith('blob:fake-1');
    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Your meal photo' })).toHaveAttribute(
        'src',
        'blob:fake-2',
      );
    });
  });

  it('a photo that cannot be opened shows the error with Choose another and Describe instead', async () => {
    vi.mocked(preparePhoto).mockImplementation(() => Promise.resolve({ ok: false }));
    const { user, container } = open();
    await user.upload(fileInput(container), new File(['x'], 'meal.heic', { type: 'image/heic' }));
    expect(await screen.findByText(PHOTO_CANT_OPEN)).toBeInTheDocument();
    expect(announceAssertive).toHaveBeenCalledWith(PHOTO_CANT_OPEN);
    expect(screen.getByRole('button', { name: PHOTO_CHOOSE_ANOTHER })).toBeInTheDocument();
    expect(fakes.createObjectURL).not.toHaveBeenCalled();
    // The error's own `Describe instead` is the first of the page's two.
    await user.click(screen.getAllByRole('button', { name: 'Describe instead' })[0] as HTMLElement);
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { quickMode: 'multi' },
    });
  });

  it('a rejected decode is treated as a photo that cannot be opened', async () => {
    vi.mocked(preparePhoto).mockImplementation(() => Promise.reject(new Error('decode')));
    const { user, container } = open();
    await user.upload(fileInput(container), new File(['x'], 'meal.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText(PHOTO_CANT_OPEN)).toBeInTheDocument();
  });

  it('revokes the URL on unmount', async () => {
    const { user, container, unmount } = open();
    await pickPhoto(user, container);
    unmount();
    expect(fakes.revokeObjectURL).toHaveBeenCalledWith('blob:fake-1');
  });

  it('ignores a photo that is prepared after unmount', async () => {
    let finish: (value: ReturnType<typeof preparedPhoto>) => void = () => undefined;
    vi.mocked(preparePhoto).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { user, container, unmount } = open();
    await user.upload(fileInput(container), new File(['x'], 'meal.jpg', { type: 'image/jpeg' }));
    unmount();
    await act(async () => {
      finish(preparedPhoto());
      await Promise.resolve();
    });
    expect(fakes.createObjectURL).not.toHaveBeenCalled();
  });

  it('ignores a photo that is prepared after a newer pick', async () => {
    const resolvers: ((value: ReturnType<typeof preparedPhoto>) => void)[] = [];
    vi.mocked(preparePhoto).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { user, container } = open();
    await user.upload(fileInput(container), new File(['1'], 'one.jpg', { type: 'image/jpeg' }));
    await user.upload(fileInput(container), new File(['2'], 'two.jpg', { type: 'image/jpeg' }));
    expect(resolvers).toHaveLength(2);
    await act(async () => {
      resolvers[1]?.(preparedPhoto());
      await Promise.resolve();
    });
    await screen.findByText(PHOTO_READY);
    await act(async () => {
      resolvers[0]?.(preparedPhoto());
      await Promise.resolve();
    });
    // Only the newer pick made an object URL.
    expect(fakes.createObjectURL).toHaveBeenCalledTimes(1);
  });
});

const ASSISTANTS: readonly [string, string][] = [
  ['ChatGPT', 'https://chatgpt.com'],
  ['Claude', 'https://claude.ai'],
  ['Gemini', 'https://gemini.google.com'],
];

function expectAssistantLinks(): void {
  for (const [name, href] of ASSISTANTS) {
    const link = screen.getByRole('link', { name: `${name}, opens in a new tab` });
    expect(link.getAttribute('href')).toBe(href);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  }
}

describe('Ask your AI: share flow (touch device that can share files)', () => {
  const share = { coarse: true, canShare: true } as const;

  it('shows three steps, and asks for a photo first without the photo buttons', () => {
    open(share);
    for (const [index, title] of ['Photo', 'Ask your AI', 'Paste the answer'].entries()) {
      expect(
        screen.getByRole('heading', { level: 2, name: `Step ${String(index + 1)} of 3: ${title}` }),
      ).toBeInTheDocument();
    }
    expect(screen.getByText('Choose a photo first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ASK_SHARE_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Save photo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: ASK_COPY_PROMPT })).toBeEnabled();
    expectAssistantLinks();
  });

  it('starts the prompt copy and the share in the same tap, and shares only the file', async () => {
    const { user, container } = open(share);
    await pickPhoto(user, container);
    // A copy that never settles proves the share does not wait for it.
    fakes.writeText.mockImplementation(() => {
      fakes.calls.push('writeText');
      return new Promise<void>(() => undefined);
    });
    await user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
    expect(fakes.calls).toEqual(['writeText', 'share']);
    expect(fakes.writeText).toHaveBeenCalledWith(ASK_AI_PROMPT);
    const arg: unknown = fakes.share.mock.calls[0]?.[0];
    expect(Object.keys(arg as object)).toEqual(['files']);
    const files = (arg as { files: File[] }).files;
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe('castiron-meal.jpg');
    expect(files[0]?.type).toBe('image/jpeg');
  });

  it('says Prompt copied, announces it, and clears the status after four seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { user, container } = open(share);
      await pickPhoto(user, container);
      await user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
      expect(await screen.findByText(PROMPT_COPIED)).toBeInTheDocument();
      expect(announcePolite).toHaveBeenCalledWith(PROMPT_COPIED);
      act(() => {
        vi.advanceTimersByTime(3900);
      });
      expect(screen.getByText(PROMPT_COPIED)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.queryByText(PROMPT_COPIED)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a closed share sheet (AbortError) adds no message and no announcement beyond the copy status', async () => {
    const { user, container } = open(share);
    await pickPhoto(user, container);
    fakes.share.mockImplementation(() => {
      fakes.calls.push('share');
      return Promise.reject(new DOMException('closed', 'AbortError'));
    });
    await user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
    expect(await screen.findByText(PROMPT_COPIED)).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(SHARE_FAILED)).not.toBeInTheDocument();
    expect(announceAssertive).not.toHaveBeenCalled();
    expect(vi.mocked(announcePolite).mock.calls.map(([text]) => text)).toContain(PROMPT_COPIED);
  });

  it('any other share rejection shows the share failure and announces it assertively', async () => {
    const { user, container } = open(share);
    await pickPhoto(user, container);
    fakes.share.mockImplementation(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    await user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
    expect(await screen.findByText(SHARE_FAILED)).toBeInTheDocument();
    expect(announceAssertive).toHaveBeenCalledWith(SHARE_FAILED);
    // Each part still works as its own tap.
    expect(screen.getByRole('button', { name: ASK_COPY_PROMPT })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Save photo' })).toBeInTheDocument();
  });

  it('a share that throws at once is a share failure too', async () => {
    const { user, container } = open(share);
    await pickPhoto(user, container);
    fakes.share.mockImplementation(() => {
      throw new TypeError('share unavailable');
    });
    await user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
    expect(await screen.findByText(SHARE_FAILED)).toBeInTheDocument();
  });

  it('a rejected or missing writeText shows the prompt-copy failure and announces it assertively', async () => {
    const first = open(share);
    await pickPhoto(first.user, first.container);
    fakes.writeText.mockImplementation(() =>
      Promise.reject(new DOMException('no', 'NotAllowedError')),
    );
    await first.user.click(screen.getByRole('button', { name: ASK_SHARE_BUTTON }));
    const failure = "Couldn't copy the prompt. Try again, or copy it from See the prompt.";
    expect(await screen.findByText(failure)).toBeInTheDocument();
    expect(announceAssertive).toHaveBeenCalledWith(failure);
    cleanup();
    restoreBrowser();

    const second = open({ ...share, clipboardText: false });
    await second.user.click(screen.getByRole('button', { name: ASK_COPY_PROMPT }));
    expect(await screen.findByText(failure)).toBeInTheDocument();
  });

  it('Copy prompt copies exactly the prompt; See the prompt shows it as plain text', async () => {
    const { user } = open(share);
    await user.click(screen.getByRole('button', { name: ASK_COPY_PROMPT }));
    expect(fakes.writeText).toHaveBeenCalledWith(ASK_AI_PROMPT);
    expect(await screen.findByText(PROMPT_COPIED)).toBeInTheDocument();

    const disclosure = screen.getByRole('button', { name: 'See the prompt' });
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    const prompt = document.querySelector<HTMLElement>('[data-ask-ai-prompt]');
    expect(prompt).toBeVisible();
    expect(prompt?.textContent).toBe(ASK_AI_PROMPT);
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    expect(prompt).not.toBeVisible();
  });

  it('Save photo is a download link to the thumbnail URL', async () => {
    const { user, container } = open(share);
    await pickPhoto(user, container);
    const link = screen.getByRole('link', { name: 'Save photo' });
    expect(link.getAttribute('href')).toBe('blob:fake-1');
    expect(link.getAttribute('download')).toBe('castiron-meal.jpg');
  });
});

describe('Ask your AI: copy-photo flow (desktop browsers that can write images)', () => {
  it('shows four steps and no Share photo unless the browser can share the file', async () => {
    const { user, container } = open({ canShare: false });
    for (const [index, title] of [
      'Photo',
      'Copy the photo',
      'Copy the prompt',
      'Paste the answer',
    ].entries()) {
      expect(
        screen.getByRole('heading', { level: 2, name: `Step ${String(index + 1)} of 4: ${title}` }),
      ).toBeInTheDocument();
    }
    expect(screen.getByText('Choose a photo first.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ASK_COPY_PHOTO })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: ASK_COPY_PROMPT })).toBeEnabled();
    expectAssistantLinks();
    await pickPhoto(user, container);
    expect(screen.getByRole('button', { name: ASK_COPY_PHOTO })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Share photo' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Save photo' })).toBeInTheDocument();
    expectAssistantLinks();
  });

  it('with a photo ready the step has one label, "Paste it into a new chat:", straight before the links', async () => {
    const { user, container } = open({ canShare: false });
    expect(screen.getByText('Open:')).toBeInTheDocument();
    await pickPhoto(user, container);
    expect(screen.queryByText('Open:')).not.toBeInTheDocument();
    const label = screen.getByText('Paste it into a new chat:');
    const links = within(label.parentElement as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'ChatGPT, opens in a new tab',
      'Claude, opens in a new tab',
      'Gemini, opens in a new tab',
    ]);
    expect(
      label.compareDocumentPosition(links[0] as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('Copy photo writes one ClipboardItem with an image/png promise inside the tap', async () => {
    const { user, container } = open({ canShare: false });
    await pickPhoto(user, container);
    await user.click(screen.getByRole('button', { name: ASK_COPY_PHOTO }));
    expect(fakes.write).toHaveBeenCalledTimes(1);
    expect(fakes.items).toHaveLength(1);
    expect(Object.keys(fakes.items[0]?.data ?? {})).toEqual(['image/png']);
    expect(fakes.items[0]?.data['image/png']).toBeInstanceOf(Promise);
    expect(toPng).toHaveBeenCalledWith(expect.objectContaining({ name: 'castiron-meal.jpg' }));
    expect(await screen.findByText('Photo copied.')).toBeInTheDocument();
    expect(announcePolite).toHaveBeenCalledWith('Photo copied.');
  });

  it('a failed photo copy (write rejects, or the PNG cannot be made) shows the photo-copy failure', async () => {
    const failure = "Couldn't copy the photo. Save it instead, then attach it in the chat.";
    const first = open({ canShare: false });
    await pickPhoto(first.user, first.container);
    fakes.write.mockImplementation(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    await first.user.click(screen.getByRole('button', { name: ASK_COPY_PHOTO }));
    expect(await screen.findByText(failure)).toBeInTheDocument();
    expect(announceAssertive).toHaveBeenCalledWith(failure);
    cleanup();
    restoreBrowser();

    const second = open({ canShare: false });
    await pickPhoto(second.user, second.container);
    vi.mocked(toPng).mockImplementation(() => Promise.reject(new Error('no png')));
    fakes.write.mockImplementation(async (items: unknown[]) => {
      await (items[0] as { data: Record<string, Promise<Blob>> }).data['image/png'];
    });
    await second.user.click(screen.getByRole('button', { name: ASK_COPY_PHOTO }));
    expect(await screen.findByText(failure)).toBeInTheDocument();
  });

  it('a write that throws at once is a photo-copy failure', async () => {
    const { user, container } = open({ canShare: false });
    await pickPhoto(user, container);
    fakes.write.mockImplementation(() => {
      throw new TypeError('write unavailable');
    });
    await user.click(screen.getByRole('button', { name: ASK_COPY_PHOTO }));
    expect(
      await screen.findByText(
        "Couldn't copy the photo. Save it instead, then attach it in the chat.",
      ),
    ).toBeInTheDocument();
  });

  it('Share photo shows when the file can be shared and shares only the file', async () => {
    const { user, container } = open({ canShare: true });
    await pickPhoto(user, container);
    await user.click(screen.getByRole('button', { name: 'Share photo' }));
    expect(fakes.share).toHaveBeenCalledTimes(1);
    const arg: unknown = fakes.share.mock.calls[0]?.[0];
    expect(Object.keys(arg as object)).toEqual(['files']);
    // The probe with the real photo, after the empty one.
    const probed = fakes.canShare.mock.calls.map(([data]) => data?.files?.[0]?.size);
    expect(probed[0]).toBe(0);
    expect(probed.at(-1)).toBeGreaterThan(0);
  });

  it('a closed share sheet on Share photo says nothing; another failure is announced', async () => {
    const { user, container } = open({ canShare: true });
    await pickPhoto(user, container);
    fakes.share.mockImplementation(() => Promise.reject(new DOMException('closed', 'AbortError')));
    await user.click(screen.getByRole('button', { name: 'Share photo' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(SHARE_FAILED)).not.toBeInTheDocument();
    expect(announceAssertive).not.toHaveBeenCalled();
    fakes.share.mockImplementation(() => Promise.reject(new Error('boom')));
    await user.click(screen.getByRole('button', { name: 'Share photo' }));
    expect(await screen.findByText(SHARE_FAILED)).toBeInTheDocument();
    expect(announceAssertive).toHaveBeenCalledWith(SHARE_FAILED);
  });

  it('Copy prompt works before a photo exists', async () => {
    const { user } = open({ canShare: false });
    await user.click(screen.getByRole('button', { name: ASK_COPY_PROMPT }));
    expect(fakes.writeText).toHaveBeenCalledWith(ASK_AI_PROMPT);
    expect(await screen.findByText(PROMPT_COPIED)).toBeInTheDocument();
  });
});

describe('Ask your AI: basic flow (no image clipboard)', () => {
  it('shows three steps with Save photo, Copy prompt and the links, and no copy-photo or share button', async () => {
    const { user, container } = open({ canWriteImage: false, canShare: false });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Step 2 of 3: Ask your AI' }),
    ).toBeVisible();
    expect(screen.getByText(/^Save the photo and attach it to a new chat/)).toBeInTheDocument();
    await pickPhoto(user, container);
    expect(screen.queryByRole('button', { name: ASK_COPY_PHOTO })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: ASK_SHARE_BUTTON })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Save photo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ASK_COPY_PROMPT })).toBeEnabled();
    expectAssistantLinks();
  });

  it('a touch device that cannot share files and cannot write images gets the basic flow', () => {
    open({ coarse: true, canShare: false, canWriteImage: false });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Step 2 of 3: Ask your AI' }),
    ).toBeVisible();
  });
});

describe('Ask your AI: paste step', () => {
  async function paste(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
    await user.click(box());
    await user.paste(text);
  }

  async function find(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
  }

  it('Paste fills the box with the clipboard text and finds foods at once', async () => {
    const { user } = open();
    fakes.readText.mockImplementation(() => Promise.resolve(ANSWER));
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    await waitFor(() => {
      expect(box()).toHaveValue(ANSWER);
    });
    const heading = await screen.findByRole('heading', { level: 2, name: 'Check the foods (4)' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
  });

  it('a blank clipboard shows the empty hint and focuses the box', async () => {
    const { user } = open();
    fakes.readText.mockImplementation(() => Promise.resolve('  \n '));
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(
      await screen.findByText('Your clipboard is empty. Copy the answer in your AI app first.'),
    ).toBeInTheDocument();
    expect(box()).toHaveFocus();
    expect(screen.queryByRole('heading', { name: /^Check the foods/ })).not.toBeInTheDocument();
  });

  it('a blocked paste focuses the box and shows the desktop or the touch wording', async () => {
    const desktop = open();
    fakes.readText.mockImplementation(() =>
      Promise.reject(new DOMException('no', 'NotAllowedError')),
    );
    await desktop.user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(
      await screen.findByText('Click in the box and press Ctrl+V (⌘V on a Mac).'),
    ).toBeInTheDocument();
    expect(box()).toHaveFocus();
    cleanup();
    restoreBrowser();

    const touch = open({ coarse: true });
    fakes.readText.mockImplementation(() =>
      Promise.reject(new DOMException('no', 'NotAllowedError')),
    );
    await touch.user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(
      await screen.findByText('Touch and hold in the box, then tap Paste.'),
    ).toBeInTheDocument();
    expect(box()).toHaveFocus();
    cleanup();
    restoreBrowser();

    const missing = open({ clipboardText: false });
    await missing.user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(
      await screen.findByText('Click in the box and press Ctrl+V (⌘V on a Mac).'),
    ).toBeInTheDocument();
  });

  it('a readText that throws at once is a blocked paste', async () => {
    const { user } = open();
    fakes.readText.mockImplementation(() => {
      throw new TypeError('readText unavailable');
    });
    await user.click(screen.getByRole('button', { name: 'Paste' }));
    expect(
      await screen.findByText('Click in the box and press Ctrl+V (⌘V on a Mac).'),
    ).toBeInTheDocument();
  });

  it('the box has six rows, no length limit, and keeps a long paste whole', async () => {
    const { user } = open();
    expect(box()).toHaveAttribute('rows', '6');
    expect(box()).not.toHaveAttribute('maxlength');
    const long = 'x'.repeat(10_001);
    await paste(user, long);
    expect(box()).toHaveValue(long);
  });

  it.each([
    ['', "There's no answer to read yet. Paste your AI's answer into the box."],
    [
      'x'.repeat(10_001),
      'That answer is over 10,000 characters. Copy just the food list and paste it again.',
    ],
    [
      'The meal looks lovely.',
      'No foods with grams or ml found in this answer. Ask your AI to answer in the format from the prompt, or describe the meal instead.',
    ],
    [
      Array.from({ length: 51 }, () => '10 g rice').join('\n'),
      'That answer lists more than 50 foods. Paste up to 50 at a time.',
    ],
  ])(
    'an answer problem shows its message under the box and focuses it (%#)',
    async (text, message) => {
      const { user } = open();
      if (text !== '') await paste(user, text);
      await find(user);
      const error = await screen.findByText(message);
      expect(box()).toHaveFocus();
      expect(box()).toBeInvalid();
      const describedBy = box().getAttribute('aria-describedby') ?? '';
      expect(
        describedBy.split(' ').some((id) => document.getElementById(id)?.contains(error)),
      ).toBe(true);
      expect(screen.queryByRole('heading', { name: /^Check the foods/ })).not.toBeInTheDocument();
    },
  );

  it('an answer problem leaves an earlier review as it was', async () => {
    const { user } = open();
    await paste(user, ANSWER);
    await find(user);
    await screen.findByRole('heading', { name: 'Check the foods (4)' });
    await user.clear(box());
    await find(user);
    expect(
      await screen.findByText(
        "There's no answer to read yet. Paste your AI's answer into the box.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check the foods (4)' })).toBeInTheDocument();
    expect(screen.getAllByTestId('multi-add-line')).toHaveLength(4);
  });

  it('Describe instead offers itself after an answer with no foods', async () => {
    const { user } = open();
    await paste(user, 'Looks tasty.');
    await find(user);
    await screen.findByText(/^No foods with grams or ml found/);
    const buttons = screen.getAllByRole('button', { name: 'Describe instead' });
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    await user.click(buttons[0] as HTMLElement);
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { quickMode: 'multi' },
    });
  });

  it('Ctrl+Enter and Cmd+Enter find foods; Enter alone only adds a line', async () => {
    const first = open();
    await first.user.click(box());
    await first.user.keyboard('150 g chicken{Enter}');
    expect(box()).toHaveValue('150 g chicken\n');
    expect(screen.queryByRole('heading', { name: /^Check the foods/ })).not.toBeInTheDocument();
    await first.user.keyboard('{Control>}{Enter}{/Control}');
    expect(await screen.findByRole('heading', { name: 'Check the foods (1)' })).toBeInTheDocument();
    cleanup();
    restoreBrowser();

    const second = open();
    await second.user.click(box());
    await second.user.keyboard('100 g rice{Meta>}{Enter}{/Meta}');
    expect(await screen.findByRole('heading', { name: 'Check the foods (1)' })).toBeInTheDocument();
  });

  it('shows the shortcut hint as hidden decoration', () => {
    open();
    const hint = document.querySelector('kbd');
    expect(hint).toHaveAttribute('aria-hidden', 'true');
    expect(hint?.textContent).toMatch(/^(⌘|Ctrl) Enter$/);
  });
});

describe('Ask your AI: review', () => {
  async function review(options: BrowserOptions = {}, answer = ANSWER) {
    const opened = open(options);
    await opened.user.click(box());
    await opened.user.paste(answer);
    await opened.user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('heading', { name: /^Check the foods/ });
    await screen.findAllByTestId('multi-add-line');
    return opened;
  }

  it('shows one heading with focus, the estimate note, and a chip on every row', async () => {
    await review();
    const heading = screen.getByRole('heading', { level: 2, name: 'Check the foods (4)' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(screen.getAllByRole('heading', { name: /^Check the foods/ })).toHaveLength(1);
    expect(screen.getByRole('note')).toHaveTextContent(ESTIMATE_NOTE);
    const rows = screen.getAllByTestId('multi-add-line');
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row.querySelector('[data-estimate-chip]')).toHaveTextContent('AI estimate');
    }
    for (const index of [1, 2, 3, 4]) {
      expect(
        screen.getByRole('textbox', {
          name: new RegExp(`^Line ${String(index)}\\s*, AI estimate$`),
        }),
      ).toBeInTheDocument();
    }
  });

  it('announces how many foods are ready, and scrolls the review into view', async () => {
    await review();
    expect(announcePolite).toHaveBeenCalledWith(reviewReadyAnnouncement(3, 4));
    expect(fakes.scrollIntoView).toHaveBeenCalledWith({
      block: 'start',
      behavior: 'smooth',
    });
  });

  it('scrolls without animation when the person prefers reduced motion', async () => {
    await review({ reducedMotion: true });
    expect(fakes.scrollIntoView).toHaveBeenCalledWith({
      block: 'start',
      behavior: 'auto',
    });
  });

  it('lists skipped lines behind a Show skipped lines button with the reason', async () => {
    const { user } = await review();
    expect(screen.getByText('Skipped 1 line.')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Show skipped lines' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Skipped lines' })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide skipped lines' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const list = screen.getByRole('list', { name: 'Skipped lines' });
    expect(within(list).getByText(/Steamed carrots/)).toBeInTheDocument();
    expect(within(list).getByText(/No grams or ml/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hide skipped lines' }));
    expect(screen.queryByRole('list', { name: 'Skipped lines' })).not.toBeInTheDocument();
  });

  it('says Skipped N lines for several skipped lines', async () => {
    await review({}, ['```', '100 g rice', 'Salad', 'Bread (slice)', '```'].join('\n'));
    expect(screen.getByText('Skipped 2 lines.')).toBeInTheDocument();
  });

  it('shows no skipped control when nothing was skipped', async () => {
    await review({}, '100 g rice');
    expect(screen.queryByText(/^Skipped/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /skipped lines/ })).not.toBeInTheDocument();
  });

  it('shows markup in an answer as plain text, never as elements', async () => {
    await review({}, '<b>100 g rice</b>\n<img src=x onerror=alert(1)> 50 g chicken\n**20 g oil**');
    const page = screen.getByTestId('ask-ai-page');
    expect(page.querySelector('b, i, img, script')).toBeNull();
    expect(page.querySelector('[onerror]')).toBeNull();
  });

  it('Find foods again replaces the review', async () => {
    const { user } = await review();
    await user.clear(box());
    await user.click(box());
    await user.paste('100 g rice');
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
    expect(await screen.findByRole('heading', { name: 'Check the foods (1)' })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByTestId('multi-add-line')).toHaveLength(1);
    });
    expect(screen.getAllByRole('heading', { name: /^Check the foods/ })).toHaveLength(1);
  });

  it('Add all counts only the ready rows and leaves a line that needs a fix out', async () => {
    await review();
    expect(screen.getByRole('button', { name: 'Add all (3)' })).toBeEnabled();
    expect(screen.getByText(LEFT_OUT_NOTE)).toBeInTheDocument();
  });

  it('Add all is disabled when no row is ready', async () => {
    await review({}, '100 g gochujang');
    const button = screen.getByRole('button', { name: 'Add all (0)' });
    expect(button).toBeDisabled();
  });

  it('shows the match failure when the search cannot answer', async () => {
    const opened = open();
    const search = installFakeSearch();
    search.mockImplementation(() => Promise.reject(new Error('worker')));
    await opened.user.click(box());
    await opened.user.paste('100 g rice');
    await opened.user.click(screen.getByRole('button', { name: 'Find foods' }));
    expect(await screen.findByText(MATCH_FAILED)).toBeInTheDocument();
  });
});

describe('Ask your AI: saving', () => {
  async function reviewed() {
    const opened = open();
    await opened.user.click(box());
    await opened.user.paste(ANSWER);
    await opened.user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('button', { name: 'Add all (3)' });
    return opened;
  }

  function writtenOps() {
    return vi.mocked(putMany).mock.calls.map((call) => call[0]);
  }

  it('writes every ready row in one call, flagged as an estimate with one shared group', async () => {
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const [ops] = writtenOps();
    expect(ops).toHaveLength(3);
    const records = (ops ?? []).map((op) => {
      expect(op.op).toBe('put');
      return (op as unknown as { record: Record<string, unknown> }).record;
    });
    const groups = new Set(records.map((record) => JSON.stringify(record['group'])));
    expect(groups.size).toBe(1);
    const group = records[0]?.['group'] as { id: string; label: string };
    expect(group.label).toBe('AI estimate');
    expect(group.id).toMatch(/^[0-9a-f-]{36}$/);
    for (const record of records) {
      expect(record['flags']).toMatchObject({ estimated: true });
      expect(record['day']).toBe(DAY);
      expect(record['sectionId']).toBe(sectionId);
    }
    expect(records.map((record) => record['name'] as string)).toEqual([
      'Rice, white, cooked',
      'Oil, olive',
      'Chicken breast, grilled',
    ]);
  });

  it('goes back to the diary, and the Undo toast names the place and removes all rows', async () => {
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith({ href: `/food/${DAY}` });
    });
    const toast = vi.mocked(pushToast).mock.calls.at(-1)?.[0] as {
      message: string;
      variant: string;
      action: { label: string; onAction: () => void };
    };
    expect(toast.variant).toBe('undo');
    expect(toast.message).toMatch(/^Added 3 foods to /);
    expect(toast.action.label).toBe('Undo');
    toast.action.onAction();
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(2);
    });
    const removes = writtenOps()[1] ?? [];
    expect(removes).toHaveLength(3);
    expect(removes.every((op) => op.op === 'remove')).toBe(true);
  });

  it('a second tap while the write is running saves once', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(putMany).mockImplementationOnce(
      () =>
        new Promise<[]>((resolve) => {
          finish = () => {
            resolve([]);
          };
        }),
    );
    const { user } = await reviewed();
    const add = screen.getByRole('button', { name: 'Add all (3)' });
    await user.click(add);
    await user.click(add);
    expect(putMany).toHaveBeenCalledTimes(1);
    expect(add).toBeDisabled();
    finish();
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
  });

  it('a failed write keeps the review, does not leave the page and re-enables Add all', async () => {
    vi.mocked(putMany).mockImplementationOnce(() => Promise.reject(new Error('disk full')));
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add all (3)' })).toBeEnabled();
    });
    expect(navigateMock).not.toHaveBeenCalled();
    expect(screen.getAllByTestId('multi-add-line')).toHaveLength(4);
    const undo = vi.mocked(pushToast).mock.calls.filter(([toast]) => toast.variant === 'undo');
    expect(undo).toHaveLength(0);
  });

  it('removing a row leaves it out of the save', async () => {
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }));
    await user.click(screen.getByRole('button', { name: 'Add all (2)' }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(writtenOps()[0]).toHaveLength(2);
  });
});

describe('Ask your AI: page', () => {
  it('Back returns to the Quick tab and asks for focus on Ask AI', async () => {
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Back to Quick add' }));
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { focusAskAi: true },
    });
  });

  it('names the section and the day under the title', () => {
    open();
    const section = settings.diary.sections[1];
    expect(screen.getByText(new RegExp(`^${section?.name ?? ''} · `))).toBeInTheDocument();
  });

  it('falls back to the time-of-day section for an unknown ?section=', async () => {
    sectionId = 'no-such-section';
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Back to Quick add' }));
    const href = String(
      (navigateMock.mock.calls.at(-1)?.[0] as { href: string } | undefined)?.href,
    );
    expect(href).toMatch(new RegExp(`^/food/${DAY}/add\\?section=[^&]+&tab=quick$`));
    expect(href).not.toContain('no-such-section');
  });

  it('Timeline mode has no section: the links leave it out', async () => {
    settings = { ...settings, diary: { ...settings.diary, mode: 'timeline' } };
    const opened = open();
    cleanup();
    render(<AskAiPage day={DAY} search={{}} />);
    await opened.user.click(screen.getByRole('button', { name: 'Back to Quick add' }));
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?tab=quick`,
      replace: true,
      state: { focusAskAi: true },
    });
  });

  it('is the page h1 on iPhone and an h2 in the desktop pane', () => {
    open();
    expect(screen.getByRole('heading', { level: 1, name: 'Ask your AI' })).toBeInTheDocument();
    cleanup();
    restoreBrowser();
    open({ desktop: true });
    expect(screen.getByRole('heading', { level: 2, name: 'Ask your AI' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('names the back button after returnTab and returns focus after Continue (B16 m2, n1)', async () => {
    const cases = [
      ['search', 'Back to Search'],
      ['recent', 'Back to Recent'],
      ['frequent', 'Back to Frequent'],
      ['mine', 'Back to Mine'],
      ['quick', 'Back to Quick add'],
    ] as const;

    for (const [tab, expectedLabel] of cases) {
      routerState.current = { askAiReturnTab: tab };
      try {
        const { user } = open({ notice: true });
        await user.click(await screen.findByRole('button', { name: 'Continue' }));
        const backBtn = screen.getByRole('button', { name: expectedLabel });
        await user.click(backBtn);
        expect(navigateMock).toHaveBeenLastCalledWith({
          href: `/food/${DAY}/add?section=${sectionId}&tab=${tab}`,
          replace: true,
          state: { focusAskAi: true },
        });
      } finally {
        cleanup();
        restoreBrowser();
        window.localStorage.removeItem(NOTICE_KEY);
        routerState.current = {};
      }
    }

    routerState.current = { askAiReturnTab: 'invalid-tab' };
    try {
      const { user } = open();
      const backBtn = screen.getByRole('button', { name: 'Back to Search' });
      await user.click(backBtn);
      expect(navigateMock).toHaveBeenLastCalledWith({
        href: `/food/${DAY}/add?section=${sectionId}&tab=search`,
        replace: true,
        state: { focusAskAi: true },
      });
    } finally {
      routerState.current = {};
    }
  });

  it('puts the step and review headings one level below the page title: h2 on iPhone, h3 in the desktop pane', async () => {
    async function headingLevels(options: BrowserOptions) {
      const { user } = open(options);
      await user.click(box());
      await user.paste(ANSWER);
      await user.click(screen.getByRole('button', { name: 'Find foods' }));
      await screen.findByRole('heading', { name: /^Check the foods/ });
      const entries = screen
        .getAllByRole('heading')
        .map((heading) => `${heading.tagName}:${heading.textContent}`);
      cleanup();
      restoreBrowser();
      return entries;
    }
    const names = [
      'Ask your AI',
      '1Step 1 of 4:  Photo',
      '2Step 2 of 4:  Copy the photo',
      '3Step 3 of 4:  Copy the prompt',
      '4Step 4 of 4:  Paste the answer',
      'Check the foods (4)',
    ];
    const levelled = (levels: readonly string[]) =>
      levels.map((level, index) => `${level}:${names[index] ?? ''}`);
    expect(await headingLevels({})).toEqual(levelled(['H1', 'H2', 'H2', 'H2', 'H2', 'H2']));
    expect(await headingLevels({ desktop: true })).toEqual(
      levelled(['H2', 'H3', 'H3', 'H3', 'H3', 'H3']),
    );
  });

  it('Describe instead opens Multi-Add on the Quick tab', async () => {
    const { user } = open();
    await user.click(screen.getByRole('button', { name: 'Describe instead' }));
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?section=${sectionId}&tab=quick`,
      replace: true,
      state: { quickMode: 'multi' },
    });
  });
});

describe('Ask your AI: Numbers-light and nothing sent or kept', () => {
  async function reviewed(options: BrowserOptions = {}) {
    const opened = open(options);
    await opened.user.click(box());
    await opened.user.paste(ANSWER);
    await opened.user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('button', { name: 'Add all (3)' });
    return opened;
  }

  /** Text and accessible names of everything outside the answer box, which holds the pasted answer. */
  function visibleText(): string {
    const page = screen.getByTestId('ask-ai-page').cloneNode(true) as HTMLElement;
    for (const node of page.querySelectorAll('textarea')) node.remove();
    const names = [...page.querySelectorAll('[aria-label]')].map(
      (node) => node.getAttribute('aria-label') ?? '',
    );
    return `${page.textContent}\n${names.join('\n')}`;
  }

  it('shows no kcal or kJ anywhere in the page outside the box when Numbers-light is on', async () => {
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    await reviewed();
    expect(visibleText()).not.toMatch(/kcal|kJ/i);
    cleanup();
    restoreBrowser();
    const kj = open({}).user;
    expect(kj).toBeTruthy();
    expect(visibleText()).not.toMatch(/kcal|kJ/i);
  });

  it('shows no energy word or number in the review rows or the skipped list for labelled energy notes', async () => {
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    const { user } = open();
    await user.click(box());
    await user.paste(LABELLED_ANSWER);
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('button', { name: 'Add all (3)' });
    await user.click(screen.getByRole('button', { name: 'Show skipped lines' }));
    const review = document.querySelector<HTMLElement>('[data-ask-ai-review]');
    if (!review) throw new Error('no review');
    const rowText = [...review.querySelectorAll('textarea, input')].map(
      (field) => (field as HTMLInputElement).value,
    );
    const skipped = within(screen.getByRole('list', { name: 'Skipped lines' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(skipped).toEqual(['Steamed carrots · No grams or ml', 'Soup · No grams or ml']);
    expect(rowText.some((value) => /rice/i.test(value))).toBe(true);
    for (const text of [...rowText, ...skipped]) {
      expect(text).not.toMatch(/kcal|kJ|calorie|energy|\b(?:230|260|35|180|690|120)\b/i);
    }
    // The prompt step says "No calories" on purpose, so the page as a whole is checked for units only.
    expect(visibleText()).not.toMatch(/kcal|kJ/i);
  });

  it("shows the matched foods' energy only through B5a when Numbers-light is off", async () => {
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: false } };
    await reviewed();
    expect(visibleText()).toMatch(/kcal/);
  });

  it('makes no request of any kind', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network')));
    vi.stubGlobal('fetch', fetchSpy);
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
    const xhr = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    delete (navigator as unknown as Record<string, unknown>)['sendBeacon'];
  });

  it('keeps nothing but the notice key, through a photo, an answer and a save', async () => {
    const { user, container } = open({ notice: true });
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await pickPhoto(user, container);
    await user.click(box());
    await user.paste(ANSWER);
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
    await user.click(await screen.findByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    const keys = Array.from({ length: window.localStorage.length }, (_, i) =>
      window.localStorage.key(i),
    );
    expect(keys).toEqual([NOTICE_KEY]);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });

  it('makes no console calls', async () => {
    const calls = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    const { user } = await reviewed();
    await user.click(screen.getByRole('button', { name: 'Add all (3)' }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalled();
    });
    for (const spy of calls) expect(spy).not.toHaveBeenCalled();
  });
});

describe('Ask your AI: accessibility', () => {
  it('has no axe violations before a photo, with a photo, and with a review', async () => {
    const { user, container } = open();
    await expectAccessible(container);
    await pickPhoto(user, container);
    await expectAccessible(container);
    await user.click(box());
    await user.paste(ANSWER);
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('button', { name: 'Add all (3)' });
    await expectAccessible(container);
    await user.click(screen.getByRole('button', { name: 'Show skipped lines' }));
    await expectAccessible(container);
  });

  it('has no axe violations in the copy-photo and basic flows', async () => {
    const first = open({ canWriteImage: true });
    await pickPhoto(first.user, first.container);
    await expectAccessible(first.container);
    cleanup();
    restoreBrowser();
    const second = open({ canWriteImage: false, canShare: false });
    await pickPhoto(second.user, second.container);
    await expectAccessible(second.container);
  });

  it('has no axe violations with the notice open', async () => {
    open({ notice: true });
    const dialog = await screen.findByRole('dialog');
    await expectAccessible(dialog);
  });

  it('wraps its heading (no truncate) and renders at most one primary button in ready and review states (Q3-2-13, Q3-2-15)', async () => {
    const { user, container } = open();
    const heading = screen.getByRole('heading', { level: 1, name: 'Ask your AI' });
    expect(heading.className).not.toMatch(/\btruncate\b/);

    const countPrimary = () =>
      [...container.querySelectorAll('button')].filter((b) => b.className.includes('bg-accent'))
        .length;
    expect(countPrimary()).toBeLessThanOrEqual(1);

    await user.click(box());
    await user.paste(ANSWER);
    await user.click(screen.getByRole('button', { name: 'Find foods' }));
    await screen.findByRole('button', { name: 'Add all (3)' });
    expect(countPrimary()).toBeLessThanOrEqual(1);
  });

  it('returns to the originating AddTab with focusAskAi and falls back to search (M1)', async () => {
    for (const tab of ['search', 'recent', 'frequent', 'mine', 'quick'] as const) {
      routerState.current = { askAiReturnTab: tab };
      try {
        const { user } = open({ notice: true });
        await user.click(await screen.findByRole('button', { name: 'Not now' }));
        expect(navigateMock).toHaveBeenLastCalledWith({
          href: `/food/${DAY}/add?section=${sectionId}&tab=${tab}`,
          replace: true,
          state: { focusAskAi: true },
        });
      } finally {
        cleanup();
        restoreBrowser();
        window.localStorage.removeItem(NOTICE_KEY);
        routerState.current = {};
      }
    }

    routerState.current = { askAiReturnTab: 'not-a-tab' };
    try {
      const { user } = open({ notice: true });
      await user.click(await screen.findByRole('button', { name: 'Not now' }));
      expect(navigateMock).toHaveBeenLastCalledWith({
        href: `/food/${DAY}/add?section=${sectionId}&tab=search`,
        replace: true,
        state: { focusAskAi: true },
      });
    } finally {
      routerState.current = {};
    }
  });
});
