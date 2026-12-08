(function () {
  var THEME_KEY = 'castiron.theme';
  var THEME_COLORS = { light: '#f3f5f8', dark: '#0e1116' };

  var stored = null;
  try {
    stored = window.localStorage.getItem(THEME_KEY);
  } catch {
    stored = null;
  }

  var root = document.documentElement;
  var colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  var themeMetas = document.querySelectorAll('meta[name="theme-color"]');

  if (stored === 'light' || stored === 'dark') {
    if (root) root.dataset.theme = stored;
    if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', stored);
    var color = THEME_COLORS[stored];
    for (var i = 0; i < themeMetas.length; i += 1) {
      themeMetas[i].setAttribute('content', color);
    }
    return;
  }

  if (root) delete root.dataset.theme;
  if (colorSchemeMeta) colorSchemeMeta.setAttribute('content', 'light dark');
  for (var j = 0; j < themeMetas.length; j += 1) {
    var media = themeMetas[j].getAttribute('media') || '';
    themeMetas[j].setAttribute(
      'content',
      media.indexOf('dark') !== -1 ? THEME_COLORS.dark : THEME_COLORS.light,
    );
  }
})();
