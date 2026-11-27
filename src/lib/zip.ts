// Lecture d'archives .zip dans le navigateur, sans dépendance : répertoire central lu à la main,
// décompression par `DecompressionStream('deflate-raw')`.

export interface ZipFile { name: string; data: ArrayBuffer }

const SIG_END = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

/** Vrai si le tampon commence par la signature d'une archive zip. */
export function isZip(buf: ArrayBuffer): boolean {
  return buf.byteLength >= 4 && new DataView(buf).getUint32(0, true) === SIG_LOCAL;
}

/**
 * Extrait les fichiers d'une archive (dossiers et métadonnées macOS ignorés).
 * @param max nombre maximal de fichiers extraits
 */
export async function unzip(buf: ArrayBuffer, max = 20): Promise<ZipFile[]> {
  const dv = new DataView(buf);
  // La fin du répertoire central est dans les 64 derniers Kio (commentaire éventuel)
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (dv.getUint32(i, true) === SIG_END) { end = i; break; }
  }
  if (end < 0) throw new Error('not a zip archive');
  const count = dv.getUint16(end + 10, true);
  let pos = dv.getUint32(end + 16, true);
  if (count === 0xffff || pos === 0xffffffff) throw new Error('zip64 archives are not supported');

  const out: ZipFile[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count && out.length < max; i++) {
    if (pos + 46 > buf.byteLength || dv.getUint32(pos, true) !== SIG_CENTRAL) throw new Error('corrupt zip archive');
    const method = dv.getUint16(pos + 10, true);
    const size = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const local = dv.getUint32(pos + 42, true);
    const name = dec.decode(new Uint8Array(buf, pos + 46, nameLen));
    pos += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || name.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(name)) continue;
    if (dv.getUint32(local, true) !== SIG_LOCAL) throw new Error('corrupt zip archive');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const bytes = new Uint8Array(buf, start, size);
    if (method === 0) out.push({ name, data: bytes.slice().buffer });
    else if (method === 8) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>);
      out.push({ name, data: await new Response(stream).arrayBuffer() });
    } else throw new Error('unsupported zip compression method ' + method);
  }
  return out;
}
