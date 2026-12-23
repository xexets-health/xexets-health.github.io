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
  assert.equal(readVault(drive.files.get("vault.json").bytes).keyId, readVault(bytes).keyId);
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
  await k.removePasskey(PHONE.credentialId, P1);
  assert.equal(vaultIn(drive).passkeys.length, 0); assert.equal(await k.hasPasskey(), false);
});

test("Face ID whose second prompt was cancelled is finished with the same passkey", async () => {
  const { mac } = await ready(); let made = 0;
  mac.passkeys = { create: async () => { made++; return { credentialId: PHONE.credentialId, prf: null }; }, get: async () => PHONE.prf };
  assert.equal(await mac.addPasskey("Mac"), false); assert.equal(await mac.addPasskey("Mac"), true); assert.equal(made, 1);
});

test("Face ID removed from another device: told so, and forgotten here", async () => {
  const { drive, mac } = await ready(); await mac.addPasskey("Mac"); await mac.lock();
  const f = drive.files.get("vault.json"), v = readVault(f.bytes); await drive.write("vault.json", writeVault({ ...removePasskey(v, PHONE.credentialId), revision: v.revision + 1 }), f.etag);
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
  await Promise.all([mac.changePassword(P1, P2), phone.addPasskey("iPhone", P1)]);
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

test("another device after a reset: unsent changes come back with the old password", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1);
  await mac.prepareReset(P1, P2); await mac.commitReset(); await add(mac, "from the Mac");
  const r = await add(phone, "late"); assert.deepEqual([r.sent, r.problem], [false, "key"]);
  phone.draft = () => ({ text: "half typed" }); await phone.lock(); phone.draft = () => null;
  assert.equal(await phone.start(), "locked"); await phone.unlockPassword(P2); assert.ok(phone.archived);
  await phone.lock(); await phone.start(); await phone.unlockPassword(P2); assert.ok(phone.archived, "still offered next time");
  await assert.rejects(phone.openArchive(P3), code("auth"));
  await phone.openArchive(P1); assert.equal(phone.archived, null);
  assert.deepEqual(texts(phone), ["from the Mac", "late"]); assert.deepEqual(await phone.loadDraft(), { text: "half typed" });
  await mac.sync(); assert.deepEqual(texts(mac), ["from the Mac", "late"]);
});

test("another device after a reset, with nothing unsent: no question, and the old key file is gone", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await mac.prepareReset(P1, P2); await mac.commitReset();
  await phone.start(); await phone.unlockPassword(P2); assert.equal(phone.archived, null);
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

// ------------------------------------------------------------------ found by the independent review
const vaultVersion = (drive, n) => drive.restore("vault.json", n);

test("a different vault in OneDrive never replaces this device's without asking, and its records can be added", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock();
  await drive.remove("vault.json"); await drive.remove("records.bin");
  const phone = device(drive); assert.equal(await phone.start(), "new"); await phone.prepare(P2); await phone.finishSetup(); await add(phone, "new one"); await phone.lock();
  const k = device(drive, mac.disk); assert.equal(await k.start(), "vault-replaced");
  await k.useOneDriveVault(); assert.equal(await k.start(), "locked"); await k.unlockPassword(P2); assert.deepEqual(texts(k), ["new one"]);
  await k.openArchive(P1); assert.deepEqual(texts(k), ["new one", "one"]);
});

test("a different vault in OneDrive: this device's can be put back, and nothing is thrown away", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock();
  await drive.remove("vault.json"); await drive.remove("records.bin");
  const phone = device(drive); await phone.start(); await phone.prepare(P2); await phone.finishSetup(); await phone.lock();
  const k = device(drive, mac.disk); await k.start(); await k.putVaultBack(); assert.equal(await k.start(), "locked"); await k.unlockPassword(P1);
  assert.equal(k.trouble.code, "older-key"); await k.restoreMissing(); assert.deepEqual(texts(k), ["one"]);
  assert.equal([...drive.files.keys()].filter((p) => p.startsWith("aside/")).length, 2);
});

test("an older key file after a reset is noticed and can be undone", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.lock();
  vaultVersion(drive, 0);
  const k = device(drive, mac.disk); assert.equal(await k.start(), "vault-older"); await k.putVaultBack();
  assert.equal(await k.start(), "locked"); await k.unlockPassword(P2); assert.deepEqual(texts(k), ["one"]);
});

