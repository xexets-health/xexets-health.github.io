import test from "node:test";
import assert from "node:assert/strict";
import { Keeper, KeeperError } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem } from "../js/records.js";
import { readVault, writeVault, removePasskey } from "../js/vault.js";
import { FakeDrive } from "./fake-drive.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", P3 = "marble-tundra-pickle";
const PHONE = { credentialId: new Uint8Array([1, 2, 3]), prf: new Uint8Array(32).fill(5) };
const code = (c) => (e) => e.code === c;
const texts = (k) => Object.values(k.records.items).filter((i) => !i.deleted).map((i) => i.text).sort();
const add = (k, text) => k.save((r) => { putItem(r, { type: "note", text }); });
const passkeys = { create: async () => PHONE, get: async () => PHONE.prf };
const open = new Set();
const device = (drive, local = memoryLocal(), extra = {}) => { const k = new Keeper({ drive, local, passkeys, refreshWait: 50, ...extra }); k.disk = local; open.add(k); return k; };
test.after(async () => { for (const k of open) await k.lock(); });

async function ready() {
  const drive = new FakeDrive(), mac = device(drive);
  assert.equal(await mac.start(), "new");
  const { recoveryText } = await mac.prepare(P1);
  await mac.finishSetup();
  return { drive, mac, recoveryText };
}
const vaultIn = (drive) => readVault(drive.files.get("vault.json").bytes);

test("nothing is saved until the recovery code has been confirmed", async () => {
  const drive = new FakeDrive(), k = device(drive);
  await k.start(); await k.prepare(P1);
  assert.equal(drive.files.size, 0); assert.equal(k.unlocked, false);
  await k.finishSetup();
  assert.equal(k.unlocked, true); assert.deepEqual(texts(k), []);
});

test("setup that lost its last reply can be finished", async () => {
  const drive = new FakeDrive(), k = device(drive);
  await k.start(); await k.prepare(P1);
  drive.fault = (op, p) => (op === "write" && p === "vault.json" ? "after" : null);
  await assert.rejects(k.finishSetup(), code("unconfirmed"));
  drive.fault = () => null;
  await k.finishSetup(); await add(k, "A");
  const other = device(drive); assert.equal(await other.start(), "locked"); await other.unlockPassword(P1);
  assert.deepEqual(texts(other), ["A"]);
});

test("setup on two devices at once: the second is told, and keeps the first vault", async () => {
  const drive = new FakeDrive(), a = device(drive), b = device(drive);
  await a.start(); await b.start(); await a.prepare(P1); await b.prepare(P2);
  await a.finishSetup(); await assert.rejects(b.finishSetup(), code("exists"));
  assert.equal(await b.start(), "locked"); await b.unlockPassword(P1);
});

test("records without their key file: said at the start, not after setup", async () => {
  const { drive, mac } = await ready(); for (const t of ["one", "two", "three"]) await add(mac, t);
  await drive.remove("vault.json");
  assert.equal(await device(drive).start(), "leftover");
});

test("key file gone from OneDrive but still on this device: it can be put back", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock();
  const bytes = drive.files.get("vault.json").bytes; await drive.remove("vault.json");
  const again = device(drive, mac.disk);
  assert.equal(await again.start(), "vault-missing");
  await again.putVaultBack();
  assert.deepEqual(drive.files.get("vault.json").bytes, bytes);
  assert.equal(await again.start(), "locked"); await again.unlockPassword(P1); assert.deepEqual(texts(again), ["one"]);
});

test("wrong password stays locked", async () => {
  const { drive } = await ready(), k = device(drive); await k.start();
  await assert.rejects(k.unlockPassword(P2), code("auth")); assert.equal(k.unlocked, false);
});

test("offline with a device copy: unlocks and saves; sent later", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock();
  drive.offline = true;
  const k = device(drive, mac.disk); assert.equal(await k.start(), "locked"); await k.unlockPassword(P1);
  assert.equal(k.source, "device"); assert.equal((await add(k, "two")).sent, false); assert.equal(k.unsent, true);
  drive.offline = false; await k.sync();
  assert.equal(k.unsent, false);
  const other = device(drive); await other.start(); await other.unlockPassword(P1); assert.deepEqual(texts(other), ["one", "two"]);
});

