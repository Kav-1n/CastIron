import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Banner } from './Banner';
import { Button } from './Button';

function isBefore(a: Node, b: Node): boolean {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

describe('ui/Banner reading order and dismissible layout (R-1, Q3F-1s nit 5)', () => {
  it('places title, body, and action before Dismiss notice in document order', async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <Banner
        variant="info"
        title="Finish setting up targets"
        onDismiss={onDismiss}
        actions={
          <Button variant="secondary" onPress={onAction}>
            Set up targets
          </Button>
        }
      >
        Add your height, age and activity so Castiron can suggest daily targets.
      </Banner>,
    );

    const banner = screen.getByRole('status');
    const title = screen.getByText('Finish setting up targets');
    const body = screen.getByText(/Add your height, age and activity/);
    const action = screen.getByRole('button', { name: 'Set up targets' });
    const dismiss = screen.getByRole('button', { name: 'Dismiss notice' });

    expect(banner.contains(title)).toBe(true);
    expect(isBefore(title, body)).toBe(true);
    expect(isBefore(body, action)).toBe(true);
    expect(isBefore(action, dismiss)).toBe(true);

    await user.click(action);
    expect(onAction).toHaveBeenCalledTimes(1);
    await user.click(dismiss);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders a non-dismissible danger banner with role="alert" and no dismiss button', () => {
    render(
      <Banner variant="danger" title="Permanent cloud deletion">
        Permanently deletes your encrypted cloud records immediately.
      </Banner>,
    );
    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent('Permanent cloud deletion');
    expect(banner).toHaveTextContent(
      'Permanently deletes your encrypted cloud records immediately.',
    );
    expect(screen.queryByRole('button', { name: 'Dismiss notice' })).toBeNull();
  });
});
