#!/usr/bin/env node
/**
 * Zero-dependency WCAG 2.1 contrast & theme-parity checker for `docs/design/tokens.css`.
 *
 * Audits:
 * 1. Every semantic text, UI control, macro, chart, and muscle-map pair across Light, Dark,
 *    Light HC, and Dark HC (both media-query and `[data-contrast='more']` testing hooks).
 * 2. Exact property identity across duplicated theme blocks (media vs `[data-theme='dark']`,
 *    media vs `[data-contrast='more']`, and all four Dark HC variants) so blocks cannot drift.
 * 3. Machado (2009) protanopia CIE76 ΔE separation between `--chart-2` and `--chart-4` in
 *    light modes (required >= 10).
 *
 * Note on disabled controls: per WCAG 2.2 SC 1.4.3, inactive/disabled UI components are exempt
 * from minimum contrast requirements; `--text-disabled` is therefore intentionally excluded
 * from the 4.5:1 text gate.
 *
 * Usage:
 *   node docs/design/tools/contrast.mjs
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TOKENS_PATH = resolve(__dirname, '../tokens.css');

/** Strip CSS comments so regex extraction only sees active declarations. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Extract `--name: #rrggbb` declarations from a CSS snippet. */
function extractHexVars(block) {
  const vars = {};
  const re = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let match = re.exec(block);
  while (match !== null) {
    vars[match[1]] = match[2].toLowerCase();
    match = re.exec(block);
  }
  return vars;
}

/** Extract all `--name: value;` declarations (normalizing whitespace) for parity assertions. */
function extractAllCustomProps(block) {
  const props = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/g;
  let match = re.exec(block);
  while (match !== null) {
    props[match[1]] = match[2].replace(/\s+/g, ' ').trim().toLowerCase();
    match = re.exec(block);
  }
  return props;
}

