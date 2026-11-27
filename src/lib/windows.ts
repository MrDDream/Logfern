// Journaux Windows : .evtx natif (décodeur BinXML), exports de l'Observateur d'événements
// (CSV, TXT tabulé, XML) et sorties PowerShell (Get-WinEvent | ConvertTo-Json).
//
// Le décodeur manipule des arbres XML hétérogènes (éléments, textes, substitutions, dates),
// d'où l'usage volontaire de `any` dans cette partie.
/* eslint-disable @typescript-eslint/no-explicit-any */

import type { Fields, Level, ParsedLine } from './types';
import { parseDate, parseJson } from './parse';

const WIN_LEVEL: Record<number, Level> = { 0: 'info', 1: 'fatal', 2: 'error', 3: 'warn', 4: 'info', 5: 'debug' };

const WIN_EVENTS: Record<string, string> = {
  '41': 'Redémarrage sans arrêt propre (Kernel-Power)', '1000': 'Plantage d’application', '1001': 'Rapport d’erreurs Windows',
  '1074': 'Arrêt ou redémarrage demandé', '1102': 'Journal d’audit effacé', '4104': 'Bloc de script PowerShell exécuté',
  '4624': 'Ouverture de session réussie', '4625': 'Échec d’ouverture de session', '4634': 'Fermeture de session',
  '4647': 'Déconnexion demandée par l’utilisateur', '4648': 'Ouverture de session avec identifiants explicites',
  '4672': 'Privilèges spéciaux attribués', '4688': 'Nouveau processus créé', '4697': 'Service installé',
  '4719': 'Stratégie d’audit modifiée', '4720': 'Compte utilisateur créé', '4722': 'Compte utilisateur activé',
  '4723': 'Changement de mot de passe tenté', '4724': 'Réinitialisation de mot de passe tentée', '4725': 'Compte utilisateur désactivé',
  '4726': 'Compte utilisateur supprimé', '4728': 'Membre ajouté à un groupe global', '4732': 'Membre ajouté à un groupe local',
  '4738': 'Compte utilisateur modifié', '4740': 'Compte utilisateur verrouillé', '4768': 'Ticket Kerberos (TGT) demandé',
  '4769': 'Ticket de service Kerberos demandé', '4771': 'Échec de pré-authentification Kerberos', '4776': 'Validation d’identifiants (NTLM)',
  '4798': 'Groupes locaux d’un utilisateur énumérés', '5140': 'Partage réseau consulté', '6005': 'Service du journal des événements démarré',
  '6006': 'Service du journal des événements arrêté', '6008': 'Arrêt précédent inattendu', '7031': 'Service arrêté de façon inattendue',
  '7034': 'Service planté', '7036': 'Changement d’état d’un service', '7040': 'Type de démarrage d’un service modifié', '7045': 'Nouveau service installé',
};

const DATA_HINTS = ['TargetUserName', 'SubjectUserName', 'IpAddress', 'WorkstationName', 'LogonType', 'Status', 'FailureReason', 'NewProcessName', 'CommandLine', 'ServiceName', 'ImagePath', 'param1', 'param2', 'AppName', 'Application', 'ProcessName', 'TargetDomainName'];

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function winLevel(lvl: unknown, keywords: unknown, text: unknown): Level | null {
  if (text) {
    const t = stripAccents(String(text)).toLowerCase();
    if (/echec de l.audit|audit failure/.test(t)) return 'warn';
    if (/succes de l.audit|audit success/.test(t)) return 'info';
    if (/critique|critical/.test(t)) return 'fatal';
    if (/erreur|error/.test(t)) return 'error';
    if (/avertissement|warning/.test(t)) return 'warn';
    if (/commentaires|verbose|detaille/.test(t)) return 'debug';
    if (/information/.test(t)) return 'info';
  }
  const k = keywords ? String(keywords).toLowerCase() : '';
  if (/^0x8010/.test(k)) return 'warn'; // mot-clé « Échec de l'audit »
  if (lvl !== undefined && lvl !== null && lvl !== '' && WIN_LEVEL[+(lvl as number)]) return WIN_LEVEL[+(lvl as number)];
  return null;
}

