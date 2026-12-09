import { StrictMode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomFood } from '@castiron/core/schema';
import { defaultSettings, put, putMany, useByIndex, useRecord, useSettings } from '@/db';
import { RETURN_TO_MAX } from '../../returnTo';
import { LIBRARY_COPY } from '../copy';
import { FoodsRoute } from '../LibraryPage';
import { ID, testFood } from '../testRecords';
import { dropDraft, recallDraft } from './draftStore';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted(
  (): {
    params: Record<string, string>;
    search: Record<string, unknown>;
    state: Record<string, unknown>;
  } => ({ params: {}, search: {}, state: {} }),
);

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: () => routerState.params,
  useSearch: () => routerState.search,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: routerState.state };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useByIndex: vi.fn(),
  useRecord: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve([])),
  getRecord: vi.fn(() => Promise.resolve(undefined)),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

vi.mock('../../useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaQuery: vi.fn(() => false),
}));

const GOOD_CODE = '4006381333931';
let foods: readonly CustomFood[];

beforeEach(() => {
  foods = [];
  routerState.params = {};
  routerState.search = {};
  routerState.state = {};
  navigateMock.mockReset();
  vi.mocked(put).mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useByIndex).mockImplementation(((table: string) =>
    table === 'customFoods' ? foods : []) as never);
  vi.mocked(useRecord).mockImplementation(((table: string, id: string | null) => {
    if (id === null || table !== 'customFoods') return null;
    return foods.find((row) => row.id === id) ?? null;
  }) as never);
  dropDraft('/food/library/foods/new');
  dropDraft(`/food/library/foods/${ID}`);
});

afterEach(cleanup);

/** The URL the scanner was opened with, and the path it was told to return to. */
function scannerCall(): { readonly scanPath: string; readonly back: URL } {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  const href = typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
  const url = new URL(href, 'http://app.test');
  const returnTo = url.searchParams.get('returnTo') ?? '';
  return { scanPath: url.pathname, back: new URL(returnTo, 'http://app.test') };
}

const nameBox = () => screen.getByRole('textbox', { name: /^Name/u });
const barcodeBox = () => screen.getByRole('textbox', { name: /Barcode/u });
const scanButton = () => screen.getByRole('button', { name: LIBRARY_COPY.scanLabel });

describe('[Scan] on a new food', () => {
  it('returns to the creator, and the form comes back with what was typed plus the scanned barcode', async () => {
    routerState.params = { id: 'new' };
    const first = render(<FoodsRoute />);
    await userEvent.type(nameBox(), 'Oat bar');
    await userEvent.click(scanButton());
    const { scanPath, back } = scannerCall();
    expect(scanPath).toMatch(/^\/food\/\d{4}-\d{2}-\d{2}\/scan$/u);
    expect(back.pathname).toBe('/food/library/foods/new');
    first.unmount();

    routerState.search = { barcode: GOOD_CODE };
    render(<FoodsRoute />);
    expect(nameBox()).toHaveValue('Oat bar');
    expect(barcodeBox()).toHaveValue(GOOD_CODE);
  });

  it('uses the kept draft once, also under StrictMode', async () => {
    routerState.params = { id: 'new' };
    const first = render(<FoodsRoute />);
    await userEvent.type(nameBox(), 'Oat bar');
    await userEvent.click(scanButton());
    first.unmount();

    routerState.search = { barcode: GOOD_CODE };
    const second = render(
      <StrictMode>
        <FoodsRoute />
      </StrictMode>,
    );
    expect(nameBox()).toHaveValue('Oat bar');
    expect(recallDraft('/food/library/foods/new')).toBeUndefined();
    second.unmount();

    render(<FoodsRoute />);
    expect(nameBox()).toHaveValue('');
  });

  it('drops the kept draft on Cancel', async () => {
    routerState.params = { id: 'new' };
    render(<FoodsRoute />);
    await userEvent.type(nameBox(), 'Oat bar');
    await userEvent.click(scanButton());
    expect(recallDraft('/food/library/foods/new')).toBeDefined();
    await userEvent.click(screen.getByRole('link', { name: LIBRARY_COPY.backAria.foods }));
    expect(recallDraft('/food/library/foods/new')).toBeUndefined();
  });

  it('keeps fixEntryId and the outer returnTo for the Fix flow', async () => {
    routerState.params = { id: 'new' };
    routerState.search = { fixEntryId: ID, returnTo: '/food/2026-12-07' };
    render(<FoodsRoute />);
    await userEvent.click(scanButton());
    const { back } = scannerCall();
    expect(back.pathname).toBe('/food/library/foods/new');
    expect(back.searchParams.get('fixEntryId')).toBe(ID);
    expect(back.searchParams.get('returnTo')).toBe('/food/2026-12-07');
  });

  it('drops the outer returnTo, never the entry, when the URL would be too long for the scanner', async () => {
    routerState.params = { id: 'new' };
    routerState.search = {
      fixEntryId: ID,
      returnTo: `/food/2026-12-07?x=${'a'.repeat(RETURN_TO_MAX - 40)}`,
    };
    render(<FoodsRoute />);
    await userEvent.click(scanButton());
    const { back } = scannerCall();
    expect(back.searchParams.get('fixEntryId')).toBe(ID);
    expect(back.searchParams.has('returnTo')).toBe(false);
  });
});

