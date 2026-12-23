import type { ReactNode } from 'react';

export interface ReservedTextProps {
  /** Other texts the content can take. */
  readonly reserve: readonly string[];
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * Text in a box as large as the largest of its content and the `reserve` texts, at every width and text size, so a
 * change from one of them to another moves nothing around it. All lie in one grid cell, at its bottom edge. The reserved
 * ones are generated content, so they are not text in the page for a screen reader, a search or a test.
 */
export function ReservedText({ reserve, className = '', children }: ReservedTextProps) {
  return (
    <span className={`grid items-end ${className}`.trim()}>
      {reserve.map((text) => (
        <span
          key={text}
          aria-hidden="true"
          data-reserve={text}
          className="invisible col-start-1 row-start-1 before:content-[attr(data-reserve)]"
        />
      ))}
      <span className="col-start-1 row-start-1">{children}</span>
    </span>
  );
}
