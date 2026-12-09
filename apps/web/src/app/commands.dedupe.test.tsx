import { fireEvent, render, screen, within } from '@testing-library/react';
import { Scale } from 'lucide-react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CommandProvider } from './commands';
import { RegistryContext, buildRegistry } from './registry';

describe('Command palette entries (Q3-1-8)', () => {
  beforeAll(async () => {
    await Promise.all([import('./CommandOverlays'), import('@/ui/Dialog')]);
  }, 60_000);

  it('lists an action once when a feature registers it as both a quick action and a command', async () => {
    const registry = buildRegistry([
      {
        quickActions: [
          {
            id: 'body.logWeight',
            label: 'Log weight',
            icon: Scale,
            order: 40,
            to: '/body?sheet=weight',
          },
        ],
        commands: [
          { id: 'body.logWeight', label: 'Log weight', scope: 'global', run: vi.fn() },
          { id: 'body.logMeasurement', label: 'Log measurement', scope: 'global', run: vi.fn() },
        ],
      },
    ]);

    render(
      <RegistryContext.Provider value={registry}>
        <CommandProvider pathname="/today" navigate={vi.fn()}>
          <button type="button">Outside</button>
        </CommandProvider>
      </RegistryContext.Provider>,
    );

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Command palette' });
    const list = within(dialog).getByRole('listbox', { name: 'Available commands' });

    expect(within(list).getAllByRole('option', { name: /^Log weight/ })).toHaveLength(1);
    // Other commands of the same feature are still listed.
    expect(within(list).getAllByRole('option', { name: /^Log measurement/ })).toHaveLength(1);
  });
});
