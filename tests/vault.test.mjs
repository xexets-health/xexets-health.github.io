import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../js/vault.js";
import { seal, open, VaultError } from "../js/crypto.js";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", P3 = "marble-tundra-pickle";
const hex = (b) => Buffer.from(b).toString("hex");
const fails = (p, code) => assert.rejects(p, (e) => e instanceof VaultError && e.code === code);
const clone = (v) => V.readVault(V.writeVault(v));   // as it would come back from OneDrive
const phone = { credentialId: new Uint8Array([1, 2, 3]), prf: new Uint8Array(32).fill(5), name: "iPhone" };

const base = await V.createVault({ password: P1 });
const withPhone = await V.addPasskey(base.vault, base.master, phone);

test("every way of unlocking gives the same key", async () => {
  const v = clone(withPhone);
  assert.equal(base.master.length, 32);
  assert.equal(hex(await V.unlockWithPassword(v, P1)), hex(base.master));
  assert.equal(hex(await V.unlockWithRecovery(v, base.recoveryText)), hex(base.master));
  assert.equal(hex(await V.unlockWithPasskey(v, phone.credentialId, phone.prf)), hex(base.master));
});

test("wrong password, code or passkey", async () => {
  await fails(V.unlockWithPassword(withPhone, P2), "auth");
  await fails(V.unlockWithRecovery(withPhone, (await V.createVault({ password: P1 })).recoveryText), "auth");
  await fails(V.unlockWithPasskey(withPhone, phone.credentialId, new Uint8Array(32)), "auth");
  await fails(V.unlockWithPasskey(withPhone, new Uint8Array([9]), phone.prf), "auth");
});

test("weak passwords are refused everywhere one is set", async () => {
  await assert.rejects(V.createVault({ password: "short" }), /14/);
  await assert.rejects(V.changePassword(base.vault, base.master, "short"), /14/);
  await assert.rejects(V.startReset(base.vault, base.master, "short"), /14/);
});

test("changing the password", async () => {
  const v = clone(await V.changePassword(withPhone, base.master, P2));
  await fails(V.unlockWithPassword(v, P1), "auth");
  assert.equal(hex(await V.unlockWithPassword(v, P2)), hex(base.master));
  assert.equal(hex(await V.unlockWithRecovery(v, base.recoveryText)), hex(base.master));
  assert.equal(hex(await V.unlockWithPasskey(v, phone.credentialId, phone.prf)), hex(base.master));
  assert.notEqual(v.password.salt, base.vault.password.salt, "fresh salt");
});

test("a new recovery code replaces the old one", async () => {
  const r = await V.replaceRecovery(withPhone, base.master);
  await fails(V.unlockWithRecovery(r.vault, base.recoveryText), "auth");
  assert.equal(hex(await V.unlockWithRecovery(r.vault, r.recoveryText)), hex(base.master));
});

test("passkeys can be added again and removed", async () => {
  const twice = await V.addPasskey(withPhone, base.master, { ...phone, name: "Again" });
  assert.deepEqual(twice.passkeys.map((p) => p.name), ["Again"], "same passkey isn't listed twice");
  const none = V.removePasskey(withPhone, phone.credentialId);
  await fails(V.unlockWithPasskey(none, phone.credentialId, phone.prf), "auth");
  assert.equal(withPhone.passkeys.length, 1, "the original object isn't changed");
});

test("exposed password: nothing old unlocks, old files still open", async () => {
  const file = await seal(base.master, "files", "a", new Uint8Array([42]));
  const r = await V.startReset(withPhone, base.master, P2), v = clone(r.vault);
  assert.notEqual(hex(r.master), hex(base.master));
  assert.equal(v.vaultId, base.vault.vaultId);
  await fails(V.unlockWithPassword(v, P1), "auth");
  await fails(V.unlockWithRecovery(v, base.recoveryText), "auth");
  await fails(V.unlockWithPasskey(v, phone.credentialId, phone.prf), "auth");
  assert.equal(hex(await V.unlockWithRecovery(v, r.recoveryText)), hex(r.master));
  const [old] = await V.previousMasters(v, await V.unlockWithPassword(v, P2));
  assert.deepEqual(await open(old, "files", "a", file), new Uint8Array([42]));
});

test("two resets in a row keep both older keys until finished", async () => {
  const one = await V.startReset(base.vault, base.master, P2), two = await V.startReset(one.vault, one.master, P3);
  const olds = (await V.previousMasters(clone(two.vault), two.master)).map(hex);
  assert.deepEqual(olds.sort(), [hex(base.master), hex(one.master)].sort());
  assert.deepEqual(await V.previousMasters(V.finishReset(two.vault), two.master), []);
});

test("changing the password in the middle of a reset keeps the older key", async () => {
  const r = await V.startReset(base.vault, base.master, P2), v = await V.changePassword(r.vault, r.master, P3);
  assert.equal((await V.previousMasters(v, r.master)).length, 1);
});

test("damaged or strange vault files are refused", () => {
  const good = JSON.parse(new TextDecoder().decode(V.writeVault(withPhone)));
  const bad = (change) => { const v = structuredClone(good); change(v); return new TextEncoder().encode(JSON.stringify(v)); };
  const no = (b, m) => assert.throws(() => V.readVault(b), (e) => e instanceof VaultError && e.code === "format", m);
  no(new Uint8Array(0)); no(new TextEncoder().encode("{")); no(new TextEncoder().encode("null")); no(V.writeVault(withPhone).slice(0, -5));
  for (const k of ["format", "vaultId", "revision", "keyId", "password", "recovery", "passkeys", "previous"]) no(bad((v) => delete v[k]), k);
  no(bad((v) => (v.format = 2)));
  no(bad((v) => (v.password.iterations = 1000)));
  no(bad((v) => (v.password.iterations = 1e9)));
  no(bad((v) => (v.password.wrapped = "@@@@")));
  no(bad((v) => (v.password.salt = "AAAA")));
  no(bad((v) => (v.keyId = "zz")));
  no(bad((v) => (v.passkeys[0].wrapped = 5)));
});

test("a vault whose key doesn't match its label is refused", async () => {
  await fails(V.unlockWithPassword({ ...base.vault, keyId: "00000000" }, P1), "format");
});

test("the file gives nothing away", async () => {
  const r = await V.startReset(withPhone, base.master, P2);
  for (const [v, secrets] of [[withPhone, [P1, base.recoveryText, base.recoveryText.replaceAll("-", "")]], [r.vault, [P1, P2, r.recoveryText]]]) {
    const text = new TextDecoder().decode(V.writeVault(v));
    for (const m of [base.master, r.master, phone.prf]) secrets.push(hex(m), Buffer.from(m).toString("base64"));
    for (const s of secrets) assert.ok(!text.includes(s));
  }
});

test("a reset and its finish count as newer versions", async () => {
  const r = await V.startReset(base.vault, base.master, P2);
  assert.ok(r.vault.revision > base.vault.revision); assert.ok(V.finishReset(r.vault).revision > r.vault.revision);
});
