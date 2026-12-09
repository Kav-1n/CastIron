#!/usr/bin/env node
/**
 * Zero-dependency WCAG 2.1 contrast, CVD, theme-parity & static CSS contract checker
 * for `docs/design/tokens.css`.
 *
 * Audits:
 * 1. Every semantic text, UI control, macro, chart, and muscle-map pair across all four theme
 *    states: Light, Light HC, Dark, and Dark HC.
 * 2. Exact custom-property identity across every media/attribute mirror:
 *    - Dark: `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) }` === `:root[data-theme='dark']`
 *    - Light HC: `@media (prefers-contrast: more) { :root:not([data-theme='dark']) }` === `:root[data-contrast='more']:not([data-theme='dark'])`
 *    - Dark HC (all 4 triggers, ordered after Light HC):
 *      - `@media (prefers-color-scheme: dark) and (prefers-contrast: more) { :root:not([data-theme='light']) }`
 *      - `@media (prefers-contrast: more) { :root[data-theme='dark'] }`
 *      - `@media (prefers-color-scheme: dark) { :root[data-contrast='more']:not([data-theme='light']) }`
 *      - `:root[data-theme='dark'][data-contrast='more']`
 * 3. Linearised Machado, Oliveira & Fernandes (2009) severity 1.0 CVD CIE76 ΔE separation
 *    across all four themes:
 *    - all 15 pairs of `--chart-1`..`--chart-6` must reach ΔE76 >= 10 under protan AND deutan;
 *    - all 6 pairs of `--macro-energy`, `--macro-protein`, `--macro-carbs`, `--macro-fat` must
 *      reach ΔE76 >= 10 under protan AND deutan;
 *    - tritan ΔE76 is printed for all pairs as information (not enforced).
 * 4. Static CSS assertion: every `font:` shorthand declaration in `tokens.css` must be followed
 *    in the same rule body by `font-variant-numeric: tabular-nums`.
 * 5. Static contract assertion: every `[data-ui='...']` value in `tokens.css` appears in the
 *    `data-ui` contract table in `docs/design/components.md`.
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
const COMPONENTS_PATH = resolve(__dirname, '../components.md');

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

/** Locate a selector/at-rule header ending in `{` and return its braced body + start index. */
function findBlockWithIndex(css, pattern) {
  const match = pattern.exec(css);
  if (!match) {
    throw new Error(`Could not find expected block matching ${String(pattern)} in tokens.css`);
  }
  const openBrace = css.indexOf('{', match.index + match[0].length - 1);
  return { body: extractBracedBody(css, openBrace), index: match.index };
}

