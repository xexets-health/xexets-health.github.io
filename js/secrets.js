// Password rules, suggested passwords, and the printed recovery code.
import { randomBytes } from "./crypto.js";
import { WORDS } from "./words.js";

const MIN = 14;
const RUNS = ["01234567890123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm", "qwertzuiopasdfghjklyxcvbnm"];
const reversed = (s) => [...s].reverse().join("");
const COMMON = /pass ?w[o0]rd|qwerty|letmein|welcome|iloveyou|admin/g;

export function checkPassword(text) {
  const p = text.normalize("NFKC").toLowerCase(), chars = [...p];
  if (chars.length < MIN) return { ok: false, reason: `Use at least ${MIN} characters. Several unrelated words work well.` };
  const easy = { ok: false, reason: "This would be easy to guess. Try several unrelated words." };
  if (new Set(chars.filter((c) => c.trim())).size < 5) return easy;
  if (/^(.+?)\1+$/s.test(p)) return easy;
  if (RUNS.some((r) => (r + r).includes(p) || (reversed(r) + reversed(r)).includes(p))) return easy;
  // A well-known word plus digits or symbols is still a well-known password.
  if (p.replace(COMMON, "").replace(/[\d\W_]/gu, "").length < 5 && COMMON.test(p)) return easy;
  return { ok: true, reason: "" };
}

function randomBelow(n) {   // n up to 65,536; rejects the uneven tail so every value is equally likely
  const limit = 65536 - (65536 % n);
  for (;;) { const [a, b] = randomBytes(2), v = a * 256 + b; if (v < limit) return v % n; }
}

export const generatePassword = () => Array.from({ length: 6 }, () => WORDS[randomBelow(WORDS.length)]).join("-");

// Recovery code: 128 random bits and a 12-bit CRC, as 28 letters and digits that are hard to confuse.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export class RecoveryCodeError extends Error {
  constructor() { super("That code isn't right. Check each group against your printed copy."); this.name = "RecoveryCodeError"; }
}

function crc12(bytes) {
  let c = 0;
  for (const b of bytes) for (let i = 7; i >= 0; i--) {
    const top = ((c >> 11) ^ (b >> i)) & 1;
    c = (c << 1) & 0xfff;
    if (top) c ^= 0x80f;
  }
  return c;
}

export function newRecoveryCode() {
  const secret = randomBytes(16);
  let n = 0n;
  for (const b of secret) n = (n << 8n) | BigInt(b);
  n = (n << 12n) | BigInt(crc12(secret));
  let text = "";
  for (let i = 27; i >= 0; i--) text += ALPHABET[Number((n >> BigInt(i * 5)) & 31n)];
  return { secret, text: text.match(/.{4}/g).join("-") };
}

export function parseRecoveryCode(text) {
  const t = text.toUpperCase().replace(/[\s\-‐-―]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
  if (t.length !== 28) throw new RecoveryCodeError();
  let n = 0n;
  for (const ch of t) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new RecoveryCodeError();
    n = (n << 5n) | BigInt(v);
  }
  const check = Number(n & 0xfffn), secret = new Uint8Array(16);
  n >>= 12n;
  for (let i = 15; i >= 0; i--) { secret[i] = Number(n & 255n); n >>= 8n; }
  if (crc12(secret) !== check) throw new RecoveryCodeError();
  return secret;
}

const plain = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
/** Is this the same group of the recovery code, allowing for letters that look alike? */
export const sameGroup = (typed, group) => plain(typed) === plain(group);
