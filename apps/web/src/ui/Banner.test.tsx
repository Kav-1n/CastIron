import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Banner } from './Banner';

describe('ui/Banner narrow stacking (Q3F-1s nit 5)', () => {
  it('stacks the icon below 360 px and keeps the horizontal row layout from 360 px', () => {
    render(
      <Banner variant="danger" title="Permanent cloud deletion">
        Permanently deletes your encrypted cloud records immediately.
      </Banner>,
    );
    const banner = screen.getByRole('alert');
    expect(banner.className).toContain('flex-col');
    expect(banner.className).toContain('min-[360px]:flex-row');
    const body = banner.querySelector('[data-ui="banner-body"]');
    expect(body).not.toBeNull();
    expect(body?.className).toContain('w-full');
    expect(body?.className).toContain('break-words');
  });

  it('keeps the dismiss button accessible and clickable with stacked and row ordering', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <Banner variant="warning" title="Notice" onDismiss={onDismiss}>
        Offline changes remain on this device.
      </Banner>,
    );
    const dismiss = screen.getByRole('button', { name: 'Dismiss notice' });
    expect(dismiss.className).toContain('min-[360px]:order-3');
    await user.click(dismiss);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
