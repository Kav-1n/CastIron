import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ShotRecord } from './capture';

/**
 * Global teardown of the Q3 capture: turns the sidecar records in `.shots/Q3/<area>/.meta/*.json` into
 * - `.shots/Q3/manifest.json` (every image: area, route, state, theme, size, profile, files, known items, flows),
 * - `.shots/Q3/<area>/manifest.json` and `.shots/Q3/<area>/index.html` (one contact sheet per area),
 * - `.shots/Q3/index.html` (the areas, the known items of spec deliverable 2 and the taps-and-time table).
 * It reads whatever is on disk, so a one-area run refreshes that area's sheet and keeps the others.
 */

const ROOT = join(process.cwd(), '.shots', 'Q3');

export interface FlowRecord {
  readonly flow: string;
  readonly project: string;
  readonly taps: number;
  readonly budget: string;
  readonly ms: number;
  readonly steps: readonly string[];
}

function readJsonDir<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const STYLE = `
:root{color-scheme:light dark;font:14px/1.4 system-ui,sans-serif}
body{margin:0 auto;padding:16px;max-width:1800px}
h1{font-size:20px}h2{font-size:16px;margin:28px 0 8px;border-bottom:1px solid #8886;padding-bottom:4px}
nav a{margin-right:12px;white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
figure{margin:0;padding:8px;border:1px solid #8884;border-radius:8px}
figure img{display:block;width:100%;height:260px;object-fit:cover;object-position:top;border-radius:4px;background:#8882}
figcaption{margin-top:6px;font-size:12px;word-break:break-word}
.k{display:inline-block;margin-top:4px;padding:1px 6px;border-radius:9px;background:#d9770633;font-size:11px}
code{font-size:11px}table{border-collapse:collapse}td,th{border:1px solid #8886;padding:4px 8px;text-align:left;vertical-align:top}
`;

function figure(shot: ShotRecord, prefix: string): string {
  const src = `${prefix}${shot.first ?? shot.full}`;
  const known = (shot.known ?? [])
    .map((item) => `<span class="k">${escapeHtml(item)}</span>`)
    .join(' ');
  const firstLink = shot.first === null ? '' : ` · <a href="${prefix}${shot.full}">full page</a>`;
  const text = shot.textScale === 1 ? '' : ` · text ${String(Math.round(shot.textScale * 100))}%`;
  const cut =
    shot.truncatedAt === undefined
      ? ''
      : ` · page ${String(shot.fullHeight)} px tall, image stops at ${String(shot.truncatedAt)} px`;
  return `<figure id="${escapeHtml(shot.full)}"><a href="${prefix}${shot.full}"><img loading="lazy" src="${src}" alt=""></a>
<figcaption><strong>${escapeHtml(shot.route)}</strong><br>${escapeHtml(shot.state)} · ${shot.theme} · ${String(shot.width)}×${String(shot.height)}${text}${cut}${firstLink}<br><code>${escapeHtml(shot.full)}</code>${shot.note === undefined ? '' : `<br>${escapeHtml(shot.note)}`}${known === '' ? '' : `<br>${known}`}</figcaption></figure>`;
}

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>\n`;
}

export default function teardown(): void {
  if (!existsSync(ROOT)) return;
  const areas = readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(ROOT, entry.name, '.meta')))
    .map((entry) => entry.name)
    .sort();
  const all: ShotRecord[] = [];
  for (const area of areas) {
    const shots = readJsonDir<ShotRecord>(join(ROOT, area, '.meta'));
    all.push(...shots);
    const bySlug = new Map<string, ShotRecord[]>();
    for (const shot of shots) bySlug.set(shot.slug, [...(bySlug.get(shot.slug) ?? []), shot]);
    const sections = [...bySlug.entries()]
      .map(
        ([slug, group]) =>
          `<h2 id="${escapeHtml(slug)}">${escapeHtml(slug)} <small>(${String(group.length)})</small></h2><div class="grid">${group.map((shot) => figure(shot, '../')).join('\n')}</div>`,
      )
      .join('\n');
    const nav = `<p><a href="../index.html">All areas</a> · ${String(shots.length)} captures · <a href="manifest.json">manifest.json</a></p><nav>${[
      ...bySlug.keys(),
    ]
      .map((slug) => `<a href="#${escapeHtml(slug)}">${escapeHtml(slug)}</a>`)
      .join(' ')}</nav>`;
    writeFileSync(join(ROOT, area, 'index.html'), page(`Q3 capture: ${area}`, nav + sections));
    writeFileSync(join(ROOT, area, 'manifest.json'), `${JSON.stringify(shots, null, 2)}\n`);
  }

  const flows = readJsonDir<FlowRecord>(join(ROOT, 'flows'));
  const files = all.reduce((count, shot) => count + (shot.first === null ? 1 : 2), 0);
  writeFileSync(
    join(ROOT, 'manifest.json'),
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        layout:
          '<area>/<slug>__<state>-<theme>__<width>.png is the full page (or the screen when the page fits one screen, or for screen-only states); <same>.first.png is the first screen and exists only when the page scrolls. Paths are relative to .shots/Q3.',
        captures: all.length,
        files,
        areas: Object.fromEntries(
          areas.map((area) => [area, all.filter((shot) => shot.area === area).length]),
        ),
        flows,
        shots: all,
      },
      null,
      2,
    )}\n`,
  );

  const knownRows = all
    .flatMap((shot) =>
      (shot.known ?? []).map(
        (item) =>
          `<tr><td>${escapeHtml(item)}</td><td><a href="${escapeHtml(shot.full)}">${escapeHtml(shot.full)}</a></td></tr>`,
      ),
    )
    .sort()
    .join('\n');
  const flowRows = flows
    .map(
      (flow) =>
        `<tr><td>${escapeHtml(flow.flow)}</td><td>${escapeHtml(flow.project)}</td><td>${String(flow.taps)}</td><td>${escapeHtml(flow.budget)}</td><td>${String(flow.ms)} ms</td><td>${flow.steps.map(escapeHtml).join(' → ')}</td></tr>`,
    )
    .join('\n');
  const body = `<p>${String(all.length)} captures, ${String(files)} PNG files. <a href="manifest.json">manifest.json</a></p>
<ul>${areas.map((area) => `<li><a href="${area}/index.html">${area}</a> (${String(all.filter((shot) => shot.area === area).length)})</li>`).join('')}</ul>
<h2>Known items (Q3 deliverable 2)</h2><table><tr><th>Item</th><th>Image</th></tr>${knownRows}</table>
<h2>Taps and time</h2><table><tr><th>Flow</th><th>Project</th><th>Taps</th><th>Budget</th><th>First tap to saved</th><th>Steps</th></tr>${flowRows}</table>`;
  writeFileSync(join(ROOT, 'index.html'), page('Q3 capture', body));
}
