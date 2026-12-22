// Encryption for the records. Same format as mac/Sources/VaultCore/Vault.swift; tests/vectors.json keeps them in step.
//   encrypted output = "HRV1" | nonce (12) | ciphertext | tag (16), AES-256-GCM
const MAGIC = new TextEncoder().encode("HRV1");
const NONCE = 12, TAG = 16, KEY = 32;
const utf8 = (s) => new TextEncoder().encode(s);
const subtle = globalThis.crypto.subtle;

export class VaultError extends Error {
  constructor(code) {
    super(code === "auth" ? "Couldn't unlock: wrong key, or the file has changed." : "This isn't a valid encrypted file.");
    this.name = "VaultError"; this.code = code;
  }
}

export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

function checkKey(k) { if (!(k instanceof Uint8Array) || k.length !== KEY) throw new VaultError("format"); }
function checkName(...names) { for (const n of names) if (typeof n !== "string" || !/^[a-z0-9-]+$/.test(n)) throw new VaultError("format"); }

export async function passwordKey(password, salt, iterations = 600000) {
  const k = await subtle.importKey("raw", utf8(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, k, KEY * 8));
}

export async function secretKey(secret, salt, info) {
  const k = await subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: utf8(info) }, k, KEY * 8));
}

async function encrypt(key, aad, bytes) {
  const k = await subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const nonce = randomBytes(NONCE);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: utf8(aad) }, k, bytes));
  const out = new Uint8Array(MAGIC.length + NONCE + ct.length);
  out.set(MAGIC); out.set(nonce, MAGIC.length); out.set(ct, MAGIC.length + NONCE);
  return out;
}

async function decrypt(key, aad, blob) {
  const start = MAGIC.length + NONCE;
  if (blob.length < start + TAG || MAGIC.some((b, i) => blob[i] !== b)) throw new VaultError("format");
  const k = await subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  try {
    return new Uint8Array(await subtle.decrypt(
      { name: "AES-GCM", iv: blob.slice(MAGIC.length, start), additionalData: utf8(aad) }, k, blob.slice(start)));
  } catch { throw new VaultError("auth"); }
}

export async function wrapMaster(master, wrappingKey, label) {
  checkKey(master); checkKey(wrappingKey); checkName(label);
  return encrypt(wrappingKey, `HRV1|wrap|${label}`, master);
}

export async function unwrapMaster(wrapped, wrappingKey, label) {
  checkKey(wrappingKey); checkName(label);
  const master = await decrypt(wrappingKey, `HRV1|wrap|${label}`, wrapped);
  checkKey(master);
  return master;
}

const fileKey = (master, type, id) => secretKey(master, new Uint8Array(0), `hr/v1/file/${type}/${id}`);

export async function seal(master, type, id, bytes) {
  checkKey(master); checkName(type, id);
  return encrypt(await fileKey(master, type, id), `HRV1|${type}|${id}`, bytes);
}

export async function open(master, type, id, blob) {
  checkKey(master); checkName(type, id);
  return decrypt(await fileKey(master, type, id), `HRV1|${type}|${id}`, blob);
}