test("an older key file after a password change is noticed, before and after unlocking", async () => {
  const { drive, mac } = await ready(); await mac.changePassword(P1, P2); vaultVersion(drive, 0);
  await assert.rejects(mac.changePassword(P2, P3), code("vault-older"));
  await mac.lock(); assert.equal(await device(drive, mac.disk).start(), "vault-older");
});

test("a phone that missed the reset can't lock the Mac out by putting its key file back", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.lock();
  await drive.remove("vault.json"); assert.equal(await phone.start(), "vault-missing"); await phone.putVaultBack();
  assert.equal(await mac.start(), "vault-older"); await mac.putVaultBack(); await mac.start(); await mac.unlockPassword(P2); assert.deepEqual(texts(mac), ["one"]);
});

test("records from before a reset: this device's copy is offered, not another password", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await add(mac, "two");
  drive.restore("records.bin", 1); await assert.rejects(mac.sync(), code("older-key")); assert.equal(mac.canRestoreHere, true);
  await mac.restoreMissing(); assert.deepEqual(texts(mac), ["one", "two"]);
});

test("locking during a reset stays locked, and the reset still finishes", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2);
  let go; drive.hold = new Promise((r) => { go = r; }); const going = mac.commitReset(); await new Promise((r) => setTimeout(r, 20)); await mac.lock(); drive.hold = null; go();
  await assert.rejects(going); await new Promise((r) => setTimeout(r, 50)); assert.equal(mac.unlocked, false);
  const took = vaultIn(drive).previous.length > 0; await mac.start(); await mac.unlockPassword(took ? P2 : P1); assert.deepEqual(texts(mac), ["one"]);
});

test("setup that loses its connection at the last step can be finished", async () => {
  const drive = new FakeDrive(), k = device(drive); await k.start(); await k.prepare(P1);
  drive.fault = (op, p) => (op === "read" && p === "records.bin" && drive.files.has("vault.json") ? "before" : null);
  await assert.rejects(k.finishSetup(), code("offline")); drive.fault = () => null; await k.finishSetup(); assert.equal(k.unlocked, true);
});

test("adding or removing Face ID needs the password, except straight after setting up", async () => {
  const { drive, mac } = await ready(); await mac.addPasskey("Mac");
  await assert.rejects(mac.removePasskey(PHONE.credentialId), code("auth")); await assert.rejects(mac.removePasskey(PHONE.credentialId, P2), code("auth"));
  await mac.lock(); await mac.start(); await mac.unlockPasskey(); await assert.rejects(mac.addPasskey("Again"), code("auth")); await mac.addPasskey("Again", P1);
  assert.equal(vaultIn(drive).passkeys.length, 1);
});

test("drafts still work after removing this device's data", async () => {
  const { mac } = await ready(); await mac.forgetDevice(); await mac.start(); await mac.unlockPassword(P1);
  mac.draft = () => ({ text: "x" }); await mac.lock(); await mac.start(); await mac.unlockPassword(P1); assert.deepEqual(await mac.loadDraft(), { text: "x" });
});

test("removing this device's data doesn't leave a draft behind", async () => {
  const { mac } = await ready(); mac.draft = () => ({ text: "x" }); await mac.forgetDevice(); assert.equal(mac.disk.values().length, 0);
});

test("a draft from before a reset on this device is still there afterwards", async () => {
  const { mac } = await ready(); mac.draft = () => ({ text: "x" }); await mac.saveDraft(); mac.draft = () => null;
  await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.lock(); await mac.start(); await mac.unlockPassword(P2); assert.deepEqual(await mac.loadDraft(), { text: "x" });
});

// ------------------------------------------------------------------ found by the recheck
const blobKey = (b) => Buffer.from(b.slice(4, 8)).toString("hex");

test("choosing an older key file by mistake can be undone", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.lock();
  drive.restore("vault.json", 0);
  const k = device(drive, mac.disk); await k.start(); await k.useOneDriveVault(); await k.start(); await k.unlockPassword(P1);
  assert.equal(k.trouble.code, "older-key"); assert.equal(k.canGoBack, true);
  await assert.rejects(k.goBack(P3), code("auth")); assert.equal(k.unlocked, true); await k.goBack(P2); assert.equal(k.unlocked, false); assert.equal(await k.start(), "locked"); await k.unlockPassword(P2);
  assert.equal(k.trouble, null); assert.deepEqual(texts(k), ["one"]); assert.equal(k.canGoBack, false);
});

