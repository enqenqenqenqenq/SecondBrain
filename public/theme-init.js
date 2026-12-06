// Тема ставится до отрисовки, иначе при тёмном выборе мелькнёт светлый фон
try {
  var choice = localStorage.getItem('secondbrain.theme')
  var systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  var dark = choice === 'dark' || (choice !== 'light' && systemDark)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
} catch {}
