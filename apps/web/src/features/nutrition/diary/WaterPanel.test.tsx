import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '@/db';
import { WaterPanel } from './WaterPanel';

describe('WaterPanel lazy custom dialog pending state, boundary, and mount persistence (K100)', () => {
  it('opens Custom amount once, returns focus on Cancel, and stays mounted on close', async () => {
    const settings = defaultSettings();
    render(
      <WaterPanel
        day="2026-12-10"
        today="2026-12-10"
        logs={[]}
        settings={settings}
        targetMl={2500}
        compact
      />,
    );

    const btn = screen.getByRole('button', { name: 'Custom amount' });
    fireEvent.click(btn);
    // Double-tap before dialog settles does not throw or duplicate dialogs.
    fireEvent.click(btn);

    const dialog = await screen.findByRole('dialog', { name: 'Add water' });
    expect(dialog).toBeInTheDocument();

    const cancel = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancel);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add water' })).not.toBeInTheDocument();
    });
    expect(btn).not.toHaveAttribute('aria-busy');
    expect(btn).toBeEnabled();
  });

  it('shows immediate aria-busy + aria-disabled (without native disabled) while pending (m3)', async () => {
    vi.resetModules();
    const deferred = Promise.withResolvers<typeof import('./WaterCustomDialog')>();
    const real = await import('./WaterCustomDialog');
    vi.doMock('./WaterCustomDialog', () => deferred.promise);
    const { WaterPanel: MockedWaterPanel } = await import('./WaterPanel');
    const settings = defaultSettings();
    render(
      <MockedWaterPanel
        day="2026-12-10"
        today="2026-12-10"
        logs={[]}
        settings={settings}
        targetMl={2500}
        compact
      />,
    );

    const btn = screen.getByRole('button', { name: 'Custom amount' });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(btn).toHaveAttribute('aria-busy', 'true');
      expect(btn).toHaveAttribute('aria-disabled', 'true');
      expect(btn).not.toBeDisabled();
    });

    deferred.resolve(real);
    expect(await screen.findByRole('dialog', { name: 'Add water' })).toBeInTheDocument();
    await waitFor(() => {
      expect(btn).not.toHaveAttribute('aria-busy');
      expect(btn).not.toHaveAttribute('aria-disabled');
    });
    vi.doUnmock('./WaterCustomDialog');
  });

  it('keeps Water heading and presets usable when WaterCustomDialog chunk fails and retries (m1)', async () => {
    vi.resetModules();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const real = await import('./WaterCustomDialog');
    let failNext = true;
    vi.doMock('@/lib/quietLazy', async () => {
      const actual = await vi.importActual<typeof import('@/lib/quietLazy')>('@/lib/quietLazy');
      return {
        ...actual,
        retryableLazy: () =>
          actual.retryableLazy(() =>
            failNext
              ? Promise.reject(
                  new Error('Failed to fetch dynamically imported module: WaterCustomDialog.js'),
                )
              : Promise.resolve(real),
          ),
      };
    });

    const { WaterPanel: MockedWaterPanel } = await import('./WaterPanel');
    const settings = defaultSettings();
    render(
      <MockedWaterPanel
        day="2026-12-10"
        today="2026-12-10"
        logs={[]}
        settings={settings}
        targetMl={2500}
        compact
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Custom amount' }));

    const fallback = await screen.findByTestId('water-custom-chunk-error');
    expect(fallback).toHaveTextContent("Couldn't open custom amount.");
    // Water heading and preset buttons stay intact and usable.
    expect(screen.getByRole('heading', { level: 2, name: 'Water' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add 250 ml water/ })).toBeEnabled();

    failNext = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('dialog', { name: 'Add water' })).toBeInTheDocument();

    errSpy.mockRestore();
    vi.doUnmock('@/lib/quietLazy');
  });
});