/** Libellé lisible d'un ID d'événement, seulement quand le fournisseur correspond. */
function winLabel(id: unknown, prov: unknown): string {
  const p = String(prov || '').toLowerCase();
  const k = String(id);
  let ok = false;
  if (/security-auditing/.test(p) && /^[45]\d{3}$/.test(k)) ok = true;
  else if (/eventlog/.test(p) && /^(1102|6005|6006|6008)$/.test(k)) ok = true;
  else if (/service control manager/.test(p) && /^70\d\d$/.test(k)) ok = true;
  else if (/kernel-power/.test(p) && k === '41') ok = true;
  else if (/user32/.test(p) && k === '1074') ok = true;
  else if (/application error/.test(p) && k === '1000') ok = true;
  else if (/windows error reporting/.test(p) && k === '1001') ok = true;
  else if (/powershell/.test(p) && k === '4104') ok = true;
  return ok ? WIN_EVENTS[k] || '' : '';
}

function winSummary(id: unknown, data: Fields | null, rendered: unknown, prov: unknown): string {
  const label = winLabel(id, prov);
  if (rendered) {
    const first = String(rendered).split(/\r?\n/)[0].trim();
    return (id !== undefined && id !== null && id !== '' ? 'ID ' + id + ' · ' : '') + first;
  }
  const parts: string[] = [];
  const keys = data ? Object.keys(data) : [];
  DATA_HINTS.forEach((k) => {
    if (data && data[k] !== undefined && data[k] !== '' && data[k] !== '-' && parts.length < 4) parts.push(k + '=' + data[k]);
  });
  for (let i = 0; i < keys.length && parts.length < 3; i++) {
    const v = data![keys[i]];
    if (DATA_HINTS.indexOf(keys[i]) < 0 && v !== '' && v !== null && v !== undefined && typeof v !== 'object' && String(v).length < 120) parts.push(keys[i] + '=' + v);
  }
  return 'ID ' + id + (label ? ' · ' + label : '') + (parts.length ? ' — ' + parts.join(' · ') : '');
}

// ---------- Décodeur binaire .evtx (BinXML) ----------