/** Find the balanced brace body starting at `openBraceIndex`. */
function extractBracedBody(source, openBraceIndex) {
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

/** Locate a selector/at-rule header and return its braced body. */
function findBlock(css, pattern) {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Could not find expected block matching ${String(pattern)} in tokens.css`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return extractBracedBody(css, openBrace);
}

/** Assert two custom-property maps are strictly identical (ignoring non-custom declarations). */
function assertPropsIdentical(nameA, propsA, nameB, propsB) {
  const keysA = Object.keys(propsA).sort();
  const keysB = Object.keys(propsB).sort();
  const diffs = [];

  for (const key of new Set([...keysA, ...keysB])) {
    if (propsA[key] !== propsB[key]) {
      diffs.push(`  ${key}: ${nameA}=${String(propsA[key])} vs ${nameB}=${String(propsB[key])}`);
    }
  }

  if (diffs.length > 0) {
    throw new Error(
      `Theme block drift detected between ${nameA} and ${nameB}:\n${diffs.join('\n')}`,
    );
  }
}

/** Parse all theme blocks and verify duplicated media / attribute copies match identically. */
function parseThemes(cssRaw) {
  const css = stripComments(cssRaw);

  const lightBaseBody = findBlock(css, /(?:^|\n):root\s*\{/);

  // Dark blocks: media query vs [data-theme='dark']
  const darkMediaOuter = findBlock(css, /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/);
  const darkMediaBody = findBlock(darkMediaOuter, /:root:not\(\[data-theme='light'\]\)\s*\{/);
  const darkAttrBody = findBlock(css, /(?:^|\n):root\[data-theme='dark'\]\s*\{/);
  assertPropsIdentical(
    'media(dark)',
    extractAllCustomProps(darkMediaBody),
    "[data-theme='dark']",
    extractAllCustomProps(darkAttrBody),
  );

  // Light HC blocks: media(prefers-contrast: more) vs [data-contrast='more']
  const hcMediaOuter = findBlock(css, /@media\s*\(prefers-contrast:\s*more\)\s*\{/);
  const lightHcMediaBody = findBlock(hcMediaOuter, /:root\s*\{/);
  const lightHcAttrBody = findBlock(css, /(?:^|\n):root\[data-contrast='more'\]\s*\{/);
  assertPropsIdentical(
    'media(prefers-contrast:more) :root',
    extractAllCustomProps(lightHcMediaBody),
    ":root[data-contrast='more']",
    extractAllCustomProps(lightHcAttrBody),
  );

  // Dark HC blocks (4 combinations):
  // 1) @media (prefers-contrast: more) { :root[data-theme='dark'] }
  const darkHcFromHcMedia = findBlock(hcMediaOuter, /:root\[data-theme='dark'\]\s*\{/);
  // 2) @media (prefers-color-scheme: dark) and (prefers-contrast: more) { :root:not([data-theme='light']) }
  const darkHcCombinedOuter = findBlock(
    css,
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*and\s*\(prefers-contrast:\s*more\)\s*\{/,
  );
  const darkHcFromCombined = findBlock(
    darkHcCombinedOuter,
    /:root:not\(\[data-theme='light'\]\)\s*\{/,
  );
  // 3) @media (prefers-color-scheme: dark) { :root[data-contrast='more']:not([data-theme='light']) }
  const darkHcMediaAttrBody = findBlock(
    css,
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\[data-contrast='more'\]:not\(\[data-theme='light'\]\)\s*\{/,
  );
  // 4) :root[data-theme='dark'][data-contrast='more']
  const darkHcBothAttrs = findBlock(
    css,
    /(?:^|\n):root\[data-theme='dark'\]\[data-contrast='more'\]\s*\{/,
  );

  const darkHcRef = extractAllCustomProps(darkHcFromHcMedia);
  assertPropsIdentical(
    "media(HC) [data-theme='dark']",
    darkHcRef,
    'media(dark and HC)',
    extractAllCustomProps(darkHcFromCombined),
  );
  assertPropsIdentical(
    "media(HC) [data-theme='dark']",
    darkHcRef,
    "media(dark) [data-contrast='more']",
    extractAllCustomProps(darkHcMediaAttrBody),
  );
  assertPropsIdentical(
    "media(HC) [data-theme='dark']",
    darkHcRef,
    "[data-theme='dark'][data-contrast='more']",
    extractAllCustomProps(darkHcBothAttrs),
  );

  const light = extractHexVars(lightBaseBody);
  const dark = { ...light, ...extractHexVars(darkAttrBody) };
  const lightHc = { ...light, ...extractHexVars(lightHcAttrBody) };
  const darkHc = { ...dark, ...extractHexVars(darkHcBothAttrs) };

  return {
    Light: light,
    Dark: dark,
    'Light HC': lightHc,
    'Dark HC': darkHc,
  };
}

/** Linearise one 0..1 sRGB channel. */
function linearise(srgb) {
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** Parse `#rrggbb` into `[r, g, b]` in 0..1. */
function hexToRgb(hex) {
  return [1, 3, 5].map((idx) => Number.parseInt(hex.slice(idx, idx + 2), 16) / 255);
}

/** Convert `#rrggbb` into WCAG 2.1 relative luminance. */
function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(linearise);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Compute WCAG 2.1 contrast ratio between two hex colors. */
function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Machado, Oliveira & Fernandes (2009) severity 1.0 CVD simulation matrices (sRGB)
const MACHADO_PROTAN = [
  [0.152286, 1.052583, -0.204868],
  [0.114503, 0.786281, 0.099216],
  [-0.003882, -0.048116, 1.051998],
];

const MACHADO_DEUTAN = [
  [0.367322, 0.860646, -0.227968],
  [0.280085, 0.672501, 0.047413],
  [-0.01182, 0.04294, 0.968881],
];

function simulateCvd(hex, matrix) {
  const [r, g, b] = hexToRgb(hex);
  return matrix.map((row) => Math.max(0, Math.min(1, row[0] * r + row[1] * g + row[2] * b)));
}

function rgbToLab([r, g, b]) {
  const [R, G, B] = [linearise(r), linearise(g), linearise(b)];
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = (0.2126729 * R + 0.7151522 * G + 0.072175 * B) / 1.0;
  const Z = (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [f(X), f(Y), f(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76(labA, labB) {
  return Math.hypot(labA[0] - labB[0], labA[1] - labB[1], labA[2] - labB[2]);
}

/**
 * Audited semantic pairs.
 * - `min`: WCAG 2.2 AA threshold (4.5 for text, 3.0 for UI parts & chart lines, 1.5 for ramp steps)
 * - `hcMin`: Increased-contrast target (7.0 AAA for text, 4.5 for UI/charts, 3.0 for ramp end-to-end)
 */
const PAIRS = [
  // Core text on primary surfaces
  { fg: '--text-primary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-sunken', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-interactive', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-primary', bg: '--surface-selected', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-secondary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },

  // Accent & interactive controls
  { fg: '--text-on-accent', bg: '--accent', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-hover', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--accent-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Focus & control borders
  { fg: '--focus-ring', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--focus-ring', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-control', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--border-strong', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Semantic status
  { fg: '--text-on-status', bg: '--status-success', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success-text', bg: '--status-success-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-success', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-warning', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning-text', bg: '--status-warning-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-warning', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-danger', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger-text', bg: '--status-danger-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-danger', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--text-on-status', bg: '--status-info', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info-text', bg: '--status-info-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--status-info', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Wellbeing-safe over-target nutrition
  { fg: '--nutrition-over-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over-text', bg: '--nutrition-over-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--nutrition-over', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Macros (text labels & bar/ring fills)
  { fg: '--macro-energy-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy-text', bg: '--macro-energy-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-energy', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-protein-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein-text', bg: '--macro-protein-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-protein', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-carbs-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs-text', bg: '--macro-carbs-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-carbs', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fat-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat-text', bg: '--macro-fat-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fat', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-fiber-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber-text', bg: '--macro-fiber-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-fiber', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  { fg: '--macro-water-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water-text', bg: '--macro-water-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--macro-water', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Chart series 1-6 & axes
  { fg: '--chart-1', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-2', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-3', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-4', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-5', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-6', bg: '--surface-raised', kind: 'Chart', min: 3.0, hcMin: 4.5 },
  { fg: '--chart-axis', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },

  // Muscle-map ramp steps (>= 1.5:1 adjacent & vs surface-raised; >= 3.0:1 end-to-end)
  { fg: '--muscle-0', bg: '--surface-raised', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-1', bg: '--muscle-0', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-2', bg: '--muscle-1', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-3', bg: '--muscle-2', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-3', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-4', bg: '--muscle-0', kind: 'Ramp span', min: 3.0, hcMin: 3.0 },
  { fg: '--muscle-stroke', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
];

function main() {
  const css = readFileSync(TOKENS_PATH, 'utf8');
  const themes = parseThemes(css);
  const themeNames = Object.keys(themes);

  let failures = 0;
  let totalChecks = 0;

  const lines = [];
  lines.push(
    '| Foreground | Background | Role | Min | Light | Dark | Light HC | Dark HC | Status |',
  );
  lines.push('|---|---|---|---:|---:|---:|---:|---:|---|');

  for (const pair of PAIRS) {
    const cells = [];
    let pairOk = true;

    for (const themeName of themeNames) {
      const palette = themes[themeName];
      const fgHex = palette[pair.fg];
      const bgHex = palette[pair.bg];
      if (!fgHex || !bgHex) {
        throw new Error(
          `Missing token in ${themeName}: ${pair.fg}=${String(fgHex)}, ${pair.bg}=${String(bgHex)}`,
        );
      }
      const ratio = contrastRatio(fgHex, bgHex);
      const isHc = themeName.endsWith('HC');
      const required = isHc ? pair.hcMin : pair.min;
      const ok = ratio >= required;
      totalChecks += 1;
      if (!ok) {
        failures += 1;
        pairOk = false;
      }
      const marker = ok ? '' : ' FAIL';
      cells.push(`${ratio.toFixed(2)}:1${marker}`);
    }

    lines.push(
      `| \`${pair.fg}\` | \`${pair.bg}\` | ${pair.kind} | ${pair.min.toFixed(1)}:1 | ${cells.join(' | ')} | ${pairOk ? 'PASS' : 'FAIL'} |`,
    );
  }

  // CVD check: Machado (2009) protanopia & deuteranopia CIE76 ΔE for --chart-2 vs --chart-4
  const cvdChecks = [
    { theme: 'Light', minProtan: 10 },
    { theme: 'Light HC', minProtan: 10 },
  ];
  const cvdLines = [];
  for (const check of cvdChecks) {
    const palette = themes[check.theme];
    const protanDe = deltaE76(
      rgbToLab(simulateCvd(palette['--chart-2'], MACHADO_PROTAN)),
      rgbToLab(simulateCvd(palette['--chart-4'], MACHADO_PROTAN)),
    );
    const deutanDe = deltaE76(
      rgbToLab(simulateCvd(palette['--chart-2'], MACHADO_DEUTAN)),
      rgbToLab(simulateCvd(palette['--chart-4'], MACHADO_DEUTAN)),
    );
    const ok = protanDe >= check.minProtan;
    totalChecks += 1;
    if (!ok) failures += 1;
    cvdLines.push(
      `- ${check.theme} \`--chart-2\` (${palette['--chart-2']}) vs \`--chart-4\` (${palette['--chart-4']}): protan ΔE = ${protanDe.toFixed(1)} (min ${String(check.minProtan)}), deutan ΔE = ${deutanDe.toFixed(1)} — ${ok ? 'PASS' : 'FAIL'}`,
    );
  }

  console.log(lines.join('\n'));
  console.log('');
  console.log('CVD separation (Machado 2009, CIE76 ΔE):');
  console.log(cvdLines.join('\n'));
  console.log('');
  console.log(
    'Theme block parity: media vs [data-theme]/[data-contrast] copies verified IDENTICAL.',
  );
  console.log(
    `Checked ${String(PAIRS.length)} semantic pairs across ${String(themeNames.length)} themes + ${String(cvdChecks.length)} CVD checks (${String(totalChecks)} checks): ${failures === 0 ? 'ALL PASS' : `${String(failures)} FAILED`}.`,
  );

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
