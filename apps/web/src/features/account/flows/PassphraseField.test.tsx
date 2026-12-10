/**
 * SYNC-IMPORT-FAIL fix round: a failed "Generate 6-word passphrase" (the passphrase code could not load) says so under
 * the field and in the shared polite live region, and the message clears on the next successful Generate or on typing.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as syncMod from '@/sync';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { PassphraseField } from './PassphraseField';

const MESSAGE = "Couldn't generate a passphrase. Check your connection and try again.";
const PHRASE = 'amber canyon velvet ribbon tide lantern';
/** The visible message under the field (the polite live region repeats it in a `div`). */
const FIELD_ERROR = { selector: 'span' } as const;

function Harness() {
  const [value, setValue] = useState('');
  return (
    <>
      <PassphraseField label="New passphrase" value={value} onChange={setValue} username="lifter" />
      <ToastRegion />
    </>
  );
}

function politeRegion(): HTMLElement {
  const node = document.querySelector<HTMLElement>('[role="status"][aria-live="polite"]');
  if (!node) throw new Error('polite live region missing');
  return node;
}

function loadFailure(): TypeError {
  return new TypeError('Failed to fetch dynamically imported module');
}

describe('PassphraseField Generate failure', () => {
  beforeEach(() => {
    // The live rule check runs in a Web Worker, which jsdom lacks.
    vi.spyOn(syncMod, 'checkPassphrase').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    resetToastsForTests();
    vi.restoreAllMocks();
  });

  it('shows the message on the field, announces it once, and clears it on the next successful Generate', async () => {
    const generate = vi
      .spyOn(syncMod, 'generatePassphrase')
      .mockRejectedValueOnce(loadFailure())
      .mockResolvedValueOnce(PHRASE);
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByLabelText('New passphrase');
    const button = screen.getByRole('button', { name: 'Generate 6-word passphrase' });

    await user.click(button);

    expect(await screen.findByText(MESSAGE, FIELD_ERROR)).toBeVisible();
    expect(input).toHaveAccessibleDescription(expect.stringContaining(MESSAGE) as string);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(politeRegion()).toHaveTextContent(MESSAGE);
    expect(button).toBeEnabled();
    expect(input).toHaveValue('');

    await user.click(button);

    expect(generate).toHaveBeenCalledTimes(2);
    expect(await screen.findByDisplayValue(PHRASE)).toBe(input);
    expect(screen.queryByText(MESSAGE, FIELD_ERROR)).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(politeRegion()).toHaveTextContent('');
  });

  it('clears the message as soon as the user types', async () => {
    vi.spyOn(syncMod, 'generatePassphrase').mockRejectedValue(loadFailure());
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Generate 6-word passphrase' }));
    expect(await screen.findByText(MESSAGE, FIELD_ERROR)).toBeVisible();

    await user.type(screen.getByLabelText('New passphrase'), 'a');

    expect(screen.queryByText(MESSAGE, FIELD_ERROR)).not.toBeInTheDocument();
    expect(screen.getByLabelText('New passphrase')).toHaveValue('a');
  });

  it('announces the message again when the next try fails too', async () => {
    vi.spyOn(syncMod, 'generatePassphrase').mockRejectedValue(loadFailure());
    const user = userEvent.setup();
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Generate 6-word passphrase' });

    await user.click(button);
    expect(await screen.findByText(MESSAGE, FIELD_ERROR)).toBeVisible();
    const region = politeRegion();
    const texts: string[] = [];
    const observer = new MutationObserver(() => {
      texts.push(region.textContent);
    });
    observer.observe(region, { childList: true, characterData: true, subtree: true });

    await user.click(button);
    await vi.waitFor(() => {
      expect(texts.at(-1)).toBe(MESSAGE);
    });
    observer.disconnect();

    expect(texts).toEqual(['', MESSAGE]);
    expect(screen.getAllByText(MESSAGE)).toHaveLength(2);
  });

  it('announces a failure again after the user typed and cleared the field in between', async () => {
    vi.spyOn(syncMod, 'generatePassphrase').mockRejectedValue(loadFailure());
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByLabelText('New passphrase');
    const button = screen.getByRole('button', { name: 'Generate 6-word passphrase' });

    await user.click(button);
    expect(await screen.findByText(MESSAGE, FIELD_ERROR)).toBeVisible();
    const region = politeRegion();
    expect(region).toHaveTextContent(MESSAGE);
    const texts: string[] = [];
    const observer = new MutationObserver(() => {
      texts.push(region.textContent);
    });
    observer.observe(region, { childList: true, characterData: true, subtree: true });

    await user.type(input, 'a');
    expect(screen.queryByText(MESSAGE, FIELD_ERROR)).not.toBeInTheDocument();
    expect(texts).toEqual(['']);
    await user.clear(input);
    await user.click(button);
    expect(await screen.findByText(MESSAGE, FIELD_ERROR)).toBeVisible();
    await vi.waitFor(() => {
      expect(texts.at(-1)).toBe(MESSAGE);
    });
    observer.disconnect();

    expect(texts).toEqual(['', MESSAGE]);
  });
});