function utf16(dv: DataView, pos: number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const c = dv.getUint16(pos + i * 2, true);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

function hex(n: number, w: number): string {
  let s = n.toString(16).toUpperCase();
  while (s.length < w) s = '0' + s;
  return s;
}

function filetimeToMs(dv: DataView, pos: number): number | null {
  const lo = dv.getUint32(pos, true);
  const hi = dv.getUint32(pos + 4, true);
  if (!lo && !hi) return null;
  return Math.round((hi * 4294967296 + lo) / 10000 - 11644473600000);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

class EvtxChunk {
  tpl: Record<number, any[]> = {};
  noDepAll = false;
  constructor(private dv: DataView, private base: number) {}

  name(pos: number): { name: string; pos: number } {
    const dv = this.dv;
    const off = dv.getUint32(pos, true);
    pos += 4;
    const abs = this.base + off;
    const n = dv.getUint16(abs + 6, true);
    const nm = utf16(dv, abs + 8, n);
    if (off === pos - this.base) pos += 8 + n * 2 + 2; // nom défini en ligne
    return { name: nm, pos };
  }

  parse(pos: number, end: number, stopOnEnd: boolean, noDep?: boolean): { nodes: any[]; pos: number } {
    const dv = this.dv;
    const out: any[] = [];
    while (pos < end) {
      const tok = dv.getUint8(pos);
      const base = tok & 0xbf;
      if (base === 0x00) { pos++; break; }
      if (base === 0x0f) { pos += 4; continue; }
      if (base === 0x04) { pos++; if (stopOnEnd) break; continue; }
      if (base === 0x01) {
        pos += noDep || this.noDepAll ? 1 + 4 : 1 + 2 + 4;
        const nm = this.name(pos);
        pos = nm.pos;
        const el: any = { t: 'el', name: nm.name, attrs: [], kids: [] };
        if (tok & 0x40) {
          const asz = dv.getUint32(pos, true);
          pos += 4;
          const aend = pos + asz;
          while (pos < aend && (dv.getUint8(pos) & 0xbf) === 0x06) {
            pos++;
            const an = this.name(pos);
            pos = an.pos;
            const vr = this.parseValues(pos, aend);
            pos = vr.pos;
            el.attrs.push({ name: an.name, val: vr.nodes });
          }
          pos = Math.max(pos, aend);
        }
        const close = dv.getUint8(pos);
        pos++;
        if (close === 0x02) {
          const r = this.parse(pos, end, true, noDep);
          el.kids = r.nodes;
          pos = r.pos;
        }
        out.push(el);
        continue;
      }
      if (base === 0x05 || base === 0x07) {
        if (base === 0x05) pos++;
        pos++;
        const len = dv.getUint16(pos, true);
        pos += 2;
        out.push({ t: 'text', v: utf16(dv, pos, len) });
        pos += len * 2;
        continue;
      }
      if (base === 0x08) { out.push({ t: 'text', v: String.fromCharCode(dv.getUint16(pos + 1, true)) }); pos += 3; continue; }
      if (base === 0x09) { const en = this.name(pos + 1); pos = en.pos; out.push({ t: 'text', v: ENTITIES[en.name] || '' }); continue; }
      if (base === 0x0a) { pos = this.name(pos + 1).pos; continue; }
      if (base === 0x0b) { const pl = dv.getUint16(pos + 1, true); pos += 3 + pl * 2; continue; }
      if (base === 0x0d || base === 0x0e) { out.push({ t: 'sub', i: dv.getUint16(pos + 1, true), opt: base === 0x0e }); pos += 4; continue; }
      if (base === 0x0c) { const ti = this.template(pos); out.push(...ti.nodes); pos = ti.pos; continue; }
      throw new Error('Jeton BinXML inconnu 0x' + hex(tok, 2) + ' à ' + pos);
    }
    return { nodes: out, pos };
  }

  parseValues(pos: number, end: number): { nodes: any[]; pos: number } {
    const dv = this.dv;
    const out: any[] = [];
    while (pos < end) {
      const b = dv.getUint8(pos) & 0xbf;
      if (b === 0x05) { const len = dv.getUint16(pos + 2, true); out.push({ t: 'text', v: utf16(dv, pos + 4, len) }); pos += 4 + len * 2; }
      else if (b === 0x07) { const cl = dv.getUint16(pos + 1, true); out.push({ t: 'text', v: utf16(dv, pos + 3, cl) }); pos += 3 + cl * 2; }
      else if (b === 0x0d || b === 0x0e) { out.push({ t: 'sub', i: dv.getUint16(pos + 1, true), opt: b === 0x0e }); pos += 4; }
      else if (b === 0x08) { out.push({ t: 'text', v: String.fromCharCode(dv.getUint16(pos + 1, true)) }); pos += 3; }
      else if (b === 0x09) { const en = this.name(pos + 1); pos = en.pos; out.push({ t: 'text', v: ENTITIES[en.name] || '' }); }
      else break;
    }
    return { nodes: out, pos };
  }

  template(pos: number): { nodes: any[]; pos: number } {
    const dv = this.dv;
    pos += 2 + 4;
    const defOff = dv.getUint32(pos, true);
    pos += 4;
    const abs = this.base + defOff;
    const size = dv.getUint32(abs + 20, true);
    if (defOff === pos - this.base) pos = abs + 24 + size; // définition en ligne
    let ast = this.tpl[defOff];
    if (!ast) {
      ast = this.parse(abs + 24, abs + 24 + size, false).nodes;
      this.tpl[defOff] = ast;
    }
    const cnt = dv.getUint32(pos, true);
    pos += 4;
    if (cnt > 4096) throw new Error('Substitutions invalides');
    const decl: { size: number; type: number }[] = [];
    for (let i = 0; i < cnt; i++) { decl.push({ size: dv.getUint16(pos, true), type: dv.getUint8(pos + 2) }); pos += 4; }
    const vals: any[] = [];
    for (let j = 0; j < cnt; j++) { vals.push(this.value(pos, decl[j].size, decl[j].type)); pos += decl[j].size; }
    return { nodes: instantiate(ast, vals), pos };
  }

  value(pos: number, size: number, type: number): any {
    const dv = this.dv;
    let i: number;
    if (size === 0 && type !== 0x21) return null;
    switch (type) {
      case 0x00: return null;
      case 0x01: return utf16(dv, pos, size / 2);
      case 0x02: {
        let s = '';
        for (i = 0; i < size; i++) { const c = dv.getUint8(pos + i); if (!c) break; s += String.fromCharCode(c); }
        return s;
      }
      case 0x03: return dv.getInt8(pos);
      case 0x04: return dv.getUint8(pos);
      case 0x05: return dv.getInt16(pos, true);
      case 0x06: return dv.getUint16(pos, true);
      case 0x07: return dv.getInt32(pos, true);
      case 0x08: return dv.getUint32(pos, true);
      case 0x09: return Number(dv.getBigInt64(pos, true));
      case 0x0a: return Number(dv.getBigUint64(pos, true));
      case 0x0b: return dv.getFloat32(pos, true);
      case 0x0c: return dv.getFloat64(pos, true);
      case 0x0d: return size >= 4 ? dv.getUint32(pos, true) !== 0 : dv.getUint8(pos) !== 0;
      case 0x0e: {
        let hb = '';
        for (i = 0; i < Math.min(size, 256); i++) hb += hex(dv.getUint8(pos + i), 2);
        return hb + (size > 256 ? '…' : '');
      }
      case 0x0f: { // GUID
        const g = (o: number, n: number) => { let r = ''; for (let k = n - 1; k >= 0; k--) r += hex(dv.getUint8(pos + o + k), 2); return r; };
        let tail = '';
        for (i = 8; i < 16; i++) tail += hex(dv.getUint8(pos + i), 2);
        return '{' + g(0, 4) + '-' + g(4, 2) + '-' + g(6, 2) + '-' + tail.slice(0, 4) + '-' + tail.slice(4) + '}';
      }
      case 0x10: return '0x' + (size === 8 ? hex(dv.getUint32(pos + 4, true), 8) + hex(dv.getUint32(pos, true), 8) : hex(dv.getUint32(pos, true), 8));
      case 0x11: { const ms = filetimeToMs(dv, pos); return ms === null ? null : { ms }; }
      case 0x12: { // SYSTEMTIME
        const d = Date.UTC(dv.getUint16(pos, true), dv.getUint16(pos + 2, true) - 1, dv.getUint16(pos + 6, true), dv.getUint16(pos + 8, true), dv.getUint16(pos + 10, true), dv.getUint16(pos + 12, true), dv.getUint16(pos + 14, true));
        return { ms: d };
      }
      case 0x13: { // SID
        const rev = dv.getUint8(pos);
        const sub = dv.getUint8(pos + 1);
        let auth = 0;
        for (i = 2; i < 8; i++) auth = auth * 256 + dv.getUint8(pos + i);
        let sid = 'S-' + rev + '-' + auth;
        for (i = 0; i < sub; i++) sid += '-' + dv.getUint32(pos + 8 + i * 4, true);
        return sid;
      }
      case 0x14: return '0x' + hex(dv.getUint32(pos, true), 8);
      case 0x15: return '0x' + hex(dv.getUint32(pos + 4, true), 8) + hex(dv.getUint32(pos, true), 8);
      case 0x21: return { xml: this.parse(pos, pos + size, false, true).nodes };
      case 0x81: {
        const s = utf16(dv, pos, size / 2);
        return s.split('\u0000').filter((x) => x !== '').join(', ') || s;
      }
      default:
        if (type & 0x80) { // tableau de valeurs de taille fixe
          const bt = type & 0x7f;
          const w = ({ 3: 1, 4: 1, 5: 2, 6: 2, 7: 4, 8: 4, 9: 8, 10: 8, 11: 4, 12: 8, 13: 4, 15: 16, 17: 8, 18: 16, 20: 4, 21: 8 } as Record<number, number>)[bt];
          if (!w) return null;
          const arr: any[] = [];
          for (i = 0; i + w <= size && arr.length < 64; i += w) {
            const v = this.value(pos + i, w, bt);
            arr.push(v && v.ms !== undefined ? new Date(v.ms).toISOString() : v);
          }
          return arr.join(', ');
        }
        return null;
    }
  }
}

function valText(v: any): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && v.ms !== undefined) return new Date(v.ms).toISOString();
  return String(v);
}

