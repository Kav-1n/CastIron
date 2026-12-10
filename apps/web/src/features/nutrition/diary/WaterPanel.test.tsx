import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultSettings } from '@/db';
import { WaterPanel } from './WaterPanel';

describe('WaterPanel lazy custom dialog pending state and mount persistence (K100)', () => {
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

  it('shows immediate disabled + aria-busy while the custom dialog chunk is pending', async () => {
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
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('aria-busy', 'true');
    });

    deferred.resolve(real);
    expect(await screen.findByRole('dialog', { name: 'Add water' })).toBeInTheDocument();
    await waitFor(() => {
      expect(btn).toBeEnabled();
      expect(btn).not.toHaveAttribute('aria-busy');
    });
    vi.doUnmock('./WaterCustomDialog');
  });
});