test("offline on a device that has never opened the vault is an error", async () => {
  const { drive } = await ready(); drive.offline = true;
  await assert.rejects(device(drive).start(), code("offline"));
});

test("Face ID: set up, unlock, remove", async () => {
  const { drive, mac } = await ready();
  assert.equal(await mac.hasPasskey(), false);
  await mac.addPasskey("Mac"); assert.equal(await mac.hasPasskey(), true); await mac.lock();
  const k = device(drive, mac.disk); await k.start(); await k.unlockPasskey(); assert.equal(k.unlocked, true);
  assert.deepEqual(k.vault.passkeys.map((p) => p.name), ["Mac"]);
  await k.removePasskey(PHONE.credentialId);
  assert.equal(vaultIn(drive).passkeys.length, 0); assert.equal(await k.hasPasskey(), false);
});

test("Face ID whose second prompt was cancelled is finished with the same passkey", async () => {
  const { mac } = await ready(); let made = 0;
  mac.passkeys = { create: async () => { made++; return { credentialId: PHONE.credentialId, prf: null }; }, get: async () => PHONE.prf };
  assert.equal(await mac.addPasskey("Mac"), false); assert.equal(await mac.addPasskey("Mac"), true); assert.equal(made, 1);
});

test("Face ID removed from another device: told so, and forgotten here", async () => {
  const { drive, mac } = await ready(); await mac.addPasskey("Mac"); await mac.lock();
  const f = drive.files.get("vault.json"); await drive.write("vault.json", writeVault(removePasskey(readVault(f.bytes), PHONE.credentialId)), f.etag);
  const k = device(drive, mac.disk); await k.start();
  await assert.rejects(k.unlockPasskey(), code("passkey-gone")); assert.equal(await k.hasPasskey(), false);
});

test("changing the password needs the current one, and works on every device", async () => {
  const { drive, mac } = await ready();
  await assert.rejects(mac.changePassword(P3, P2), code("auth"));
  await mac.changePassword(P1, P2);
  const k = device(drive); await k.start(); await assert.rejects(k.unlockPassword(P1), code("auth")); await k.unlockPassword(P2);
});

test("a device that remembers the old password file picks up the new one", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await mac.changePassword(P1, P2);
  const again = device(drive, phone.disk); await again.start(); await again.unlockPassword(P2); assert.equal(again.unlocked, true);
});

test("two devices changing the key file at once keep both changes", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1);
  await Promise.all([mac.changePassword(P1, P2), phone.addPasskey("iPhone")]);
  const v = vaultIn(drive); assert.equal(v.passkeys.length, 1);
  const k = device(drive); await k.start(); await k.unlockPassword(P2);
});

test("a password change whose reply is lost can be repeated", async () => {
  const { drive, mac } = await ready();
  drive.fault = (op, p) => (op === "write" && p === "vault.json" ? "after" : null);
  await assert.rejects(mac.changePassword(P1, P2)); drive.fault = () => null;
  await mac.changePassword(P2, P2);
  const k = device(drive); await k.start(); await k.unlockPassword(P2);
});

test("recovery code: unlocks, then a new password can be set without the old one", async () => {
  const { drive, recoveryText } = await ready(), k = device(drive); await k.start();
  await assert.rejects(k.changePassword(null, P2), KeeperError);
  await k.unlockRecovery(recoveryText.toLowerCase().replaceAll("0", "o")); assert.equal(k.mustSetPassword, true);
  await k.changePassword(null, P2); assert.equal(k.mustSetPassword, false);
  await assert.rejects(k.changePassword(null, P3), code("auth"), "only right after recovery");
  await k.lock(); await k.start(); await k.unlockPassword(P2);
});

test("a new recovery code counts only once confirmed", async () => {
  const { drive, mac, recoveryText } = await ready();
  await assert.rejects(mac.prepareRecovery(P2), code("auth"));
  const { recoveryText: fresh } = await mac.prepareRecovery(P1);
  let k = device(drive); await k.start(); await k.unlockRecovery(recoveryText);
  await mac.commitRecovery();
  k = device(drive); await k.start(); await assert.rejects(k.unlockRecovery(recoveryText), code("auth")); await k.unlockRecovery(fresh);
});

