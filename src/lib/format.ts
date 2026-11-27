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

let utc = false;
/** Affichage des heures en UTC plutôt qu'en heure locale (appelé par le fournisseur de préférences). */
export function setFormatTz(zone: 'local' | 'utc'): void { utc = zone === 'utc'; }

/** Composantes d'une date dans le fuseau d'affichage. */
function parts(ms: number) {
  const d = new Date(ms);
  return utc
    ? { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), ms: d.getUTCMilliseconds() }
    : { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds() };
}

/** Identifiant du jour (pour savoir si un fichier couvre plusieurs jours). */
export function dayKey(ms: number): number {
  const p = parts(ms);
  return p.y * 10000 + p.mo * 100 + p.d;
}

/** Jour (AAAAMMJJ) et seconde dans la journée d'un instant, dans le fuseau d'affichage. */
export function dayAndSecond(ms: number): [number, number] {
  const p = parts(ms);
  return [p.y * 10000 + p.mo * 100 + p.d, p.h * 3600 + p.mi * 60 + p.s];
}

/** Valeur d'un champ `date` (AAAA-MM-JJ) pour un instant, dans le fuseau d'affichage. */
export function toDateInput(ms: number): string {
  const p = parts(ms);
  return p.y + '-' + pad(p.mo) + '-' + pad(p.d);
}

/** Jour (AAAAMMJJ) d'un champ `date` ; null si la valeur est vide ou invalide. */
export function parseDay(value: string): number | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? +m[1] * 10000 + +m[2] * 100 + +m[3] : null;
}

/** Jour AAAAMMJJ affiché en JJ/MM/AAAA. */
export function fmtDay(day: number): string {
  return pad(day % 100) + '/' + pad(Math.floor(day / 100) % 100) + '/' + Math.floor(day / 10000);
}

/**
 * Heure du jour saisie à la main, en secondes : « 14 », « 14:05 », « 14h05 », « 14:05:30 ».
 * Renvoie null si le texte est vide ou n'est pas une heure valide sur 24 h.
 */
export function parseClock(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2})(?:\s*[:hH]\s*(\d{2})?(?::(\d{2}))?)?$/);
  if (!m) return null;
  const h = +m[1], mi = +(m[2] || 0), s = +(m[3] || 0);
  if (h > 24 || mi > 59 || s > 59 || (h === 24 && (mi || s))) return null;
  return h * 3600 + mi * 60 + s;
}

/** Seconde du jour affichée en HH:MM (ou HH:MM:SS si elle n'est pas ronde). */
export function fmtClockOfDay(sec: number): string {
  const h = Math.floor(sec / 3600), mi = Math.floor((sec % 3600) / 60), s = sec % 60;
  return pad(h) + ':' + pad(mi) + (s ? ':' + pad(s) : '');
}

export function fmtClock(ms: number): string {
  const p = parts(ms);
  return pad(p.h) + ':' + pad(p.mi) + ':' + pad(p.s) + '.' + pad(p.ms, 3);
}

/** Heure précédée du jour et du mois (fichiers couvrant plusieurs jours). */
export function fmtClockD(ms: number): string {
  const p = parts(ms);
  return pad(p.d) + '/' + pad(p.mo) + ' ' + fmtClock(ms);
}

export function fmtFull(ms: number, timeOnly?: boolean): string {
  if (timeOnly) return fmtClock(ms);
  const day = new Date(ms).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: utc ? 'UTC' : undefined });
  return day + (lang === 'fr' ? ' à ' : ', ') + fmtClock(ms) + (utc ? ' UTC' : '');
}

/** Libellé d'axe de l'histogramme, plus ou moins précis selon la durée couverte. */
export function fmtAxis(ms: number, span: number): string {
  const p = parts(ms);
  const t = pad(p.h) + ':' + pad(p.mi) + (span < 600000 ? ':' + pad(p.s) : '');
  return span > 86400000 ? pad(p.d) + '/' + pad(p.mo) + ' ' + t : t;
}

/** Écart entre deux lignes : « +120 ms », « +3.4 s », puis durées plus longues. */
export function fmtDelta(ms: number): string {
  const a = Math.abs(ms);
  if (a < 1000) return '+' + Math.round(a) + ' ms';
  if (a < 60000) return '+' + (a / 1000).toFixed(1).replace('.', lang === 'fr' ? ',' : '.') + ' s';
  return '+' + fmtDuration(a);
}

/**
 * Convertit une heure saisie (`HH:MM[:SS]`, éventuellement précédée de `AAAA-MM-JJ`) en millisecondes,
 * dans le fuseau d'affichage. `baseMs` donne le jour quand seule l'heure est saisie.
 */
export function parseTimeInput(value: string, baseMs: number): number | null {
  const m = value.trim().match(/^(?:(\d{4})-(\d{2})-(\d{2})[T ])?(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const b = parts(baseMs);
  const [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : [b.y, b.mo, b.d];
  const args = [y, mo - 1, d, +m[4], +m[5], +(m[6] || 0)] as const;
  return utc ? Date.UTC(...args) : new Date(...args).getTime();
}

/** Heure au format de saisie (24 h), avec la date si le fichier couvre plusieurs jours. */
export function toTimeInput(ms: number, withDate: boolean): string {
  const p = parts(ms);
  const t = pad(p.h) + ':' + pad(p.mi) + ':' + pad(p.s);
  return withDate ? p.y + '-' + pad(p.mo) + '-' + pad(p.d) + ' ' + t : t;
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
