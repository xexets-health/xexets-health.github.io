// Attachments: PDFs and photos, encrypted before they leave the device. Their names are kept only inside the records.
import { seal, open, randomBytes, sealedWith, keyId } from "./crypto.js";

export const LIMIT = 100 * 1000 * 1000;
const FOLDER = "files", KEEP_DAYS = 90, ONE_GO = 4_000_000;
const path = (id) => `${FOLDER}/${id}.bin`;
export class FileError extends Error { constructor(text, code) { super(text); this.name = "FileError"; this.code = code; } }

/** What the contents say it is: "pdf", an image type, or null. The name isn't trusted. */
export function fileKind(b) {
  const starts = (...x) => x.every((v, i) => b[i] === v), word = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (word(0, 1024).includes("%PDF-")) return "pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (word(4, 8) === "ftyp" && ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "heim", "heis"].includes(word(8, 12))) return "image/heic";
  return null;
}

/** Encrypts and sends a file. The entry may mention it only once this has returned. */
export async function sendFile(drive, master, { name, bytes }, onProgress = () => {}, onSent = async () => {}) {
  if (!bytes.length) throw new FileError(`“${name}” is empty.`);
  if (bytes.length > LIMIT) throw new FileError(`“${name}” is larger than 100 MB.`);
  const kind = fileKind(bytes), size = bytes.length;
  if (!kind) throw new FileError(`“${name}” isn't a PDF, JPG, PNG or HEIC file.`);
  const id = [...randomBytes(16)].map((b) => b.toString(16).padStart(2, "0")).join(""), blob = await seal(master, FOLDER, id, bytes);
  if (blob.length <= ONE_GO) await drive.write(path(id), blob); else await drive.uploadLarge(path(id), blob, (sent) => onProgress(sent / blob.length));
  const f = { id, name: String(name).slice(0, 200), kind, size };
  await onSent(f, blob); onProgress(1);
  return f;
}

/** What was read in a document. Kept like an attachment, so tidying, resets and archives treat it the same. */
export async function sendReading(drive, master, reading) {
  const bytes = new TextEncoder().encode(JSON.stringify(reading)), id = [...randomBytes(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const blob = await seal(master, FOLDER, id, bytes);
  if (blob.length <= ONE_GO) await drive.write(path(id), blob); else await drive.uploadLarge(path(id), blob, () => {});
  return { id, size: bytes.length };
}

/** The encrypted file as it is in OneDrive, or null. */
export const blobOf = async (drive, id) => (await drive.read(path(id)))?.bytes || null;
/** -> the contents, or null when none of the keys opens it or it is damaged. */
export async function openBlob(keys, id, blob) { for (const k of keys) try { return await open(k, FOLDER, id, blob); } catch { /* the next one */ } return null; }

/** keys: the current one first. During a reset, a file may still use the one before. */
export async function fetchFile(drive, keys, { id, name }, onBlob = async () => {}) {
  const blob = await blobOf(drive, id);
  if (!blob) throw new FileError(`“${name}” is missing from OneDrive. Look in OneDrive's recycle bin for a file called ${id}.bin.`, "missing");
  const bytes = await openBlob(keys, id, blob);
  if (bytes) { await onBlob(blob); return bytes; }
  throw new FileError(`“${name}” can't be opened. The file in OneDrive is damaged or uses a different key.`, "damaged");
}

/** Files sent with an earlier key, by a device that didn't know about a reset yet. */
export async function relockFiles(drive, master, ids, keys) {
  const id = await keyId(master);
  for (const file of new Set(ids)) {
    const f = await drive.read(path(file));
    if (!f || sealedWith(f.bytes) === id) continue;
    for (const k of keys) {
      let bytes;
      try { bytes = await open(k, FOLDER, file, f.bytes); } catch { continue; }
      await drive.write(path(file), await seal(master, FOLDER, file, bytes), f.etag);
      break;
    }
  }
}

export const filesIn = (doc) => Object.values(doc?.items || {}).flatMap((i) => [...(i.files || []), ...(i.readings || [])].map((f) => f.id));
/**
 * Removes files nothing has mentioned for a long time. used: every ID that is still mentioned anywhere. since: when these records began.
 * Whatever is older belongs to records that were set aside or lost, and may be all that is left of them. This device's clock may be wrong,
 * so OneDrive's newest date also counts.
 */
export async function removeFiles(drive, used, now, since) {
  if ((await drive.list("aside")).length) return;
  const files = await drive.list(FOLDER), newest = Math.max(...[...files, ...await drive.list("backups")].map((f) => Date.parse(f.changed))), today = Math.min(now, newest);
  for (const f of files) { const id = f.name.replace(/\.bin$/, ""), at = Date.parse(f.changed); if (!used.has(id) && at >= since && today - at > KEEP_DAYS * 86400000) await drive.remove(path(id)); }
}
