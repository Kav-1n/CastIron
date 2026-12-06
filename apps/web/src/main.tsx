import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { registerServiceWorker } from '@/app/pwa';
import { router } from '@/app/router';
import '@/app/styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

// The service worker is built only for production; dev serves modules directly.
if (import.meta.env.PROD) registerServiceWorker();
