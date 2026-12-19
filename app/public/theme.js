// Vóór het tekenen, zodat er geen flits is.
(function () {
  let keuze = 'auto';
  try { keuze = localStorage.getItem('pulse-thema') || 'auto'; } catch (e) { /* geen opslag */ }
  const media = matchMedia('(prefers-color-scheme: dark)');
  const toepassen = () => {
    document.documentElement.dataset.theme = keuze === 'auto' ? (media.matches ? 'donker' : 'licht') : keuze;
    document.documentElement.dataset.keuze = keuze;
  };
  media.addEventListener('change', toepassen);
  window.zetThema = (waarde) => {
    keuze = waarde;
    try { localStorage.setItem('pulse-thema', waarde); } catch (e) { /* geen opslag */ }
    toepassen();
  };
  toepassen();
})();
