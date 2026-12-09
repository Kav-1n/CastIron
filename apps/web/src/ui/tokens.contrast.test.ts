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

function findBlockWithIndex(css: string, pattern: RegExp): { body: string; index: number } {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Missing expected CSS block matching ${String(pattern)}`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return { body: extractBracedBody(css, openBrace), index: match.index };
}

function findBlock(css: string, pattern: RegExp): string {
  return findBlockWithIndex(css, pattern).body;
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

type Matrix3 = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

// Machado, Oliveira & Fernandes (2009) severity 1.0 CVD matrices (applied to linear RGB).
const MACHADO_PROTAN: Matrix3 = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];

const MACHADO_DEUTAN: Matrix3 = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

function simulateCvdLinear(hex: string, matrix: Matrix3): readonly [number, number, number] {
  const [R, G, B] = hexToRgb(hex).map(linearise) as [number, number, number];
  const clamp = (v: number): number => Math.max(0, Math.min(1, v));
  return [
    clamp(matrix[0][0] * R + matrix[0][1] * G + matrix[0][2] * B),
    clamp(matrix[1][0] * R + matrix[1][1] * G + matrix[1][2] * B),
    clamp(matrix[2][0] * R + matrix[2][1] * G + matrix[2][2] * B),
  ];
}

function linearRgbToLab([R, G, B]: readonly [number, number, number]): readonly [
  number,
  number,
  number,
] {
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = (0.2126729 * R + 0.7151522 * G + 0.072175 * B) / 1.0;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function cvdDeltaE76(hexA: string, hexB: string, matrix: Matrix3): number {
  const a = linearRgbToLab(simulateCvdLinear(hexA, matrix));
  const b = linearRgbToLab(simulateCvdLinear(hexB, matrix));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function hexToHsl(hex: string): readonly [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s * 100, l * 100];
}

interface ContrastPair {
  readonly fg: string;
  readonly bg: string;
  readonly min: number;
  readonly hcMin: number;
  /** Optional Dark / Dark HC overrides (used for Kavin's 2026-12-09 03:45 UTC Dark heat-ramp decision). */
  readonly darkMin?: number;
  readonly darkHcMin?: number;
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
  { fg: '--text-secondary', bg: '--surface-sunken', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-sunken', min: 4.5, hcMin: 7.0 },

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
  { fg: '--accent', bg: '--surface-sunken', min: 3.0, hcMin: 4.5 },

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
  // Muscle-map roles (warm red primary, lighter orange/yellow secondary, neutral grey body)
  { fg: '--muscle-body', bg: '--surface-raised', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-primary', bg: '--muscle-body', min: 3.0, hcMin: 4.5 },
  { fg: '--muscle-secondary', bg: '--muscle-body', min: 2.0, hcMin: 3.0 },
  { fg: '--muscle-primary', bg: '--muscle-secondary', min: 1.5, hcMin: 1.5 },

  // Muscle-map heat ramp (Light/Light HC adjacent >= 1.5:1; Dark 1.38 / Dark HC 1.43 per Kavin's
  // 2026-12-09 03:45 UTC decision to keep the Dark ramp running grey -> amber -> orange -> red)
  { fg: '--muscle-0', bg: '--surface-raised', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-1', bg: '--muscle-0', min: 1.5, hcMin: 1.5, darkMin: 1.38, darkHcMin: 1.43 },
  { fg: '--muscle-2', bg: '--muscle-1', min: 1.5, hcMin: 1.5, darkMin: 1.38, darkHcMin: 1.43 },
  { fg: '--muscle-3', bg: '--muscle-2', min: 1.5, hcMin: 1.5, darkMin: 1.38, darkHcMin: 1.43 },
  { fg: '--muscle-4', bg: '--muscle-3', min: 1.5, hcMin: 1.5, darkMin: 1.38, darkHcMin: 1.43 },
  { fg: '--muscle-4', bg: '--muscle-0', min: 3.0, hcMin: 3.0 },
  { fg: '--muscle-stroke', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },

  // Progress overview workout calendar
  { fg: '--calendar-day-active', bg: '--surface-raised', min: 3.0, hcMin: 4.5 },
  { fg: '--calendar-day-empty', bg: '--surface-raised', min: 1.5, hcMin: 1.5 },
  { fg: '--calendar-day-active', bg: '--calendar-day-empty', min: 3.0, hcMin: 4.5 },
];

const CVD_GROUPS = [
  {
    name: 'Chart series 1–6',
    tokens: ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--chart-6'] as const,
    minDeltaE: 10,
  },
  {
    name: 'Core macros',
    tokens: ['--macro-energy', '--macro-protein', '--macro-carbs', '--macro-fat'] as const,
    minDeltaE: 10,
  },
  {
    name: 'Muscle roles',
    tokens: ['--muscle-primary', '--muscle-secondary', '--muscle-body'] as const,
    minDeltaE: 10,
  },
] as const;

function parseFourPalettes(css: string) {
  const lightBase = extractHexVars(findBlock(css, /(?:^|\n):root\s*\{/));
  const darkAttr = extractHexVars(findBlock(css, /(?:^|\n):root\[data-theme='dark'\]\s*\{/));
  const lightHcAttr = extractHexVars(
    findBlock(css, /(?:^|\n):root\[data-contrast='more'\]:not\(\[data-theme='dark'\]\)\s*\{/),
  );
  const darkHcAttr = extractHexVars(
    findBlock(css, /(?:^|\n):root\[data-theme='dark'\]\[data-contrast='more'\]\s*\{/),
  );

  const dark = { ...lightBase, ...darkAttr };
  return {
    Light: lightBase,
    'Light HC': { ...lightBase, ...lightHcAttr },
    Dark: dark,
    'Dark HC': { ...dark, ...darkHcAttr },
  };
}

describe('ui/tokens.css contrast, parity, CVD, and sync with docs/design/tokens.css', () => {
  const webCssRaw = readFileSync(WEB_TOKENS_URL, 'utf8');
  const docsCssRaw = readFileSync(DOCS_TOKENS_URL, 'utf8');
  const css = stripComments(webCssRaw);

  it('matches docs/design/tokens.css verbatim', () => {
    expect(webCssRaw).toBe(docsCssRaw);
  });

  it('declares light dark color-scheme on :root and explicit color-scheme on data-theme overrides', () => {
    const rootBlock = findBlock(css, /(?:^|\n):root\s*\{/);
    const lightAttrBlock = findBlock(css, /(?:^|\n):root\[data-theme='light'\]\s*\{/);
    const darkAttrBlock = findBlock(css, /(?:^|\n):root\[data-theme='dark'\]\s*\{/);

    expect(rootBlock).toMatch(/color-scheme:\s*light\s+dark\s*;/);
    expect(lightAttrBlock).toMatch(/color-scheme:\s*light\s*;/);
    expect(darkAttrBlock).toMatch(/color-scheme:\s*dark\s*;/);
  });

  it('keeps Dark, Light HC, and Dark HC media/attribute blocks property-identical and properly ordered', () => {
    const darkMedia = findBlockWithIndex(
      css,
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{/,
    );
    const darkAttr = findBlockWithIndex(css, /(?:^|\n):root\[data-theme='dark'\]\s*\{/);
    expect(extractAllCustomProps(darkMedia.body)).toEqual(extractAllCustomProps(darkAttr.body));

    const lightHcMedia = findBlockWithIndex(
      css,
      /@media\s*\(prefers-contrast:\s*more\)\s*\{\s*:root:not\(\[data-theme='dark'\]\)\s*\{/,
    );
    const lightHcAttr = findBlockWithIndex(
      css,
      /(?:^|\n):root\[data-contrast='more'\]:not\(\[data-theme='dark'\]\)\s*\{/,
    );
    expect(extractAllCustomProps(lightHcMedia.body)).toEqual(
      extractAllCustomProps(lightHcAttr.body),
    );

    const darkHcMediaMedia = findBlockWithIndex(
      css,
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*and\s*\(prefers-contrast:\s*more\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{/,
    );
    const darkHcMediaThemeAttr = findBlockWithIndex(
      css,
      /@media\s*\(prefers-contrast:\s*more\)\s*\{\s*:root\[data-theme='dark'\]\s*\{/,
    );
    const darkHcMediaDarkContrastAttr = findBlockWithIndex(
      css,
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\[data-contrast='more'\]:not\(\[data-theme='light'\]\)\s*\{/,
    );
    const darkHcAttrAttr = findBlockWithIndex(
      css,
      /(?:^|\n):root\[data-theme='dark'\]\[data-contrast='more'\]\s*\{/,
    );

    const darkHcCanonical = extractAllCustomProps(darkHcAttrAttr.body);
    expect(extractAllCustomProps(darkHcMediaMedia.body)).toEqual(darkHcCanonical);
    expect(extractAllCustomProps(darkHcMediaThemeAttr.body)).toEqual(darkHcCanonical);
    expect(extractAllCustomProps(darkHcMediaDarkContrastAttr.body)).toEqual(darkHcCanonical);

    const lastLightHcIdx = Math.max(lightHcMedia.index, lightHcAttr.index);
    const firstDarkHcIdx = Math.min(
      darkHcMediaMedia.index,
      darkHcMediaThemeAttr.index,
      darkHcMediaDarkContrastAttr.index,
      darkHcAttrAttr.index,
    );
    expect(firstDarkHcIdx).toBeGreaterThan(lastLightHcIdx);
  });

  it('passes WCAG 2.2 AA in Light/Dark and AAA text / 4.5:1 UI in Light HC/Dark HC for every semantic pair', () => {
    const palettes = parseFourPalettes(css);
    const failures: string[] = [];

    for (const pair of CONTRAST_PAIRS) {
      for (const [themeName, palette, required] of [
        ['Light', palettes.Light, pair.min],
        ['Light HC', palettes['Light HC'], pair.hcMin],
        ['Dark', palettes.Dark, pair.darkMin ?? pair.min],
        ['Dark HC', palettes['Dark HC'], pair.darkHcMin ?? pair.hcMin],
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

  it('keeps charts, core macros, and muscle roles separated (Machado 2009 ΔE76 >= 10) in all four states', () => {
    const palettes = parseFourPalettes(css);
    const failures: string[] = [];

    for (const group of CVD_GROUPS) {
      for (const [themeName, palette] of Object.entries(palettes)) {
        for (let i = 0; i < group.tokens.length; i += 1) {
          for (let j = i + 1; j < group.tokens.length; j += 1) {
            const tokA = group.tokens[i];
            const tokB = group.tokens[j];
            if (!tokA || !tokB) continue;
            const hexA = palette[tokA];
            const hexB = palette[tokB];
            if (!hexA || !hexB) {
              failures.push(`Missing CVD token in ${themeName}: ${tokA}=${hexA}, ${tokB}=${hexB}`);
              continue;
            }
            const protan = cvdDeltaE76(hexA, hexB, MACHADO_PROTAN);
            const deutan = cvdDeltaE76(hexA, hexB, MACHADO_DEUTAN);
            if (protan < group.minDeltaE || deutan < group.minDeltaE) {
              failures.push(
                `${themeName} ${group.name} ${tokA} vs ${tokB}: protan=${protan.toFixed(1)}, deutan=${deutan.toFixed(1)} < ${String(group.minDeltaE)}`,
              );
            }
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('orders the muscle heat ramp monotonically by contrast against --surface-raised in all four states', () => {
    const palettes = parseFourPalettes(css);
    const steps = ['--muscle-0', '--muscle-1', '--muscle-2', '--muscle-3', '--muscle-4'] as const;

    for (const [themeName, palette] of Object.entries(palettes)) {
      const raised = palette['--surface-raised'];
      expect(raised, `${themeName} --surface-raised`).toBeDefined();
      const ratios = steps.map((step) => {
        const hex = palette[step];
        expect(hex, `${themeName} ${step}`).toBeDefined();
        return contrastRatio(hex as string, raised as string);
      });
      for (let i = 1; i < ratios.length; i += 1) {
        expect(
          ratios[i],
          `${themeName} ${String(steps[i])} vs --surface-raised should exceed ${String(steps[i - 1])}`,
        ).toBeGreaterThan(ratios[i - 1] as number);
      }
    }
  });

  it('uses saturated red hues for the top two heat steps (--muscle-3 and --muscle-4) in all four states', () => {
    const palettes = parseFourPalettes(css);

    for (const [themeName, palette] of Object.entries(palettes)) {
      for (const token of ['--muscle-3', '--muscle-4'] as const) {
        const hex = palette[token];
        expect(hex, `${themeName} ${token}`).toBeDefined();
        const [hue, sat] = hexToHsl(hex as string);
        const distFromRed = Math.min(hue, 360 - hue);
        expect(
          distFromRed,
          `${themeName} ${token} (${String(hex)}) hue ${hue.toFixed(1)}° should be within 15° of red`,
        ).toBeLessThanOrEqual(15);
        expect(
          sat,
          `${themeName} ${token} (${String(hex)}) saturation ${sat.toFixed(1)}% should exceed 60%`,
        ).toBeGreaterThan(60);
      }
    }
  });

  it('matches calendar tokens to --accent and --muscle-0, and aligns --muscle-0 with --muscle-body', () => {
    const palettes = parseFourPalettes(css);

    for (const [themeName, palette] of Object.entries(palettes)) {
      expect(palette['--calendar-day-active'], `${themeName} --calendar-day-active`).toBe(
        palette['--accent'],
      );
      expect(palette['--calendar-day-empty'], `${themeName} --calendar-day-empty`).toBe(
        palette['--muscle-0'],
      );
      expect(palette['--muscle-0'], `${themeName} --muscle-0 vs --muscle-body`).toBe(
        palette['--muscle-body'],
      );
    }
  });
});