/** Locate a selector/at-rule header and return its braced body. */
function findBlock(css, pattern) {
  return findBlockWithIndex(css, pattern).body;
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

/**
 * Assert every `font:` shorthand declaration inside a CSS rule body in `tokens.css`
 * is followed later in the same rule body by `font-variant-numeric: tabular-nums`.
 */
function assertFontShorthandsRestateTabularNums(css) {
  let checked = 0;
  // Match leaf declaration blocks (blocks containing no nested `{` or `}`).
  const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
  let match = ruleRe.exec(css);
  while (match !== null) {
    const selector = match[1].trim();
    const body = match[2];
    const fontDeclRe = /(?:^|;)\s*font\s*:/g;
    let fontMatch = fontDeclRe.exec(body);
    while (fontMatch !== null) {
      checked += 1;
      const tail = body.slice(fontMatch.index + fontMatch[0].length);
      if (!/(?:^|;)\s*font-variant-numeric\s*:\s*tabular-nums\b/.test(tail)) {
        throw new Error(
          `Rule "${selector}" declares a \`font:\` shorthand without a following \`font-variant-numeric: tabular-nums\` in the same rule.`,
        );
      }
      fontMatch = fontDeclRe.exec(body);
    }
    match = ruleRe.exec(css);
  }
  if (checked === 0) {
    throw new Error('Expected at least one `font:` shorthand rule in tokens.css to audit.');
  }
  return checked;
}

/**
 * Assert every `[data-ui='...']` value referenced in `tokens.css` appears in a row
 * of the `### 5.1` `data-ui` contract table in `docs/design/components.md` (never prose).
 */
function assertDataUiContract(css, componentsMd) {
  const values = new Set();
  const re = /\[data-ui=['"]([a-z0-9-]+)['"]\]/g;
  let match = re.exec(css);
  while (match !== null) {
    values.add(match[1]);
    match = re.exec(css);
  }
  if (values.size === 0) {
    throw new Error('Expected `[data-ui=...]` selectors in tokens.css.');
  }

  // Isolate strictly the `### 5.1` section and collect `data-ui="..."` tokens only from table rows.
  const sectionStart = componentsMd.search(/^###\s+5\.1\b/m);
  if (sectionStart === -1) {
    throw new Error('Could not find `### 5.1` data-ui contract table heading in components.md.');
  }
  const rest = componentsMd.slice(sectionStart);
  const firstNl = rest.indexOf('\n');
  const afterHeading = firstNl === -1 ? '' : rest.slice(firstNl + 1);
  const nextHeadingIdx = afterHeading.search(/^#{2,3}\s+/m);
  const section = nextHeadingIdx === -1 ? afterHeading : afterHeading.slice(0, nextHeadingIdx);

  const tableTokens = new Set();
  for (const line of section.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cols = trimmed.split('|').map((c) => c.trim());
    // Data row: cols[0] is empty before leading '|', cols[1] component, cols[2] attribute/hook
    const hookCol = cols[2] ?? '';
    const tokRe = /data-ui="([a-z0-9-]+)"/g;
    let tokMatch = tokRe.exec(hookCol);
    while (tokMatch !== null) {
      tableTokens.add(tokMatch[1]);
      tokMatch = tokRe.exec(hookCol);
    }
  }
  if (tableTokens.size === 0) {
    throw new Error('Found 0 `data-ui="..."` entries in components.md §5.1 contract table.');
  }

  const missing = [];
  for (const val of [...values].sort()) {
    if (!tableTokens.has(val)) {
      missing.push(val);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `data-ui values present in tokens.css but missing from components.md §5.1 contract table: ${missing.join(', ')}`,
    );
  }
  return values.size;
}

/** Parse Light, Light HC, Dark, and Dark HC theme blocks and verify every media/attribute mirror matches identically. */
function parseThemes(css) {
  const lightBaseBody = findBlock(css, /(?:^|\n):root\s*\{/);
  if (!/color-scheme:\s*light\s+dark\s*;/.test(lightBaseBody)) {
    throw new Error(':root must declare `color-scheme: light dark;`');
  }

  const lightAttrBody = findBlock(css, /(?:^|\n):root\[data-theme='light'\]\s*\{/);
  if (!/color-scheme:\s*light\s*;/.test(lightAttrBody)) {
    throw new Error(":root[data-theme='light'] must declare `color-scheme: light;`");
  }

  // Dark blocks (2 mirrors)
  const darkMedia = findBlockWithIndex(
    css,
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{/,
  );
  const darkAttr = findBlockWithIndex(css, /(?:^|\n):root\[data-theme='dark'\]\s*\{/);
  if (!/color-scheme:\s*dark\s*;/.test(darkAttr.body)) {
    throw new Error(":root[data-theme='dark'] must declare `color-scheme: dark;`");
  }
  assertPropsIdentical(
    "media(prefers-color-scheme:dark) :root:not([data-theme='light'])",
    extractAllCustomProps(darkMedia.body),
    ":root[data-theme='dark']",
    extractAllCustomProps(darkAttr.body),
  );

  // Light HC blocks (2 mirrors)
  const lightHcMedia = findBlockWithIndex(
    css,
    /@media\s*\(prefers-contrast:\s*more\)\s*\{\s*:root:not\(\[data-theme='dark'\]\)\s*\{/,
  );
  const lightHcAttr = findBlockWithIndex(
    css,
    /(?:^|\n):root\[data-contrast='more'\]:not\(\[data-theme='dark'\]\)\s*\{/,
  );
  assertPropsIdentical(
    "media(prefers-contrast:more) :root:not([data-theme='dark'])",
    extractAllCustomProps(lightHcMedia.body),
    ":root[data-contrast='more']:not([data-theme='dark'])",
    extractAllCustomProps(lightHcAttr.body),
  );

  // Dark HC blocks (4 mirrors, all ordered after Light HC)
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

  const darkHcCanonicalProps = extractAllCustomProps(darkHcAttrAttr.body);
  assertPropsIdentical(
    "media(dark and contrast:more) :root:not([data-theme='light'])",
    extractAllCustomProps(darkHcMediaMedia.body),
    ":root[data-theme='dark'][data-contrast='more']",
    darkHcCanonicalProps,
  );
  assertPropsIdentical(
    "media(contrast:more) :root[data-theme='dark']",
    extractAllCustomProps(darkHcMediaThemeAttr.body),
    ":root[data-theme='dark'][data-contrast='more']",
    darkHcCanonicalProps,
  );
  assertPropsIdentical(
    "media(dark) :root[data-contrast='more']:not([data-theme='light'])",
    extractAllCustomProps(darkHcMediaDarkContrastAttr.body),
    ":root[data-theme='dark'][data-contrast='more']",
    darkHcCanonicalProps,
  );

  const lastLightHcIndex = Math.max(lightHcMedia.index, lightHcAttr.index);
  const firstDarkHcIndex = Math.min(
    darkHcMediaMedia.index,
    darkHcMediaThemeAttr.index,
    darkHcMediaDarkContrastAttr.index,
    darkHcAttrAttr.index,
  );
  if (firstDarkHcIndex <= lastLightHcIndex) {
    throw new Error('All Dark HC blocks must appear AFTER Light HC blocks in tokens.css');
  }

  const light = extractHexVars(lightBaseBody);
  const lightHc = { ...light, ...extractHexVars(lightHcAttr.body) };
  const dark = { ...light, ...extractHexVars(darkAttr.body) };
  const darkHc = { ...dark, ...extractHexVars(darkHcAttrAttr.body) };

  return {
    Light: light,
    'Light HC': lightHc,
    Dark: dark,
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

// Machado, Oliveira & Fernandes (2009) severity 1.0 CVD simulation matrices (applied to linear RGB)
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

const MACHADO_TRITAN = [
  [1.255528, -0.076749, -0.178779],
  [-0.078411, 0.930809, 0.147602],
  [0.004733, 0.691367, 0.3039],
];

/** Convert sRGB hex -> linear RGB -> Machado CVD simulation -> clamped linear RGB. */
function simulateCvdLinear(hex, matrix) {
  const [R, G, B] = hexToRgb(hex).map(linearise);
  return matrix.map((row) => Math.max(0, Math.min(1, row[0] * R + row[1] * G + row[2] * B)));
}

/** Convert linear RGB (D65) directly to CIE76 L*a*b*. */
function linearRgbToLab([R, G, B]) {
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

function cvdDeltaE(hexA, hexB, matrix) {
  return deltaE76(
    linearRgbToLab(simulateCvdLinear(hexA, matrix)),
    linearRgbToLab(simulateCvdLinear(hexB, matrix)),
  );
}

/**
 * Audited semantic contrast pairs.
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
  { fg: '--text-secondary', bg: '--surface-sunken', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-tertiary', bg: '--surface-sunken', kind: 'Text', min: 4.5, hcMin: 7.0 },

  // Accent & interactive controls
  { fg: '--text-on-accent', bg: '--accent', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-hover', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--text-on-accent', bg: '--accent-pressed', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-canvas', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-raised', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-overlay', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--surface-selected', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent-text', bg: '--accent-soft', kind: 'Text', min: 4.5, hcMin: 7.0 },
  { fg: '--accent', bg: '--surface-canvas', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },
  { fg: '--accent', bg: '--surface-sunken', kind: 'UI', min: 3.0, hcMin: 4.5 },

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

  // Muscle-map roles (warm red primary, lighter orange/yellow secondary, neutral grey body)
  { fg: '--muscle-body', bg: '--surface-raised', kind: 'Muscle role', min: 1.5, hcMin: 1.5 },
  { fg: '--muscle-primary', bg: '--muscle-body', kind: 'Muscle role', min: 3.0, hcMin: 4.5 },
  { fg: '--muscle-secondary', bg: '--muscle-body', kind: 'Muscle role', min: 2.0, hcMin: 3.0 },
  { fg: '--muscle-primary', bg: '--muscle-secondary', kind: 'Muscle role', min: 1.5, hcMin: 1.5 },

  // Muscle-map ramp steps (Light/Light HC adjacent >= 1.5:1; Dark 1.38 / Dark HC 1.43 per Kavin's
  // 2026-12-09 03:45 UTC decision to keep the Dark ramp running grey -> amber -> orange -> red)
  { fg: '--muscle-0', bg: '--surface-raised', kind: 'Ramp', min: 1.5, hcMin: 1.5 },
  {
    fg: '--muscle-1',
    bg: '--muscle-0',
    kind: 'Ramp',
    min: 1.5,
    hcMin: 1.5,
    darkMin: 1.38,
    darkHcMin: 1.43,
  },
  {
    fg: '--muscle-2',
    bg: '--muscle-1',
    kind: 'Ramp',
    min: 1.5,
    hcMin: 1.5,
    darkMin: 1.38,
    darkHcMin: 1.43,
  },
  {
    fg: '--muscle-3',
    bg: '--muscle-2',
    kind: 'Ramp',
    min: 1.5,
    hcMin: 1.5,
    darkMin: 1.38,
    darkHcMin: 1.43,
  },
  {
    fg: '--muscle-4',
    bg: '--muscle-3',
    kind: 'Ramp',
    min: 1.5,
    hcMin: 1.5,
    darkMin: 1.38,
    darkHcMin: 1.43,
  },
  { fg: '--muscle-4', bg: '--muscle-0', kind: 'Ramp span', min: 3.0, hcMin: 3.0 },
  { fg: '--muscle-stroke', bg: '--surface-raised', kind: 'UI', min: 3.0, hcMin: 4.5 },

  // Progress overview workout calendar
  { fg: '--calendar-day-active', bg: '--surface-raised', kind: 'Calendar', min: 3.0, hcMin: 4.5 },
  { fg: '--calendar-day-empty', bg: '--surface-raised', kind: 'Calendar', min: 1.5, hcMin: 1.5 },
  { fg: '--calendar-day-active', bg: '--calendar-day-empty', kind: 'Calendar', min: 3.0, hcMin: 4.5 },
];

const CVD_GROUPS = [
  {
    name: 'Chart series 1–6 (15 pairs)',
    tokens: ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--chart-6'],
    minDeltaE: 10,
  },
  {
    name: 'Core macros (6 pairs)',
    tokens: ['--macro-energy', '--macro-protein', '--macro-carbs', '--macro-fat'],
    minDeltaE: 10,
  },
  {
    name: 'Muscle roles (3 pairs)',
    tokens: ['--muscle-primary', '--muscle-secondary', '--muscle-body'],
    minDeltaE: 10,
  },
];

function main() {
  const cssRaw = readFileSync(TOKENS_PATH, 'utf8');
  const css = stripComments(cssRaw);
  const componentsMd = readFileSync(COMPONENTS_PATH, 'utf8');

  const fontShorthandsChecked = assertFontShorthandsRestateTabularNums(css);
  const dataUiCount = assertDataUiContract(css, componentsMd);
  const themes = parseThemes(css);
  const themeNames = Object.keys(themes);

  let failures = 0;
  let totalChecks = 0;

  const lines = [];
  lines.push('| Foreground | Background | Role | Min | Light | Light HC | Dark | Dark HC | Status |');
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
      const isDark = themeName.startsWith('Dark');
      const required = isDark
        ? isHc
          ? (pair.darkHcMin ?? pair.hcMin)
          : (pair.darkMin ?? pair.min)
        : isHc
          ? pair.hcMin
          : pair.min;
      const ok = ratio >= required;
      totalChecks += 1;
      if (!ok) {
        failures += 1;
        pairOk = false;
      }
      const marker = ok ? '' : ' FAIL';
      cells.push(`${ratio.toFixed(2)}:1${marker}`);
    }

    const minParts = [];
    if (pair.darkMin !== undefined && pair.darkMin !== pair.min) {
      minParts.push(`D ${pair.darkMin.toFixed(2)}`);
    }
    if (pair.darkHcMin !== undefined && pair.darkHcMin !== pair.hcMin) {
      minParts.push(`DHC ${pair.darkHcMin.toFixed(2)}`);
    }
    const minLabel =
      minParts.length > 0
        ? `${pair.min.toFixed(1)}:1 (${minParts.join(', ')})`
        : `${pair.min.toFixed(1)}:1`;

    const status = pairOk ? 'PASS' : 'FAIL';
    const row = [
      `\`${pair.fg}\``,
      `\`${pair.bg}\``,
      pair.kind,
      minLabel,
      ...cells,
      status,
    ].join(' | ');
    lines.push(`| ${row} |`);
  }

  // Pairwise linearised Machado (2009) CVD checks across both themes
  const cvdSummaryRows = [];
  cvdSummaryRows.push(
    '| Group | Theme | Min protan ΔE (worst pair) | Min deutan ΔE (worst pair) | Min tritan ΔE (info) | Status |',
  );
  cvdSummaryRows.push('|---|---|---|---|---|---|');

  const cvdDetailRows = [];
  let cvdPairCount = 0;

  for (const group of CVD_GROUPS) {
    for (const themeName of themeNames) {
      const palette = themes[themeName];
      let minP = { val: Infinity, pair: '' };
      let minD = { val: Infinity, pair: '' };
      let minT = { val: Infinity, pair: '' };
      let groupOk = true;

      for (let i = 0; i < group.tokens.length; i += 1) {
        for (let j = i + 1; j < group.tokens.length; j += 1) {
          const tokA = group.tokens[i];
          const tokB = group.tokens[j];
          const p = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_PROTAN);
          const d = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_DEUTAN);
          const t = cvdDeltaE(palette[tokA], palette[tokB], MACHADO_TRITAN);
          const shortA = tokA.replace(/^--(chart|macro|muscle)-/, '');
          const shortB = tokB.replace(/^--(chart|macro|muscle)-/, '');
          const pairLabel = `${shortA}/${shortB}`;
          cvdPairCount += 1;
          totalChecks += 2; // protan + deutan enforced

          if (p < minP.val) minP = { val: p, pair: pairLabel };
          if (d < minD.val) minD = { val: d, pair: pairLabel };
          if (t < minT.val) minT = { val: t, pair: pairLabel };

          if (p < group.minDeltaE || d < group.minDeltaE) {
            failures += (p < group.minDeltaE ? 1 : 0) + (d < group.minDeltaE ? 1 : 0);
            groupOk = false;
            cvdDetailRows.push(
              `  FAIL [${themeName}] ${tokA} vs ${tokB}: protan=${p.toFixed(1)}, deutan=${d.toFixed(1)}, tritan=${t.toFixed(1)}`,
            );
          }
        }
      }

      cvdSummaryRows.push(
        `| ${group.name} | ${themeName} | ${minP.val.toFixed(1)} (${minP.pair}) | ${minD.val.toFixed(1)} (${minD.pair}) | ${minT.val.toFixed(1)} (${minT.pair}) | ${groupOk ? 'PASS' : 'FAIL'} |`,
      );
    }
  }

  console.log(lines.join('\n'));
  console.log('');
  console.log(
    'CVD separation (linearised Machado 2009 severity 1.0, CIE76 ΔE; protan & deutan >= 10 enforced, tritan informational):',
  );
  console.log(cvdSummaryRows.join('\n'));
  if (cvdDetailRows.length > 0) {
    console.log(cvdDetailRows.join('\n'));
  }
  console.log('');
  console.log(
    `Static assertions: theme block parity IDENTICAL; ${String(fontShorthandsChecked)} font shorthand rule(s) restate tabular-nums; ${String(dataUiCount)} data-ui tokens matched in components.md.`,
  );
  console.log(
    `Checked ${String(PAIRS.length)} contrast pairs across ${String(themeNames.length)} themes + ${String(cvdPairCount)} CVD pairs (protan & deutan) (${String(totalChecks)} checks): ${failures === 0 ? 'ALL PASS' : `${String(failures)} FAILED`}.`,
  );

  if (failures > 0) {
    process.exitCode = 1;
  }
}

main();
