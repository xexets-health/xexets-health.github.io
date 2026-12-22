import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { randomBytes, passwordKey, secretKey, wrapMaster, unwrapMaster, seal, open, passkeyKey, recoveryKey, previousKey, keyId, VaultError } from "../js/crypto.js";

const master = new Uint8Array(32).fill(7), key = new Uint8Array(32).fill(9), salt = new Uint8Array(16).fill(1);
const text = new TextEncoder().encode("invented result 14,2 g/dL");
const flip = (b, i) => { const c = b.slice(); c[i] ^= 1; return c; };
const fails = (p, code) => assert.rejects(p, (e) => e instanceof VaultError && e.code === code);
const hex = (b) => Buffer.from(b).toString("hex");
const unhex = (s) => new Uint8Array(Buffer.from(s, "hex"));

test("round trip", async () => {
  for (const n of [0, 1, 5_000_000]) {
    const x = new Uint8Array(n).fill(3);
    const back = await open(master, "files", "a", await seal(master, "files", "a", x));
    assert.ok(Buffer.from(back).equals(Buffer.from(x)), `${n} bytes`);
  }
});

test("output starts with HRV1 and hides the content", async () => {
  const b = await seal(master, "files", "a", text);
  assert.equal(Buffer.from(b.slice(0, 4)).toString(), "HRV1");
  assert.equal(b.length, 4 + 4 + 12 + text.length + 16);
  assert.ok(!Buffer.from(b).includes(Buffer.from("14,2")));
});

test("fresh nonce", async () => {
  assert.notEqual(hex(await seal(master, "files", "a", text)), hex(await seal(master, "files", "a", text)));
});

test("randomBytes gives the length asked for, different each time", () => {
  assert.equal(randomBytes(32).length, 32);
  assert.notEqual(hex(randomBytes(32)), hex(randomBytes(32)));
});

test("accents typed either way give the same key", async () => {
  assert.equal(hex(await passwordKey("perche\u0300", salt)), hex(await passwordKey("perch\u00e8", salt)));
});

test("lookalike characters are treated the same (NFKC)", async () => {
  assert.equal(hex(await passwordKey("\ufb01ne \u2460", salt)), hex(await passwordKey("fine 1", salt)));
});

test("password strength setting can't be weakened or made absurd", async () => {
  for (const n of [1, 599999, 10000001, 600000.5, "600000", NaN]) await fails(passwordKey("x", salt, n), "format");
  assert.equal(hex(await passwordKey("x", salt)), hex(await passwordKey("x", salt, 600000)), "default is 600,000");
});

test("a file sealed with another key is told apart from a damaged one", async () => {
  const other = new Uint8Array(32).fill(8), b = await seal(master, "files", "a", text);
  await fails(open(other, "files", "a", b), "key");
  await fails(open(master, "files", "a", flip(b, 4)), "key");
});

test("a wrapped key can't be passed off as a file", async () => {
  await fails(open(key, "wrap", "password", await wrapMaster(master, key, "password")), "format");
});

test("passkey and recovery secrets give different keys, and short ones are refused", async () => {
  assert.notEqual(hex(await passkeyKey(master)), hex(await recoveryKey(master)));
  await fails(passkeyKey(new Uint8Array(31)), "format");
  await fails(recoveryKey(new Uint8Array(15)), "format");
});

test("wrapped key opens with the right key and label only", async () => {
  const w = await wrapMaster(master, key, "password");
  assert.equal(hex(await unwrapMaster(w, key, "password")), hex(master));
  await fails(unwrapMaster(w, flip(key, 0), "password"), "auth");
  await fails(unwrapMaster(w, key, "recovery"), "auth");
});

test("changed byte", async () => {
  const b = await seal(master, "files", "a", text);
  for (const i of [8, 20, b.length - 1]) await fails(open(master, "files", "a", flip(b, i)), "auth");
});

test("cut short", async () => {
  const b = await seal(master, "files", "a", text);
  await fails(open(master, "files", "a", b.slice(0, -1)), "auth");
  await fails(open(master, "files", "a", b.slice(0, 35)), "format");
  await fails(open(master, "files", "a", new Uint8Array(0)), "format");
});

test("swapped file", async () => {
  const b = await seal(master, "files", "a", text);
  await fails(open(master, "files", "b", b), "auth");
  await fails(open(master, "records", "a", b), "auth");
});

test("wrong header", async () => {
  await fails(open(master, "files", "a", flip(await seal(master, "files", "a", text), 0)), "format");
});

test("bad id", async () => {
  await fails(seal(master, "files", "../x", text), "format");
  await fails(seal(master, "files", "a\n", text), "format");
  await fails(open(master, "", "a", text), "format");
});

test("wrong-sized keys are refused", async () => {
  await fails(seal(new Uint8Array(16), "files", "a", text), "format");
  await fails(wrapMaster(new Uint8Array(16), key, "password"), "format");
});

test("stored vectors", async () => {
  const f = new URL("vectors.json", import.meta.url);
  assert.ok(existsSync(f), "vectors.json exists");
  const v = JSON.parse(readFileSync(f));
  assert.equal(hex(await passwordKey(v.password.text, unhex(v.password.salt), v.password.iterations)), v.password.key);
  assert.equal(hex(await secretKey(unhex(v.secret.secret), unhex(v.secret.salt), v.secret.info)), v.secret.key);
  assert.equal(hex(await passkeyKey(unhex(v.passkey.secret))), v.passkey.key);
  assert.equal(hex(await recoveryKey(unhex(v.recovery.secret))), v.recovery.key);
  assert.equal(await keyId(unhex(v.seal.master)), v.seal.keyId);
  assert.equal(hex(await previousKey(unhex(v.previous.secret))), v.previous.key);
  assert.equal(hex(await unwrapMaster(unhex(v.wrap.data), unhex(v.wrap.key), v.wrap.label)), v.wrap.master);
  assert.equal(hex(await open(unhex(v.seal.master), v.seal.type, v.seal.id, unhex(v.seal.data))), v.seal.bytes);
});

test("the key ID in a file is the key's own", async () => {
  assert.equal(hex((await seal(master, "files", "a", text)).slice(4, 8)), await keyId(master));
});

test("a key wiped while a file is being sealed doesn't lock it with a blank key", async () => {
  const k = master.slice(), going = seal(k, "files", "a", text);
  k.fill(0);
  assert.deepEqual(await open(master, "files", "a", await going), text);
});

test("a wiped key is refused", async () => {
  const blank = new Uint8Array(32);
  await assert.rejects(seal(blank, "files", "a", text), VaultError);
  await assert.rejects(keyId(blank), VaultError);
});

test("a key wiped while it is being wrapped is still wrapped correctly", async () => {
  const k = master.slice(), wrapper = new Uint8Array(32).fill(9), going = wrapMaster(k, wrapper, "password");
  k.fill(0);
  assert.deepEqual(await unwrapMaster(await going, wrapper, "password"), master);
});
