// Re-review 1: settings section nav and checkbox labels under forced colours, fix as shipped vs the backplate state
// before (selected-state forced-color-adjust forced back to auto by an injected style). Run against :4989.
import { chromium } from 'playwright';

const DIR = '/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-theme-review/.shots/UI-theme-review';
const BEFORE = `[aria-selected='true'],[aria-current='page'],[data-selected],[data-ui='segmented-item'][aria-pressed='true'],[data-ui='switch'][data-selected],[data-ui='set-row'][data-completed='true'],[role='option'][aria-selected='true'],[role='row'][aria-selected='true']{forced-color-adjust:auto !important}`;
const b = await chromium.launch();
for (const [w, h] of [[1440, 900], [390, 844]]) {
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, bypassCSP: true });
    const p = await ctx.newPage();
    await p.emulateMedia({ colorScheme: scheme, forcedColors: 'active' });
    await p.goto('http://localhost:4989/settings/diary');
    await p.waitForTimeout(2000);
    const sys = await p.evaluate(() => {
      const d = document.createElement('div');
      document.body.append(d);
      const o = {};
      for (const k of ['Canvas', 'CanvasText', 'Highlight', 'HighlightText', 'SelectedItem', 'SelectedItemText']) {
        d.style.color = k;
        o[k] = getComputedStyle(d).color;
      }
      d.remove();
      return o;
    });
    const lum = (rgb) => {
      const [r, g, bb] = rgb.match(/\d+/g).slice(0, 3).map(Number).map((c) => {
        c /= 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
    };
    const blend = (fg, bgc) => {
      const m = fg.match(/[\d.]+/g).map(Number);
      const a = m[3] ?? 1;
      const base = bgc.match(/\d+/g).map(Number);
      return `rgb(${[0, 1, 2].map((i) => Math.round(m[i] * a + base[i] * (1 - a))).join(',')})`;
    };
    const ratio = (a, c) => {
      c = blend(c, sys.Canvas);
      const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m);
      return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
    };
    const texts = await p.evaluate(() =>
      [...document.querySelectorAll('[aria-current="page"] span, label[data-selected] span')]
        .filter((e) => e.getBoundingClientRect().width > 0 && e.textContent.trim() && !e.querySelector('span'))
        .map((e) => ({ text: e.textContent.trim().slice(0, 32), color: getComputedStyle(e).color, fca: getComputedStyle(e).forcedColorAdjust })),
    );
    console.log(JSON.stringify({ w, scheme, sys }));
    for (const t of texts.slice(0, 6)) console.log('  ', JSON.stringify({ ...t, vsHighlight: ratio(t.color, sys.Highlight) }));
    await p.screenshot({ path: `${DIR}/rr1-forced-${scheme}-settings-diary-${w}x${h}.png` });
    await p.addStyleTag({ content: BEFORE });
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${DIR}/rr1-forced-${scheme}-settings-diary-${w}x${h}-auto-before.png` });
    await ctx.close();
  }
}
await b.close();
