import { Link, Outlet } from '@tanstack/react-router';

/** Shown for any URL that matches no route (the server falls back to the shell for deep links). */
export function NotFound() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-3 px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-lg text-fg-muted">There is nothing at this address.</p>
      <Link to="/" className="w-fit text-lg font-medium text-accent underline">
        Back to Castiron
      </Link>
    </main>
  );
}

/** App shell: the persistent frame around every route. */
export function Shell() {
  return (
    <div className="min-h-dvh bg-surface pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-fg">
      <Outlet />
    </div>
  );
}

/** Landing content for `/`. */
export function Home() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-3 px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Castiron</h1>
      <p className="text-lg text-fg-muted">
        Private, offline-first strength training and nutrition tracking that keeps your data on your
        devices and syncs it end-to-end encrypted.
      </p>
    </main>
  );
}
