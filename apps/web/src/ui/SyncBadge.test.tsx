import type React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SyncBadge, type SyncBadgeStatus } from './SyncBadge';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Link: ({
    to,
    children,
    ...rest
  }: { readonly to: string; readonly children: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const LOCAL: SyncBadgeStatus = { state: 'localOnly', pending: 0, lastSyncAt: null, message: null };

describe('ui/SyncBadge', () => {
  beforeAll(async () => {
    // Pre-warm the lazy popover so its transform time never races findBy under host load.
    await import('./SyncBadgePopover');
  }, 60_000);

  it('becomes a link to Account & Sync with linkTo (NAV-A P8) and opens no popover', async () => {
    const user = userEvent.setup();
    render(<SyncBadge status={LOCAL} compact linkTo="/account" />);
    const link = screen.getByRole('link', { name: 'Sync status: Local only, Account and Sync' });
    expect(link).toHaveAttribute('href', '/account');
    expect(link).toHaveAttribute('data-ui', 'control');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await user.click(link);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the popover button without linkTo and returns focus to it on Escape (Q4-BUG-3)', async () => {
    const user = userEvent.setup();
    render(
      <main>
        <SyncBadge status={LOCAL} />
      </main>,
    );
    const trigger = screen.getByRole('button', { name: /^Sync status: Local only/ });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    await user.click(trigger);
    expect(await screen.findByRole('dialog', { name: /Sync status/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });
});
