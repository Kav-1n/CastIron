// @vitest-environment node
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readonly readFileSync: (path: URL, encoding: 'utf8') => string;
}

const nodeFsSpecifier = 'node:' + 'fs';
const { readFileSync } = (await import(nodeFsSpecifier)) as unknown as NodeFs;

const WEB_TOKENS_URL = new URL('./tokens.css', import.meta.url);
const DOCS_TOKENS_URL = new URL('../../../../docs/design/tokens.css', import.meta.url);

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function extractBracedBody(source: string, openBraceIndex: number): string {
  let depth = 0;
  for (let i = openBraceIndex; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex + 1, i);
    }
  }
  throw new Error('Unbalanced braces while parsing tokens.css');
}

function findBlock(css: string, pattern: RegExp): string {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Missing expected CSS block matching ${String(pattern)}`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return extractBracedBody(css, openBrace);
}

function extractHexVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let match = re.exec(block);
  while (match !== null) {
    const name = match[1];
    const value = match[2];
    if (name && value) vars[name] = value.toLowerCase();
    match = re.exec(block);
  }
  return vars;
}

function extractAllCustomProps(block: string): Record<string, string> {
  const props: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g;
  let match = re.exec(block);
  while (match !== null) {
    const name = match[1];
    const value = match[2];
    if (name && value) props[name] = value.replace(/\s+/g, ' ').trim().toLowerCase();
    match = re.exec(block);
  }
  return props;
}

function linearise(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function hexToRgb(hex: string): readonly [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(linearise) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

interface ContrastPair {
  readonly fg: string;
  readonly bg: string;
  readonly min: number;
  readonly hcMin: number;
}

const CONTRAST_PAIRS: readonly ContrastPair[] = [
  // Core text
  { fg: '--text-primary', bg: '--surface-canvas', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-sunken', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-interactive', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-selected', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-canvas', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },

  // Lavender accent & interactive controls
  { fg: '--text-on-accent', bg: '--accent', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-hover', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-pressed', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-canvas', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-overlay', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-selected', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--accent-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--accent', bg: '--surface-canvas', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  // Focus & borders
  { fg: '--focus-ring', bg: '--surface-canvas', min: 3.0, hcMin: 4.5 },
  { fg: '--focus-ring', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-canvas', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--border-strong', bg: '--surface-canvas', min: 3.0, hcMin: 4.5 },

  // Semantic status
  { fg: '--text-on-status', bg: '--status-success', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--status-success-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-warning', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--status-warning-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-danger', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--status-danger-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-info', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--status-info-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  // Over-target nutrition & macros
  { fg: '--nutrition-over-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over-text', bg: '--nutrition-over-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-energy-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy-text', bg: '--macro-energy-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-protein-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein-text', bg: '--macro-protein-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-carbs-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs-text', bg: '--macro-carbs-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fat-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat-text', bg: '--macro-fat-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fiber-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber-text', bg: '--macro-fiber-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-water-text', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water-text', bg: '--macro-water-soft', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  // Charts & muscle ramp
  { fg: '--chart-1', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-2', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-3', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-4', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-5', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-6', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-axis', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--muscle-0', bg: '--surface-raised', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-1', bg: '--muscle-0', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-2', bg: '--muscle-1', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-3', bg: '--muscle-2', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-3', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-0', min: 3.0, hcMin: 3.0 },
  { fg: '--muscle-stroke', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
];

describe('ui/tokens.css contrast and sync with docs/design/tokens.css', () => {
  const webCssRaw = readFileSync(WEB_TOKENS_URL, 'utf8');
  const docsCssRaw = readFileSync(DOCS_TOKENS_URL, 'utf8');
  const css = stripComments(webCssRaw);

  it('matches docs/design/tokens.css verbatim', () => {
    expect(webCssRaw).toBe(docsCssRaw);
  });

  it('declares dark-only color-scheme with no light-theme or theme-switching selectors', () => {
    const rootBlock = findBlock(css, /(?:^|\n):root\s*\{/);
    expect(rootBlock).toMatch(/color-scheme:\s*dark\s*;/);
    expect(css).not.toMatch(/prefers-color-scheme|data-theme|light-dark\(|color-scheme:\s*light/i);
  });

  it('keeps @media (prefers-contrast: more) and :root[data-contrast="more"] property-identical', () => {
    const hcMediaOuter = findBlock(css, /@media\s*\(prefers-contrast:\s*more\)\s*\{/);
    const hcMediaRoot = findBlock(hcMediaOuter, /:root\s*\{/);
    const hcAttrRoot = findBlock(css, /(?:^|\n):root\[data-contrast='more'\]\s*\{/);
    expect(extractAllCustomProps(hcMediaRoot)).toEqual(extractAllCustomProps(hcAttrRoot));
  });

  it('passes WCAG 2.2 AA in Dark and AAA text / 4.5:1 UI in Dark HC for every semantic pair', () => {
    const darkBase = extractHexVars(findBlock(css, /(?:^|\n):root\s*\{/));
    const darkHc = {
      ...darkBase,
      ...extractHexVars(findBlock(css, /(?:^|\n):root\[data-contrast='more'\]\s*\{/)),
    };

    const failures: string[] = [];
    for (const pair of CONTRAST_PAIRS) {
      for (const [themeName, palette, required] of [
        ['Dark', darkBase, pair.min],
        ['Dark HC', darkHc, pair.hcMin],
      ] as const) {
        const fgHex = palette[pair.fg];
        const bgHex = palette[pair.bg];
        if (!fgHex || !bgHex) {
          failures.push(`Missing token in ${themeName}: ${pair.fg}=${fgHex}, ${pair.bg}=${bgHex}`);
          continue;
        }
        const ratio = contrastRatio(fgHex, bgHex);
        if (ratio < required) {
          failures.push(
            `${themeName} ${pair.fg} (${fgHex}) on ${pair.bg} (${bgHex}) = ${ratio.toFixed(2)}:1 < ${required.toFixed(1)}:1`,
          );
        }
      }
    }

    expect(failures).toEqual([]);
  });
});
