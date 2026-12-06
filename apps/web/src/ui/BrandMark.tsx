export interface BrandMarkProps {
  readonly className?: string;
  readonly decorative?: boolean;
}

/**
 * Castiron forged-plate emblem (`docs/design/assets/mark.svg`).
 * Brand artwork fills (`#1b1f23`, `#ff8a4c`, `#f1f1ee`) are intentionally fixed across light
 * and dark themes to match the published app icon and favicon verbatim.
 */
export function BrandMark({ className = 'h-7 w-7', decorative = true }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Castiron'}
    >
      <rect width="512" height="512" rx="96" fill="#1b1f23" />
      <path
        d="M 366 156 A 148 148 0 1 0 366 356"
        fill="none"
        stroke="#ff8a4c"
        strokeWidth="58"
        strokeLinecap="round"
      />
      <circle cx="256" cy="256" r="46" fill="#f1f1ee" />
      <circle cx="256" cy="256" r="20" fill="#1b1f23" />
    </svg>
  );
}
