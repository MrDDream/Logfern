// Mise en forme pour la lecture : JSON et XML indentés, requêtes SQL sur plusieurs lignes,
// traces de pile avec les lignes de bibliothèques repliées.

/** Indente un JSON ou un XML tenant sur une ligne ; renvoie le texte tel quel sinon. */
export function prettyRaw(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith('{') || t.startsWith('[')) && !t.includes('\n')) {
    try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return raw; }
  }
  if (!t.startsWith('<') || t.includes('\n')) return raw;
  let depth = 0;
  return t.replace(/>\s*</g, '>\n<').split('\n').map((line) => {
    if (line.startsWith('</')) depth = Math.max(0, depth - 1);
    const out = '  '.repeat(depth) + line;
    if (/^<[^!?/][^>]*(?<!\/)>$/.test(line) && !/<\/[^>]+>$/.test(line)) depth++;
    return out;
  }).join('\n');
}

const SQL_START = /\b(SELECT\s[\s\S]+?\sFROM\s|INSERT\s+INTO\s|UPDATE\s+\S+\s+SET\s|DELETE\s+FROM\s|WITH\s+\w+\s+AS\s*\()/i;
const SQL_BREAK = /\s+\b(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|VALUES|SET|UNION(?: ALL)?|RETURNING|ON CONFLICT|(?:LEFT |RIGHT |INNER |FULL |CROSS )?(?:OUTER )?JOIN)\b/gi;

/** Extrait une requête SQL d'un message et la met sur plusieurs lignes ; null s'il n'y en a pas. */
export function formatSql(text: string): string | null {
  const m = text.match(SQL_START);
  if (!m || m.index === undefined) return null;
  // La requête va du mot-clé à la fin du message (ou au point-virgule)
  let sql = text.slice(m.index).replace(/\s+/g, ' ');
  const end = sql.indexOf(';');
  if (end > 0) sql = sql.slice(0, end + 1);
  if (sql.length < 24) return null;
  return sql
    .replace(SQL_BREAK, (_, kw: string) => '\n' + kw.toUpperCase())
    .replace(/\s+\b(AND|OR)\b\s+/gi, (_, kw: string) => '\n  ' + kw.toUpperCase() + ' ')
    .trim();
}

/** Lignes de trace appartenant à une bibliothèque ou au moteur d'exécution, pas au code de l'application. */
const FRAMEWORK = new RegExp([
  String.raw`^\s*at (java|javax|jakarta|jdk|sun|com\.sun|kotlin|kotlinx|scala|akka|reactor|io\.netty|io\.undertow|org\.springframework|org\.apache|org\.hibernate|org\.eclipse\.jetty|org\.jboss|com\.fasterxml|com\.zaxxer)\.`,
  String.raw`^\s*at (System|Microsoft)\.`,
  String.raw`^\s*at .*\((node:|internal/)`,
  String.raw`node_modules[/\\]`,
  String.raw`^\s*File ".*(site-packages|dist-packages|[/\\]lib[/\\]python[\d.]*[/\\])`,
  String.raw`^\s*\.\.\. \d+ (more|common frames omitted)`,
].join('|'));

export type StackPart = { kind: 'line'; text: string } | { kind: 'fold'; lines: string[] };

/** Regroupe les suites d'au moins 3 lignes de bibliothèques pour pouvoir les replier. */
export function foldStack(lines: string[]): StackPart[] {
  const out: StackPart[] = [];
  let run: string[] = [];
  const flush = () => {
    if (run.length >= 3) out.push({ kind: 'fold', lines: run });
    else for (const text of run) out.push({ kind: 'line', text });
    run = [];
  };
  for (const text of lines) {
    if (FRAMEWORK.test(text)) run.push(text);
    else { flush(); out.push({ kind: 'line', text }); }
  }
  flush();
  return out;
}
