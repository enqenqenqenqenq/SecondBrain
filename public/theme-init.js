// Тема и акцент ставятся до отрисовки, иначе при тёмном выборе мелькнёт светлый фон
try {
  var choice = localStorage.getItem('secondbrain.theme')
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  var theme =
    choice === 'amoled'
      ? 'amoled'
      : choice === 'dark' || (choice !== 'light' && systemDark)
        ? 'dark'
        : 'light'
  document.documentElement.dataset.theme = theme
  var accent = localStorage.getItem('secondbrain.accent')
  if (
    accent === 'violet' ||
    accent === 'emerald' ||
    accent === 'amber' ||
    accent === 'rose' ||
    accent === 'blue'
  ) {
    document.documentElement.dataset.accent = accent
  }
} catch {}
