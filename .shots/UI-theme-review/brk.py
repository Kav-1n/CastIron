#!/usr/bin/env python3
"""Re-review 1 break-and-revert helper. `brk.py <set>` backs up and breaks; `brk.py restore` restores every file."""
import shutil, sys, os
ROOT = '/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-theme-review'
BAK = '/tmp/uitr-rr1-bak'
TOK = 'apps/web/src/ui/tokens.css'
IDX = 'apps/web/index.html'
STY = 'apps/web/src/app/styles.css'
CHART = 'apps/web/src/ui/ChartContainer.tsx'
THEME = 'apps/web/src/app/theme.ts'
INIT = 'apps/web/public/theme-init.js'
FILES = [TOK, IDX, STY, CHART, THEME, INIT]

def edit(path, old, new):
    p = os.path.join(ROOT, path)
    s = open(p).read()
    assert s.count(old) >= 1, (path, old)
    open(p, 'w').write(s.replace(old, new, 1))

def append(path, text):
    with open(os.path.join(ROOT, path), 'a') as f:
        f.write(text)

arg = sys.argv[1]
if arg == 'restore':
    for f in FILES:
        b = os.path.join(BAK, f)
        if os.path.exists(b):
            shutil.copyfile(b, os.path.join(ROOT, f))
    sys.exit(0)

os.makedirs(BAK, exist_ok=True)
for f in FILES:
    b = os.path.join(BAK, f)
    if not os.path.exists(b):
        os.makedirs(os.path.dirname(b), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, f), b)

if arg == 'A':
    # 1. forced colours: drop forced-color-adjust: none from the selected-state rule.
    edit(TOK, "  [data-ui='set-row'][data-completed='true'] {\n    forced-color-adjust: none;\n", "  [data-ui='set-row'][data-completed='true'] {\n")
    # 2. dark-only contrast regression on /progress/volume only.
    append(TOK, "\n@media (prefers-color-scheme: dark) { main:has(a[aria-current='page'][href='/progress/volume']) h1 { color: #3a3f47 !important; } }\n")
    # 3. HC-only contrast regression on dialog headings only.
    append(TOK, "\n@media (prefers-contrast: more) { [role='dialog'] h2 { color: #9a9a9a !important; } }\n")
    # 4. wrong light theme-color meta.
    edit(IDX, 'content="#f3f5f8" media="(prefers-color-scheme: light)"', 'content="#ffffff" media="(prefers-color-scheme: light)"')
elif arg == 'B':
    # 5. no redraw on OS scheme change.
    edit(CHART, "    colorSchemeQuery?.addEventListener('change', bump);", "    // colorSchemeQuery?.addEventListener('change', bump);")
    # 6. body background no longer follows the canvas token.
    edit(STY, "    min-height: 100dvh;\n    background-color: var(--surface-canvas);", "    min-height: 100dvh;\n    background-color: #0e1116;")
elif arg == 'F':
    # 10. light theme-color written by the boot script and the theme module is wrong.
    edit(THEME, "  light: '#f3f5f8',", "  light: '#ffffff',")
    edit(INIT, "light: '#f3f5f8'", "light: '#ffffff'")
elif arg == 'C':
    # 7. no redraw on data-theme attribute change (explicit theme via storage).
    edit(CHART, "const observer = typeof MutationObserver !== 'undefined' ? new MutationObserver(bump) : null;", "const observer = null as MutationObserver | null;")
elif arg == 'D':
    # 8. grid colour no longer read from the token.
    edit(CHART, "const gridColor = readCssColor('--chart-grid', '#262e3a');", "const gridColor = '#262e3a';")
elif arg == 'E':
    # 9. theme module ignores castiron.theme storage writes.
    edit(THEME, "  const unsubStorage = subscribeDeviceKey(THEME_STORAGE_KEY, () => {", "  const unsubStorage = subscribeDeviceKey('castiron.theme-broken', () => {")
else:
    raise SystemExit('unknown set')
