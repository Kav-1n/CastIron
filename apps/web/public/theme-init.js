(() => {
  try {
    var t = localStorage.getItem('castiron.theme');
    if (t === 'light' || t === 'dark') {
      document.documentElement.dataset.theme = t;
    }
  } catch {
    // Ignore storage errors (private browsing, blocked storage).
  }
})();