/** Remplace les substitutions d'un modèle BinXML par leurs valeurs. */
function instantiate(ast: any[], vals: any[]): any[] {
  const out: any[] = [];
  for (const n of ast) {
    if (!n.t) out.push(n);
    else if (n.t === 'text') out.push(n.v);
    else if (n.t === 'sub') {
      const v = vals[n.i];
      if (v && v.xml) out.push(...instantiate(v.xml, []));
      else if (v !== null && v !== undefined && v !== '') out.push(v && v.ms !== undefined ? v : String(v));
    } else {
      const el: any = { name: n.name, attrs: {}, kids: instantiate(n.kids, vals) };
      for (const attr of n.attrs) {
        const parts = attr.val;
        let s = '';
        let raw: any = null;
        let empty = true;
        for (const part of parts) {
          if (part.t === 'text') { s += part.v; empty = false; }
          else {
            const av = vals[part.i];
            if (av !== null && av !== undefined && av !== '') {
              empty = false;
              if (parts.length === 1 && av.ms !== undefined) raw = av;
              s += valText(av);
            }
          }
        }
        if (!empty) el.attrs[attr.name] = raw || s;
      }
      out.push(el);
    }
  }
  return out;
}

function elText(el: any): string {
  let s = '';
  (el.kids || []).forEach((k: any) => {
    if (typeof k === 'string') s += k;
    else if (k && k.ms !== undefined) s += new Date(k.ms).toISOString();
  });
  return s;
}

