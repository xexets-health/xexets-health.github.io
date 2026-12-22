// ZIP files without compression: PDFs and photos are already compressed, and this keeps one file in memory at a time.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** Little-endian numbers: [bytes, value] pairs. */
function pack(...fields) {
  const v = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0))); let at = 0;
  for (const [size, x] of fields) { if (size === 2) v.setUint16(at, x, true); else v.setUint32(at, x, true); at += size; }
  return new Uint8Array(v.buffer);
}
const UTF8 = 0x800;
/** files: an async list of { name, bytes }. The bytes are wiped once they are packed. -> one Blob for each ZIP. */
export async function zipParts(files, { limit = 400e6, now = new Date() } = {}) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = []; let pieces = [], index = [], size = 0;
  const close = () => {
    const list = new Blob(index);
    parts.push(new Blob([...pieces, list, pack([4, 0x06054b50], [2, 0], [2, 0], [2, index.length], [2, index.length], [4, list.size], [4, size], [2, 0])], { type: "application/zip" }));
    pieces = []; index = []; size = 0;
  };
  for await (const { name, bytes } of files) {
    const n = new TextEncoder().encode(name), about = [[2, UTF8], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, n.length], [2, 0]];
    const whole = 30 + n.length + bytes.length;
    if (index.length && size + whole > limit) close();
    index.push(new Blob([pack([4, 0x02014b50], [2, 20], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, size]), n]));
    pieces.push(new Blob([pack([4, 0x04034b50], [2, 20], ...about), n, bytes])); size += whole; bytes.fill(0);
  }
  if (index.length) close();
  return parts;
}