test("a made-up key file in OneDrive can't make this device throw away its own", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.lock();
  const other = new FakeDrive(), x = device(other); await x.start(); await x.prepare(P3); await x.finishSetup();
  const real = vaultIn(drive); await drive.write("vault.json", writeVault({ ...vaultIn(other), vaultId: real.vaultId, revision: real.revision + 99 }), drive.files.get("vault.json").etag);
  const k = device(drive, mac.disk); assert.equal(await k.start(), "locked"); await assert.rejects(k.unlockPassword(P1), code("auth")); assert.equal(k.canGoBack, true);
  await k.goBack(P1); assert.equal(await k.start(), "locked"); await k.unlockPassword(P1); assert.deepEqual(texts(k), ["one"]);
});

test("after a normal reset elsewhere, the old key file goes once the records have opened", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await mac.prepareReset(P1, P2); await mac.commitReset();
  await phone.start(); assert.equal(phone.canGoBack, true); await phone.unlockPassword(P2);
  assert.equal(phone.canGoBack, false); assert.equal(await phone.disk.get("archives"), undefined);
});

test("a reset interrupted here and finished elsewhere keeps this device's unsent note", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1);
  let cut = false; drive.fault = (op, p) => (cut && p === "records.bin" ? "before" : null);
  cut = true; assert.equal((await add(phone, "unsent")).sent, false);
  await phone.prepareReset(P1, P2); await phone.commitReset().catch(() => {}); await phone.lock(); drive.fault = () => null;
  await mac.lock(); await mac.start(); await mac.unlockPassword(P2); await mac.finishingReset; assert.deepEqual(vaultIn(drive).previous, []);
  await phone.start(); await phone.unlockPassword(P2); if (phone.archived) await phone.openArchive(P2);
  assert.deepEqual(texts(phone), ["unsent"]);
});

test("a device copy locked with the key before is archived with the key that opens it", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1);
  drive.fault = (op, p) => (op === "write" && p === "records.bin" ? "before" : null); await add(phone, "unsent"); drive.fault = () => null; await phone.lock();
  const old = [await phone.disk.get("device"), await phone.disk.get("unsent")];
  await mac.prepareReset(P1, P2); const stop = (op, p) => (op === "write" && p === "records.bin" ? "before" : null); drive.fault = stop; await mac.commitReset().catch(() => {}); drive.fault = () => null;
  await phone.disk.set("vault", drive.files.get("vault.json").bytes); await phone.disk.set("device", old[0]); await phone.disk.set("unsent", old[1]);   // adopted, then closed before unlocking
  await mac.lock(); await mac.start(); await mac.unlockPassword(P2); await mac.finishingReset;
  const k = device(drive, phone.disk); await k.start(); await k.unlockPassword(P2); await k.openArchive(P2); assert.deepEqual(texts(k), ["unsent"]);
});

test("a second archive for the same key doesn't replace the first", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); const v0 = drive.files.get("vault.json").bytes;
  await mac.prepareReset(P1, P2); await mac.commitReset(); await add(phone, "first"); await phone.lock();
  await phone.start(); await phone.useOneDriveVault().catch(() => {}); const v1 = drive.files.get("vault.json");
  await drive.write("vault.json", writeVault({ ...readVault(v0), revision: readVault(v1.bytes).revision + 50 }), v1.etag); await phone.start(); await phone.unlockPassword(P1).catch(() => {}); await phone.lock();
  await drive.write("vault.json", writeVault({ ...readVault(v1.bytes), revision: readVault(v1.bytes).revision + 60 }), drive.files.get("vault.json").etag); await phone.start(); await phone.unlockPassword(P2);
  for (let i = 0; i < 4 && phone.archived; i++) await phone.openArchive(P1).catch(() => phone.openArchive(P2)); assert.deepEqual(texts(phone), ["first"]);
});

test("a damaged key file in OneDrive is noticed and can be put back", async () => {
  const { drive, mac } = await ready(); await mac.lock(); await drive.write("vault.json", new Uint8Array([1, 2]), drive.files.get("vault.json").etag);
  const k = device(drive, mac.disk); assert.equal(await k.start(), "vault-missing"); await k.putVaultBack(); assert.equal(await k.start(), "locked");
});

test("records that can't be opened, with no copy and no backup: start with empty ones, keeping the file", async () => {
  const { drive } = await ready(), f = drive.files.get("records.bin"); await drive.write("records.bin", new Uint8Array(300).fill(7), f.etag);
  const k = device(drive); await k.start(); await k.unlockPassword(P1); assert.ok(k.trouble); assert.equal(k.canRestoreHere, false);
  await k.startEmpty(); assert.equal(k.trouble, null); assert.equal((await add(k, "x")).sent, true);
  assert.ok([...drive.files].some(([p, x]) => p.startsWith("aside/") && x.bytes.length === 300));
});