test("exposed password: new key everywhere, records kept, Face ID off, progress reported", async () => {
  const { drive, mac, recoveryText } = await ready(); await add(mac, "one"); await mac.addPasskey("Mac");
  const { recoveryText: fresh } = await mac.prepareReset(P1, P2), was = vaultIn(drive).keyId;
  assert.equal(vaultIn(drive).keyId, was, "nothing changes before the code is confirmed");
  const seen = []; await mac.commitReset((n, of) => seen.push([n, of]));
  const v = vaultIn(drive); assert.notEqual(v.keyId, was); assert.deepEqual([v.previous, v.passkeys], [[], []]);
  assert.deepEqual(texts(mac), ["one"]); assert.equal((await add(mac, "two")).sent, true);
  assert.equal(await mac.hasPasskey(), false); assert.ok(seen.length);
  const k = device(drive); await k.start();
  await assert.rejects(k.unlockPassword(P1), code("auth")); await assert.rejects(k.unlockRecovery(recoveryText), code("auth"));
  await k.unlockRecovery(fresh); assert.deepEqual(texts(k), ["one", "two"]);
});

test("exposed password, stopped anywhere: opens with the new password if it took effect, otherwise the old, and finishes", async () => {
  for (let stop = 1; stop < 14; stop++) for (const kind of ["before", "after"]) {
    const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2);
    const from = drive.ops, was = vaultIn(drive).keyId; drive.fault = (o, p, n) => (n >= from + stop ? kind : null);
    await mac.commitReset().catch(() => {}); drive.fault = () => null; await mac.lock();
    const took = vaultIn(drive).keyId !== was, k = device(drive, mac.disk); await k.start();
    await k.unlockPassword(took ? P2 : P1); assert.deepEqual(texts(k), ["one"], `${kind} ${stop}`);
    await k.finishingReset; assert.deepEqual(vaultIn(drive).previous, []);
  }
});

test("another device after a reset: asked to unlock again, and an unsent change isn't sent with the old key", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1);
  await mac.prepareReset(P1, P2); await mac.commitReset();
  const r = await add(phone, "late"); assert.deepEqual([r.sent, r.problem], [false, "key"]);
  await assert.rejects(phone.sync(), code("key"));
  await phone.lock(); await phone.start(); await phone.unlockPassword(P2); assert.equal(phone.strandedCopy, true);
});

test("drafts survive locking and are readable only when unlocked", async () => {
  const { drive, mac } = await ready(); mac.draft = () => ({ text: "half a thought" });
  await mac.lock();
  assert.ok(mac.disk.values().every((v) => !(v instanceof Uint8Array) || !Buffer.from(v).includes("half a thought")));
  const k = device(drive, mac.disk); await k.start(); await assert.rejects(k.loadDraft());
  await k.unlockPassword(P1); assert.deepEqual(await k.loadDraft(), { text: "half a thought" });
  await k.dropDraft(); assert.equal(await k.loadDraft(), null);
});

test("locking forgets records and keys", async () => {
  const { mac } = await ready(); await add(mac, "one"); await mac.lock();
  assert.equal(mac.records, null); assert.equal(mac.unlocked, false); assert.throws(() => mac.session.master);
  await assert.rejects(add(mac, "x"));
});

test("locking while an unlock is still going leaves it locked", async () => {
  const { drive } = await ready(), k = device(drive); await k.start();
  const going = k.unlockPassword(P1); await k.lock(); await assert.rejects(going, code("locked")); assert.equal(k.unlocked, false);
});

test("removing data from this device leaves OneDrive alone", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); const n = drive.files.size;
  await mac.forgetDevice(); assert.equal(mac.unlocked, false); assert.equal(mac.disk.values().length, 0); assert.equal(drive.files.size, n);
});

test("records missing: unlocked enough to repair, and repaired from this device", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock(); await drive.remove("records.bin");
  const k = device(drive, mac.disk); await k.start(); await k.unlockPassword(P1);
  assert.equal(k.trouble.code, "missing"); assert.equal(k.canRestoreHere, true);
  await k.restoreMissing(); assert.equal(k.trouble, null); assert.deepEqual(texts(k), ["one"]);
});