function child(el: any, name: string): any {
  if (!el) return null;
  for (const k of el.kids) if (k && k.name === name) return k;
  return null;
}

function elToObj(el: any): any {
  const kids = el.kids.filter((k: any) => k && typeof k === 'object' && k.name);
  const attrs = Object.keys(el.attrs);
  if (!kids.length && !attrs.length) return elText(el);
  const o: any = {};
  attrs.forEach((a) => { o['@' + a] = valText(el.attrs[a]); });
  kids.forEach((k: any) => {
    const v = elToObj(k);
    if (o[k.name] === undefined) o[k.name] = v;
    else {
      if (!Array.isArray(o[k.name])) o[k.name] = [o[k.name]];
      o[k.name].push(v);
    }
  });
  const t = elText(el).trim();
  if (t) o['#texte'] = t;
  return o;
}

function xmlEsc(s: string): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function elToXml(el: any): string {
  if (typeof el === 'string') return xmlEsc(el);
  if (el && el.ms !== undefined) return new Date(el.ms).toISOString();
  const a = Object.keys(el.attrs).map((k) => ' ' + k + '="' + xmlEsc(valText(el.attrs[k])) + '"').join('');
  const inner = el.kids.map(elToXml).join('');
  return '<' + el.name + a + (inner ? '>' + inner + '</' + el.name + '>' : '/>');
}

interface WinSystem {
  Provider?: string; EventID?: unknown; Level?: unknown; LevelText?: unknown; Keywords?: unknown;
  Channel?: string; Computer?: string; EventRecordID?: unknown; TimeCreated?: unknown; [k: string]: unknown;
}

/** Un événement Windows (quelle que soit sa source) → entrée logfern. */
function winEntry(sys: WinSystem, data: Fields | null, rendered: unknown, raw: string, recId: number | undefined): ParsedLine {
  const fields: Fields = { 'Système': sys };
  if (data && Object.keys(data).length) fields['Données'] = data;
  if (rendered) fields['Message'] = rendered;
  return {
    format: 'windows', time: sys.TimeCreated !== undefined ? parseDate(sys.TimeCreated) : null, timeOnly: false,
    level: winLevel(sys.Level, sys.Keywords, sys.LevelText), levelGuess: false, source: sys.Provider || sys.Channel || null,
    msg: winSummary(sys.EventID, data, rendered, sys.Provider), full: rendered ? String(rendered) : null, fields, raw, n: recId,
  };
}

function evtxEvent(ev: any, recId: number, fallbackMs: number | null): ParsedLine {
  const sysEl = child(ev, 'System');
  const sys: WinSystem = {};
  if (sysEl) {
    sysEl.kids.forEach((k: any) => {
      if (!k || !k.name) return;
      if (k.name === 'Provider') sys.Provider = valText(k.attrs.Name || k.attrs.EventSourceName || '');
      else if (k.name === 'TimeCreated') { const st = k.attrs.SystemTime; sys.TimeCreated = st && st.ms !== undefined ? st.ms : valText(st); }
      else if (k.name === 'Execution') {
        if (k.attrs.ProcessID !== undefined) sys.ProcessID = valText(k.attrs.ProcessID);
        if (k.attrs.ThreadID !== undefined) sys.ThreadID = valText(k.attrs.ThreadID);
      } else if (k.name === 'Security') { if (k.attrs.UserID !== undefined) sys.UserID = valText(k.attrs.UserID); }
      else if (k.name === 'Correlation') { if (k.attrs.ActivityID !== undefined) sys.ActivityID = valText(k.attrs.ActivityID); }
      else { const t = elText(k); if (t !== '') sys[k.name] = t; }
    });
  }
  if (sys.TimeCreated === undefined && fallbackMs) sys.TimeCreated = fallbackMs;
  const data: Fields = {};
  const ed = child(ev, 'EventData') || child(ev, 'UserData');
  let idx = 0;
  if (ed) {
    ed.kids.forEach((k: any) => {
      if (!k || !k.name) return;
      if (k.name === 'Data') { const nm = k.attrs.Name ? valText(k.attrs.Name) : 'Data' + idx++; data[nm] = elText(k); }
      else if (ed.name === 'UserData') { const o = elToObj(k); if (typeof o === 'object') Object.assign(data, o); else data[k.name] = o; }
      else { const o = elToObj(k); data[k.name] = typeof o === 'object' ? o : elText(k); }
    });
  }
  let rendered: string | null = null;
  const ri = child(ev, 'RenderingInfo');
  if (ri) {
    const rm = child(ri, 'Message');
    if (rm) rendered = elText(rm) || null;
    const rl = child(ri, 'Level');
    if (rl) sys.LevelText = elText(rl);
  }
  const rec = recId !== undefined ? recId : sys.EventRecordID;
  return winEntry(sys, data, rendered, elToXml(ev), rec ? +(rec as number) : undefined);
}

