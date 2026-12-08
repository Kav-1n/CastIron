import type { CSSProperties } from 'react';

/**
 * Shared container-query layout geometry for `MuscleMap` figures and its loading placeholder.
 *
 * Applied via React style props (CSSOM, CSP-safe under `style-src 'self'`, zero bytes added to
 * initial-route CSS) so the placeholder and the loaded SVG occupy the exact same box (CLS = 0)
 * before `MuscleMap.css` arrives, while scaling cleanly on desktop (>= 300 px tall at 1440+)
 * and shrinking to fit at 320 px / 200% text without horizontal overflow (WCAG 1.4.4).
 */
export const MUSCLE_MAP_STAGE_STYLE: CSSProperties = {
  containerType: 'inline-size',
  width: '100%',
  maxWidth: '100%',
  minWidth: 0,
};

export const MUSCLE_MAP_ROW_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  gap: 'min(1.5rem, 6cqi)',
  width: '100%',
  maxWidth: '100%',
  minWidth: 0,
};

export const MUSCLE_MAP_FIGURE_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '0.375rem',
  margin: 0,
  minWidth: 0,
  maxWidth: 'calc((100cqi - min(1.5rem, 6cqi)) / 2)',
};

export const MUSCLE_MAP_SVG_STYLE: CSSProperties = {
  display: 'block',
  width: 'min(calc(21rem * 656 / 1280), calc((100cqi - min(1.5rem, 6cqi) - 4px) / 2))',
  height: 'min(21rem, calc((100cqi - min(1.5rem, 6cqi) - 4px) / 2 * 1280 / 656))',
  maxWidth: '100%',
  flexShrink: 0,
};
