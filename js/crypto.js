// Encryption for the records. Same format as mac/Sources/VaultCore/Vault.swift; tests/vectors.json keeps them in step.
//   file        = "HRV1" | key ID (4) | nonce (12) | ciphertext | tag (16), AES-256-GCM
//   wrapped key = "HRW1" | nonce (12) | ciphertext | tag (16)
// The key ID says which master key sealed a file, so re-encrypting everything can stop and resume.
const NONCE = 12, TAG = 16, KEY = 32;
const MIN_ROUNDS = 600000, MAX_ROUNDS = 10000000;
const utf8 = (s) => new TextEncoder().encode(s);
const FILE = utf8("HRV1"), WRAP = utf8("HRW1"), NONE = new Uint8Array(0);
const subtle = globalThis.crypto.subtle;

export class VaultError extends Error {
  constructor(code) {
    super({ auth: "Couldn't unlock: wrong key, or the file has changed.",
      key: "This file was locked with a different key." }[code] || "This isn't a valid encrypted file.");
    this.name = "VaultError"; this.code = code;
  }
}

export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/** An all-zero key is one that was wiped on locking. Never encrypt with it. */
function checkKey(k) { if (!(k instanceof Uint8Array) || k.length !== KEY || k.every((b) => b === 0)) throw new VaultError("format"); }
function checkName(...names) { for (const n of names) if (typeof n !== "string" || !/^[a-z0-9-]+$/.test(n)) throw new VaultError("format"); }

export async function passwordKey(password, salt, iterations = MIN_ROUNDS) {
  // The count is stored in OneDrive, so never trust it to be sensible.
  if (!Number.isInteger(iterations) || iterations < MIN_ROUNDS || iterations > MAX_ROUNDS) throw new VaultError("format");
  const k = await subtle.importKey("raw", utf8(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, k, KEY * 8));
}

export async function secretKey(secret, salt, info) {
  const k = await subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: utf8(info) }, k, KEY * 8));
}

function checkSecret(secret, min) { if (!(secret instanceof Uint8Array) || secret.length < min) throw new VaultError("format"); }
export async function passkeyKey(prf) { checkSecret(prf, 32); return secretKey(prf, NONE, "hr/v1/passkey"); }
export async function recoveryKey(code) { checkSecret(code, 16); return secretKey(code, NONE, "hr/v1/recovery"); }
/** Wraps an older master key with a newer one while a reset is finishing. */
export async function previousKey(master) { checkKey(master); return secretKey(master, NONE, "hr/v1/previous"); }

const keyTag = async (master) => (await secretKey(master, NONE, "hr/v1/key-id")).slice(0, 4);
/** Says which master key locked a file, without revealing it. 8 hex characters. */
export async function keyId(master) { checkKey(master); return [...await keyTag(master)].map((b) => b.toString(16).padStart(2, "0")).join(""); }

/** The ID of the key a file was sealed with. */
export const sealedWith = (blob) => [...blob.slice(4, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");

const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

async function encrypt(key, header, name, bytes) {
  const k = await subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const nonce = randomBytes(NONCE), additionalData = join(header, utf8(name));
  return join(header, nonce, new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData }, k, bytes)));
}

function checkHeader(blob, magic, size) {
  if (!(blob instanceof Uint8Array) || blob.length < size + NONCE + TAG || magic.some((b, i) => blob[i] !== b)) throw new VaultError("format");
}

async function decrypt(key, header, name, blob) {
  const start = header.length + NONCE;
  const k = await subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  try {
    return new Uint8Array(await subtle.decrypt(
      { name: "AES-GCM", iv: blob.slice(header.length, start), additionalData: join(header, utf8(name)) }, k, blob.slice(start)));
  } catch { throw new VaultError("auth"); }
}

export async function wrapMaster(master, wrappingKey, label) {
  checkKey(master); checkKey(wrappingKey); checkName(label);
  master = master.slice();   // locking may wipe the caller's copy before this finishes
  return encrypt(wrappingKey, WRAP, `|${label}`, master);
}

export async function unwrapMaster(wrapped, wrappingKey, label) {
  checkKey(wrappingKey); checkName(label); checkHeader(wrapped, WRAP, WRAP.length);
  const master = await decrypt(wrappingKey, WRAP, `|${label}`, wrapped);
  checkKey(master);
  return master;
}

const fileKey = (master, type, id) => secretKey(master, NONE, `hr/v1/file/${type}/${id}`);
const fileHeader = async (master) => join(FILE, await keyTag(master));

export async function seal(master, type, id, bytes) {
  checkKey(master); checkName(type, id);
  master = master.slice();   // locking may wipe the caller's copy before this finishes
  return encrypt(await fileKey(master, type, id), await fileHeader(master), `|${type}|${id}`, bytes);
}

export async function open(master, type, id, blob) {
  checkKey(master); checkName(type, id);
  master = master.slice();
  const header = await fileHeader(master);
  checkHeader(blob, FILE, header.length);
  if (header.some((b, i) => blob[i] !== b)) throw new VaultError("key");
  return decrypt(await fileKey(master, type, id), header, `|${type}|${id}`, blob);
}