function firstEl(nodes: any[]): any {
  for (const n of nodes) if (n && n.name) return n;
  return null;
}

export interface WinParse { records: ParsedLine[]; truncated: boolean; errors?: number; kind?: string }

/** Décode un fichier .evtx binaire (blocs de 64 Kio « ElfChnk »). */
export function parseEvtx(buf: ArrayBuffer, max: number): WinParse & { errors: number } {
  const dv = new DataView(buf);
  const out: ParsedLine[] = [];
  const len = buf.byteLength;
  let errors = 0;
  const sig = String.fromCharCode(...new Uint8Array(buf, 0, 7));
  if (sig !== 'ElfFile') throw new Error('Ce fichier n’a pas l’en-tête .evtx attendu.');
  const hdrSize = dv.getUint16(40, true) || 4096;
  for (let cb = hdrSize; cb + 512 <= len; cb += 65536) {
    const magic = String.fromCharCode(...new Uint8Array(buf, cb, 7));
    if (magic !== 'ElfChnk') continue;
    let chunk = new EvtxChunk(dv, cb);
    const free = Math.min(dv.getUint32(cb + 48, true), 65536);
    let pos = cb + 512;
    while (pos + 24 <= cb + free && pos + 24 <= len) {
      if (dv.getUint32(pos, true) !== 0x00002a2a) break;
      const size = dv.getUint32(pos + 4, true);
      if (size < 28 || pos + size > cb + 65536) break;
      const recId = Number(dv.getBigUint64(pos + 8, true));
      const ft = filetimeToMs(dv, pos + 16);
      try {
        let ev: any = null;
        try {
          ev = firstEl(instantiate(chunk.parse(pos + 24, pos + size - 4, false).nodes, []));
        } catch {
          // Certaines versions omettent l'identifiant de dépendance : on retente dans l'autre mode.
          const alt = new EvtxChunk(dv, cb);
          alt.noDepAll = !chunk.noDepAll;
          ev = firstEl(instantiate(alt.parse(pos + 24, pos + size - 4, false).nodes, []));
          chunk = alt;
        }
        if (ev) out.push(evtxEvent(ev, recId, ft));
      } catch (e) {
        errors++;
        out.push({ format: 'windows', time: ft, level: null, levelGuess: false, source: null, msg: 'Enregistrement ' + recId + ' illisible (' + (e as Error).message + ')', fields: null, raw: 'Enregistrement ' + recId + ' illisible', n: recId });
      }
      pos += size;
      if (out.length >= max) return { records: out, errors, truncated: true };
    }
  }
  out.sort((a, b) => (a.n || 0) - (b.n || 0));
  return { records: out, errors, truncated: false };
}

// ---------- Exports texte de l'Observateur d'événements / PowerShell ----------

function parseCsv(text: string, delim: string, maxRows: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text.charAt(i);
    if (q) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') { f += '"'; i += 2; continue; }
        q = false; i++; continue;
      }
      f += c; i++; continue;
    }
    if (c === '"' && f === '') { q = true; i++; continue; }
    if (c === delim) { row.push(f); f = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') {
      row.push(f); rows.push(row); row = []; f = ''; i++;
      if (rows.length >= maxRows) break;
      continue;
    }
    f += c; i++;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

