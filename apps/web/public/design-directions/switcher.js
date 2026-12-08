/* Throwaway design-direction switcher for screenshots (strict CSP, zero inline scripts/styles). */
(() => {
  const ALLOWED = new Set(['clean-sheet', 'graphite-grid', 'tactile-studio', 'graphite-lavender']);
  const dir = window.localStorage.getItem('castiron.designDirection');
  if (!dir || !ALLOWED.has(dir)) return;

  const rawTheme = window.localStorage.getItem('castiron.designTheme');
  const theme =
    rawTheme === 'light' || rawTheme === 'dark'
      ? rawTheme
      : window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';

  const contrast = window.localStorage.getItem('castiron.designContrast');
  const root = document.documentElement;
  root.dataset.direction = dir;
  root.dataset.theme = theme;
  if (contrast === 'more') root.dataset.contrast = 'more';

  const head = document.head;
  const appendCss = (href) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    head.appendChild(link);
  };
  appendCss('/design-directions/figtree.css');
  appendCss(`/design-directions/${dir}.css`);
})();
