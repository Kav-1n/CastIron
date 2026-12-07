import type { MouseEvent, ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';

/** Navigate to a path of the app (feature routes are not in the router's static types, so a plain href is used). */
export function useGoTo(): (path: string) => void {
  const navigate = useNavigate();
  return (path) => {
    void navigate({ href: path });
  };
}

/** A real link (`<a href>`) that navigates in-app on a plain click and keeps the browser's own modifier behaviour. */
export function RouteLink({
  to,
  children,
  className = '',
}: {
  readonly to: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const goTo = useGoTo();
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    goTo(to);
  };
  return (
    <a
      href={to}
      onClick={onClick}
      className={`inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] text-accent-text underline underline-offset-2 ${className}`.trim()}
    >
      {children}
    </a>
  );
}