describe('[Scan] on an existing food', () => {
  beforeEach(() => {
    foods = [testFood()];
    routerState.params = { id: ID };
  });

  it('returns to the same food, with its list search, not to the creator', async () => {
    routerState.search = { q: 'gra', archived: '1' };
    render(<FoodsRoute />);
    await userEvent.click(scanButton());
    const { back } = scannerCall();
    expect(back.pathname).toBe(`/food/library/foods/${ID}`);
    expect(back.searchParams.get('q')).toBe('gra');
    expect(back.searchParams.get('archived')).toBe('1');
  });

  it('comes back with the edits and the scanned barcode, and Save updates the same record', async () => {
    const first = render(<FoodsRoute />);
    await userEvent.clear(nameBox());
    await userEvent.type(nameBox(), 'Granola crunch');
    await userEvent.click(scanButton());
    first.unmount();

    routerState.search = { barcode: GOOD_CODE };
    render(<FoodsRoute />);
    expect(nameBox()).toHaveValue('Granola crunch');
    expect(barcodeBox()).toHaveValue(GOOD_CODE);

    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.save }));
    await vi.waitFor(() => {
      expect(put).toHaveBeenCalledTimes(1);
    });
    expect(putMany).not.toHaveBeenCalled();
    const [table, fields] = vi.mocked(put).mock.calls[0] ?? [];
    expect(table).toBe('customFoods');
    expect(fields).toMatchObject({ id: ID, name: 'Granola crunch', barcode: '04006381333931' });
    expect(recallDraft(`/food/library/foods/${ID}`)).toBeUndefined();
  });

  it('drops the kept draft on Cancel and on Save', async () => {
    const key = `/food/library/foods/${ID}`;
    const first = render(<FoodsRoute />);
    await userEvent.type(nameBox(), ' 2');
    await userEvent.click(scanButton());
    expect(recallDraft(key)).toBeDefined();
    await userEvent.click(screen.getByRole('link', { name: LIBRARY_COPY.backAria.foods }));
    expect(recallDraft(key)).toBeUndefined();
    first.unmount();

    render(<FoodsRoute />);
    await userEvent.click(scanButton());
    expect(recallDraft(key)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.save }));
    await vi.waitFor(() => {
      expect(recallDraft(key)).toBeUndefined();
    });
  });

  it('uses the kept draft once: the next opening starts from the stored food', async () => {
    const first = render(<FoodsRoute />);
    await userEvent.type(nameBox(), ' 2');
    await userEvent.click(scanButton());
    first.unmount();
    const second = render(<FoodsRoute />);
    expect(nameBox()).toHaveValue('Granola 2');
    second.unmount();
    render(<FoodsRoute />);
    expect(nameBox()).toHaveValue('Granola');
  });

  it('fills only an empty Barcode field from ?barcode= when nothing was kept', () => {
    routerState.search = { barcode: GOOD_CODE };
    const first = render(<FoodsRoute />);
    expect(barcodeBox()).toHaveValue(GOOD_CODE);
    first.unmount();

    foods = [testFood({ barcode: '04006381333931' })];
    routerState.search = { barcode: '5000112637922' };
    render(<FoodsRoute />);
    expect(barcodeBox()).toHaveValue('4006381333931');
  });
});

describe('Add portion limit', () => {
  const add = () => screen.getByRole('button', { name: LIBRARY_COPY.addPortion });

  it('stops at 19 extra portions in Per serving mode, where the serving size is the 20th', async () => {
    routerState.params = { id: 'new' };
    render(<FoodsRoute />);
    for (let i = 0; i < 19; i += 1) await userEvent.click(add());
    expect(add()).toBeDisabled();
    expect(screen.getByText(LIBRARY_COPY.portionsMaxWithServing)).toBeInTheDocument();
  });

  it('stops at 20 portions in Per 100 mode', async () => {
    routerState.params = { id: 'new' };
    render(<FoodsRoute />);
    await userEvent.click(screen.getByRole('radio', { name: LIBRARY_COPY.modePer100 }));
    for (let i = 0; i < 19; i += 1) await userEvent.click(add());
    expect(add()).toBeEnabled();
    expect(screen.queryByText(LIBRARY_COPY.portionsMax)).toBeNull();
    await userEvent.click(add());
    expect(add()).toBeDisabled();
    expect(screen.getByText(LIBRARY_COPY.portionsMax)).toBeInTheDocument();
  });
});
