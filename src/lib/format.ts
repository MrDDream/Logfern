// Formatage des nombres, tailles et dates selon la langue de l'interface.

export type Lang = 'en' | 'fr';

let lang: Lang = 'en';
/** Appelé par le fournisseur i18n à chaque changement de langue. */
export function setFormatLang(l: Lang): void { lang = l; }
const locale = () => (lang === 'fr' ? 'fr-FR' : 'en-GB');

export function pad(n: number | string, w = 2): string {
  let s = String(n);
  while (s.length < w) s = '0' + s;
  return s;
}

export function fmtNum(n: number): string {
  return Number(n).toLocaleString(locale());
}

export function fmtSize(b: number): string {
  const u = lang === 'fr' ? ['o', 'Ko', 'Mo'] : ['B', 'KB', 'MB'];
  const dec = (x: number) => x.toFixed(1).replace('.', lang === 'fr' ? ',' : '.');
  if (b < 1024) return b + ' ' + u[0];
  if (b < 1048576) return dec(b / 1024) + ' ' + u[1];
  return dec(b / 1048576) + ' ' + u[2];
}

export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.' + pad(d.getMilliseconds(), 3);
}

/** Heure précédée du jour et du mois (fichiers couvrant plusieurs jours). */
export function fmtClockD(ms: number): string {
  const d = new Date(ms);
  return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + fmtClock(ms);
}

export function fmtFull(ms: number, timeOnly?: boolean): string {
  if (timeOnly) return fmtClock(ms);
  const d = new Date(ms);
  return d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    + (lang === 'fr' ? ' à ' : ', ') + fmtClock(ms);
}

/** Libellé d'axe de l'histogramme, plus ou moins précis selon la durée couverte. */
export function fmtAxis(ms: number, span: number): string {
  const d = new Date(ms);
  const t = pad(d.getHours()) + ':' + pad(d.getMinutes()) + (span < 600000 ? ':' + pad(d.getSeconds()) : '');
  return span > 86400000 ? pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + t : t;
}

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' s';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' min' + (s % 60 ? ' ' + pad(s % 60) + ' s' : '');
  const h = Math.floor(m / 60);
  if (h < 48) return h + ' h ' + pad(m % 60);
  const d = Math.floor(h / 24);
  return d + (lang === 'fr' ? ' j ' : ' d ') + (h % 24) + ' h';
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
