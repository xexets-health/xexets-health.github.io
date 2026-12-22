import test from "node:test";
import assert from "node:assert/strict";
import { checkPassword, generatePassword, newRecoveryCode, parseRecoveryCode, RecoveryCodeError, sameGroup } from "../js/secrets.js";
import { WORDS } from "../js/words.js";

const hex = (b) => Buffer.from(b).toString("hex");
const refused = (t) => assert.throws(() => parseRecoveryCode(t), RecoveryCodeError, t);

test("password length", () => {
  assert.equal(checkPassword("k7#mQp2!xZ9wL").ok, false);
  assert.equal(checkPassword("k7#mQp2!xZ9wLt").ok, true);
  assert.equal(checkPassword("perché-sì-così").ok, true);
});

test("obvious passwords refused, with a reason", () => {
  for (const p of ["aaaaaaaaaaaaaa", "12345678901234", "98765432109876", "passwordpassword", "Password123456", "qwertyuiopasdf", "abcabcabcabcabc", "              ", "abcdefghijklmnop"]) {
    const r = checkPassword(p);
    assert.equal(r.ok, false, p);
    assert.match(r.reason, /\.$/);
  }
});

test("generated passwords", () => {
  const known = new Set(WORDS), seen = new Set();
  assert.equal(known.size, 7772);
  for (let i = 0; i < 1000; i++) {
    const p = generatePassword(), w = p.split("-");
    assert.equal(w.length, 6);
    assert.ok(w.every((x) => known.has(x)), p);
    assert.ok(checkPassword(p).ok, p);
    seen.add(p);
  }
  assert.equal(seen.size, 1000);
});

test("generated words use the whole list", () => {
  const at = new Map(WORDS.map((w, i) => [w, i])), eighths = Array(8).fill(0);
  for (let i = 0; i < 4000; i++) for (const w of generatePassword().split("-")) eighths[Math.floor(at.get(w) / WORDS.length * 8)]++;
  for (const n of eighths) assert.ok(n > 2700 && n < 3300, eighths.join(" "));   // 3,000 expected in each
});

test("recovery code round trip", () => {
  for (let i = 0; i < 1000; i++) {
    const { secret, text } = newRecoveryCode();
    assert.equal(secret.length, 16);
    assert.match(text, /^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{4}$/);
    assert.equal(hex(parseRecoveryCode(text)), hex(secret));
  }
});

test("recovery code as people type it", () => {
  let c; do c = newRecoveryCode(); while (!/0/.test(c.text) || !/1/.test(c.text));
  for (const t of [c.text.toLowerCase(), c.text.replaceAll("-", " "), c.text.replaceAll("-", ""), `  ${c.text}\n`, c.text.replaceAll("0", "O").replaceAll("1", "I"), c.text.replaceAll("0", "o").replaceAll("1", "l"), c.text.replaceAll("-", "–")])
    assert.equal(hex(parseRecoveryCode(t)), hex(c.secret), t);
});

test("one wrong character, or two swapped, is always caught", () => {
  const A = "0123456789ABCDEFGHJKMNPQRSTVWXYZ", raw = newRecoveryCode().text.replaceAll("-", "");
  for (let i = 0; i < 28; i++) {
    for (const ch of A) if (ch !== raw[i]) refused(raw.slice(0, i) + ch + raw.slice(i + 1));
    if (i < 27 && raw[i] !== raw[i + 1]) refused(raw.slice(0, i) + raw[i + 1] + raw[i] + raw.slice(i + 2));
  }
});

test("wrong length or symbols refused", () => {
  const { text } = newRecoveryCode();
  for (const t of ["", text.slice(0, -1), text + "0", text.replace(/.$/, "U"), text.replace(/^./, "*")]) refused(t);
});

test("typing back part of the recovery code allows look-alikes", () => {
  assert.ok(sameGroup(" 01ab ", "01AB")); assert.ok(sameGroup("oIaB", "01AB")); assert.ok(!sameGroup("01AC", "01AB")); assert.ok(!sameGroup("", "01AB"));
});