function fold(s: string): string {
  return stripAccents(String(s)).replace(/[’']/g, '').toLowerCase().trim();
}

function colIndex(head: string[], names: string[]): number {
  for (let i = 0; i < head.length; i++) if (names.indexOf(fold(head[i])) >= 0) return i;
  return -1;
}

/** Dates localisées des exports (jj/mm/aaaa ou mm/jj/aaaa avec AM/PM). */
function parseLocalDate(s: string, dmy: boolean): number | null {
  const m = String(s).trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!m) return parseDate(s);
  const a = +m[1];
  const b = +m[2];
  let h = +m[4];
  if (m[7]) {
    if (/pm/i.test(m[7]) && h < 12) h += 12;
    if (/am/i.test(m[7]) && h === 12) h = 0;
  }
  const useDmy = m[7] ? false : a > 12 ? true : b > 12 ? false : dmy;
  const day = useDmy ? a : b;
  const mon = useDmy ? b : a;
  return new Date(+m[3], mon - 1, day, h, +m[5], +(m[6] || 0)).getTime();
}

/** Reconnaît un export Windows en texte (XML, JSON PowerShell, CSV/TXT). Renvoie null sinon. */
export function tryWindowsText(text: string, max: number): WinParse | null {
  const t = text.replace(/^﻿/, '');
  const head = t.slice(0, 4000);

  // XML exporté par l'Observateur d'événements
  if (/<Event[\s>]/.test(head) && /schemas\.microsoft\.com\/win\/2004\/08\/events\/event|<System>/.test(head) && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(/^\s*<Events/.test(t) ? t : '<Events>' + t.replace(/<\?xml[^>]*\?>/, '') + '</Events>', 'text/xml');
    const evs = doc.getElementsByTagName('Event');
    const out: ParsedLine[] = [];
    for (let i = 0; i < evs.length && out.length < max; i++) {
      const e = evs[i];
      const sys: WinSystem = {};
      const data: Fields = {};
      let rendered: string | null = null;
      const se = e.getElementsByTagName('System')[0];
      if (se) {
        Array.from(se.children).forEach((k) => {
          if (k.localName === 'Provider') sys.Provider = k.getAttribute('Name') || k.getAttribute('EventSourceName') || '';
          else if (k.localName === 'TimeCreated') sys.TimeCreated = k.getAttribute('SystemTime');
          else if (k.localName === 'Execution') { sys.ProcessID = k.getAttribute('ProcessID'); sys.ThreadID = k.getAttribute('ThreadID'); }
          else if (k.localName === 'Security') { if (k.getAttribute('UserID')) sys.UserID = k.getAttribute('UserID'); }
          else if (k.textContent) sys[k.localName] = k.textContent;
        });
      }
      const ed = e.getElementsByTagName('EventData')[0] || e.getElementsByTagName('UserData')[0];
      let di = 0;
      if (ed) {
        Array.from(ed.getElementsByTagName('*')).forEach((d) => {
          if (d.children.length) return;
          data[d.getAttribute('Name') || (d.localName === 'Data' ? 'Data' + di++ : d.localName)] = d.textContent;
        });
      }
      const ri = e.getElementsByTagName('RenderingInfo')[0];
      if (ri) {
        const mm = ri.getElementsByTagName('Message')[0];
        if (mm) rendered = mm.textContent;
        const ll = ri.getElementsByTagName('Level')[0];
        if (ll) sys.LevelText = ll.textContent;
      }
      const raw = new XMLSerializer().serializeToString(e).replace(/\s+xmlns="[^"]*"/, '');
      out.push(winEntry(sys, data, rendered, raw, sys.EventRecordID ? +(sys.EventRecordID as string) : i + 1));
    }
    if (out.length) return { records: out, kind: 'XML Windows', truncated: evs.length > max };
  }

  // JSON (PowerShell : Get-WinEvent | ConvertTo-Json)
  if (/^\s*\[/.test(t)) {
    let arr: unknown = null;
    try { arr = JSON.parse(t); } catch { arr = null; }
    if (Array.isArray(arr) && arr.length && typeof arr[0] === 'object') {
      const wout: ParsedLine[] = [];
      const first = arr[0] as Fields;
      const isWin = !!first && (first.ProviderName !== undefined || first.LogName !== undefined || first.EventID !== undefined);
      for (let j = 0; j < arr.length && wout.length < max; j++) {
        const o = arr[j] as any;
        if (!o || typeof o !== 'object') continue;
        const line = JSON.stringify(o);
        if (isWin) {
          let tc = o.TimeCreated || o.TimeGenerated;
          if (typeof tc === 'string') { const dm = tc.match(/\/Date\((-?\d+)/); if (dm) tc = +dm[1]; }
          else if (tc && typeof tc === 'object' && tc.value) { const dm2 = String(tc.value).match(/\/Date\((-?\d+)/); tc = dm2 ? +dm2[1] : tc.DateTime; }
          const sysj: WinSystem = {
            Provider: o.ProviderName || o.Source, EventID: o.Id !== undefined ? o.Id : o.EventID, Level: o.Level,
            LevelText: o.LevelDisplayName || o.EntryType, Channel: o.LogName, Computer: o.MachineName,
            EventRecordID: o.RecordId || o.Index, TimeCreated: tc,
          };
          const ent = winEntry(sysj, null, o.Message, line, (sysj.EventRecordID as number) || j + 1);
          ent.fields = o;
          wout.push(ent);
        } else {
          const pj = parseJson(line);
          if (pj) { pj.raw = line; pj.n = j + 1; wout.push(pj); }
        }
      }
      if (wout.length) return { records: wout, kind: isWin ? 'PowerShell (JSON)' : 'JSON', truncated: arr.length > max };
    }
  }

  // CSV / TXT exportés (Observateur d'événements, Export-Csv)
  const lines = t.split(/\r?\n/, 3);
  let first = lines[0] || '';
  let hl = 0;
  if (/^#TYPE /.test(first)) { first = lines[1] || ''; hl = 1; }
  const delim = first.split('\t').length > 3 ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const fhead = parseCsv(first, delim, 1)[0] || [];
  const iTime = colIndex(fhead, ['date et heure', 'date and time', 'timecreated', 'timegenerated', 'date', 'datetime', 'time', 'timestamp', 'heure']);
  const iLvl = colIndex(fhead, ['niveau', 'level', 'leveldisplayname', 'entrytype', 'severity', 'type']);
  const iId = colIndex(fhead, ['id de levenement', 'id de l evenement', 'event id', 'eventid', 'id', 'instanceid']);
  const iSrc = colIndex(fhead, ['source', 'providername', 'provider']);
  if (fhead.length >= 4 && iTime >= 0 && (iId >= 0 || iLvl >= 0) && (iSrc >= 0 || iId >= 0)) {
    const iMsg = colIndex(fhead, ['message', 'description']);
    const iTask = colIndex(fhead, ['categorie de la tache', 'task category', 'taskdisplayname']);
    const iComp = colIndex(fhead, ['machinename', 'computer', 'ordinateur']);
    const iLog = colIndex(fhead, ['logname', 'journal']);
    const dmy = true; // en cas d'ambiguïté, on privilégie jj/mm (exports francophones)
    const rows = parseCsv(t.split(/\r?\n/).slice(hl).join('\n'), delim, max + 1);
    const cout: ParsedLine[] = [];
    for (let r = 1; r < rows.length; r++) {
      const rw = rows[r];
      if (rw.length < 3) continue;
      const msg = iMsg >= 0 ? rw[iMsg] : rw.length > fhead.length ? rw.slice(fhead.length).join(delim) : '';
      const tm = rw[iTime] || '';
      const tms = /^\/Date\(/.test(tm) ? +tm.match(/-?\d+/)![0] : parseLocalDate(tm, dmy);
      const sysc: WinSystem = { Provider: iSrc >= 0 ? rw[iSrc] : undefined, EventID: iId >= 0 ? rw[iId] : '', LevelText: iLvl >= 0 ? rw[iLvl] : '', TimeCreated: tms };
      if (iTask >= 0 && rw[iTask]) sysc.Task = rw[iTask];
      if (iComp >= 0) sysc.Computer = rw[iComp];
      if (iLog >= 0) sysc.Channel = rw[iLog];
      if (/^\d+$/.test(String(sysc.LevelText))) { sysc.Level = sysc.LevelText; sysc.LevelText = ''; }
      const ce = winEntry(sysc, null, msg, rw.join(delim === '\t' ? '\t' : ' | ').replace(/\r?\n/g, ' ↵ '), r);
      const cf: Fields = {};
      fhead.forEach((h, k) => { if (rw[k] !== undefined && rw[k] !== '') cf[h || 'colonne ' + (k + 1)] = rw[k]; });
      if (iMsg < 0 && msg) cf['Message'] = msg;
      ce.fields = cf;
      cout.push(ce);
    }
    if (cout.length) return { records: cout, kind: delim === '\t' ? 'Export TXT Windows' : 'Export CSV Windows', truncated: rows.length > max + 1 };
  }
  return null;
}
