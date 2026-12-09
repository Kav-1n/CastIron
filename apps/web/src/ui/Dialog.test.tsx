import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { AlertDialog, ModalDialog } from './Dialog';

describe('ui/Dialog safe-area insets and bounded height (Q3F-1s nit 6)', () => {
  it('pads ModalDialog overlay with max(1rem, var(--safe-*)) and bounds modal height inside insets', () => {
    render(
      <ModalDialog isOpen onOpenChange={() => undefined} title="Keyboard shortcuts">
        <p>Shortcut list</p>
      </ModalDialog>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    const modal = dialog.closest<HTMLElement>('[data-ui="dialog"]');
    const overlay = modal?.parentElement;
    expect(overlay).not.toBeNull();
    for (const token of ['--safe-top', '--safe-right', '--safe-bottom', '--safe-left']) {
      expect(overlay?.className).toContain(`max(1rem,var(${token}))`);
    }
    expect(modal?.className).toContain(
      'calc(100dvh-max(1rem,var(--safe-top))-max(1rem,var(--safe-bottom)))',
    );
    expect(dialog.className).toContain('max-h-full');
  });

  it('pads AlertDialog overlay with max(1rem, var(--safe-*)) and bounds modal height inside insets', () => {
    render(
      <AlertDialog
        isOpen
        onOpenChange={() => undefined}
        title="Clear runtime caches?"
        footer={<Button variant="secondary">Cancel</Button>}
      >
        <p>Cached barcode shards will be removed.</p>
      </AlertDialog>,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Clear runtime caches?' });
    const modal = dialog.closest<HTMLElement>('[data-ui="dialog"]');
    const overlay = modal?.parentElement;
    expect(overlay).not.toBeNull();
    for (const token of ['--safe-top', '--safe-right', '--safe-bottom', '--safe-left']) {
      expect(overlay?.className).toContain(`max(1rem,var(${token}))`);
    }
    expect(modal?.className).toContain(
      'calc(100dvh-max(1rem,var(--safe-top))-max(1rem,var(--safe-bottom)))',
    );
  });
});