// ------------------------------------------------------------------ found by the last check
async function chosenOlder() {   // reset on the Mac, then an older key file restored and chosen
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.lock();
  drive.restore("vault.json", 0); await mac.start(); await mac.useOneDriveVault(); return { drive, mac };
}

test("a locked phone can't undo a reset without the earlier password", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await mac.prepareReset(P1, P2); await mac.commitReset(); await phone.start(); const before = drive.files.get("vault.json").etag;
  await assert.rejects(phone.goBack(), code("auth")); await assert.rejects(phone.goBack(P2), code("auth"));
  assert.equal(drive.files.get("vault.json").etag, before); assert.equal(phone.changedBy, "reset");
});

test("the reason a key file changed is remembered", async () => {
  const { mac } = await chosenOlder(); assert.equal(mac.changedBy, "chosen");
  await mac.start(); assert.equal(mac.changedBy, "chosen"); await mac.goBack(P2); await mac.start(); assert.equal(mac.changedBy, "back");
  await mac.unlockPassword(P2); assert.equal(mac.changedBy, null); assert.deepEqual(texts(mac), ["one"]);
});

test("going back, interrupted anywhere, still ends at the right key file", async () => {
  for (const kind of ["before", "after"]) for (let stop = 1; stop < 6; stop++) {
    const { drive, mac } = await chosenOlder(), from = drive.ops; drive.fault = (o, p, n) => (n >= from + stop ? kind : null);
    await mac.goBack(P2).catch(() => {}); drive.fault = () => null;
    if (await mac.start() !== "locked") await mac.putVaultBack().then(() => mac.start());
    if (!await mac.unlockPassword(P2).then(() => true, () => false)) { await mac.goBack(P2); await mac.start(); await mac.unlockPassword(P2); }
    assert.equal(mac.trouble, null, `${kind} ${stop}`); assert.deepEqual(texts(mac), ["one"]);
  }
});

test("both files older: accepting them keeps this device's newer notes to add", async () => {
  const { drive, mac } = await ready(); await add(mac, "one"); await mac.prepareReset(P1, P2); await mac.commitReset(); await add(mac, "two"); await mac.lock();
  drive.restore("vault.json", 0); drive.restore("records.bin", 1); await mac.start(); await mac.useOneDriveVault(); await mac.start(); await mac.unlockPassword(P1);
  assert.equal(mac.trouble.code, "rollback"); assert.equal(mac.canRestoreHere, false); assert.equal(mac.canGoBack, true);
  await mac.resolveRollback("accept-older"); assert.deepEqual(texts(mac), ["one"]); assert.ok(mac.archived);
  await mac.openArchive(P2); assert.deepEqual(texts(mac), ["one", "two"]);
});

test("storage that can't be tidied doesn't stop the vault opening", async () => {
  const { drive, mac } = await ready(), phone = device(drive); await add(mac, "one"); await phone.start(); await phone.unlockPassword(P1); await phone.lock();
  await mac.prepareReset(P1, P2); await mac.commitReset(); await phone.start();
  for (const k of ["set", "remove"]) { const f = phone.disk[k]; phone.disk[k] = async (n, v) => { if (n === "archives") throw new Error("full"); return f(n, v); }; }
  await phone.unlockPassword(P2); assert.deepEqual(texts(phone), ["one"]); await phone.sync(); assert.equal((await add(phone, "two")).sent, true);
});

for (const fresh of [false, true]) test(`a reset after going on with an older key file is never taken for the older one${fresh ? ", also from a new device" : ""}`, async () => {
  const { drive, mac } = await ready(), phone = device(drive); await add(mac, "one");
  for (const [a, b] of [[P1, P2], [P2, P1], [P1, P2]]) await mac.changePassword(a, b);
  await phone.start(); await phone.unlockPassword(P2);
  drive.offline = true; await add(phone, "phone"); await phone.lock(); drive.offline = false; await mac.lock();
  drive.restore("vault.json", 0);
  const k = fresh ? device(drive) : mac; if (await k.start() === "vault-older") { await k.useOneDriveVault(); await k.start(); }
  await k.unlockPassword(P1); await k.prepareReset(P1, P3); await k.commitReset(); await add(k, "two");
  assert.equal(await phone.start(), "locked"); await phone.unlockPassword(P3); assert.equal(phone.trouble, null); assert.deepEqual(texts(phone), ["one", "two"]);
  assert.ok(phone.archived); await phone.openArchive(P2); await k.sync(); assert.deepEqual(texts(k), ["one", "phone", "two"]);
});
