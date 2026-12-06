import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { createTestRouter } from '@/app/router';

describe('app shell', () => {
  it('renders a main landmark with the app name and a description', async () => {
    render(<RouterProvider router={createTestRouter('/')} />);
    const main = await screen.findByRole('main');
    expect(main).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Castiron' })).toBeInTheDocument();
    expect(main).toHaveTextContent(/offline-first strength training and nutrition tracking/i);
  });

  it('renders an accessible not-found page for unknown URLs', async () => {
    render(<RouterProvider router={createTestRouter('/no/such/page')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Castiron' })).toHaveAttribute('href', '/');
    cleanup();
  });

  it('renders exactly one main landmark', async () => {
    render(<RouterProvider router={createTestRouter('/')} />);
    await waitFor(() => {
      expect(screen.getAllByRole('main')).toHaveLength(1);
    });
    cleanup();
  });
});
