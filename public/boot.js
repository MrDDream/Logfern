// Applique le thème et la langue mémorisés avant le premier affichage, pour éviter
// un flash sombre quand le thème clair est choisi. Script classique (pas un module)
// afin de s'exécuter avant le rendu ; `src/prefs.tsx` prend ensuite le relais.
(function () {
  try {
    var p = JSON.parse(localStorage.getItem('logfern.ui') || '{}');
    var root = document.documentElement;
    if (p.theme === 'light' || p.theme === 'dark') root.dataset.theme = p.theme;
    if (p.lang === 'fr' || p.lang === 'en') root.lang = p.lang;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && p.theme === 'light') meta.setAttribute('content', '#F4F6F5');
  } catch (e) { /* stockage indisponible : thème sombre par défaut */ }
})();
