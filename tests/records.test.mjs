import test from "node:test";
import assert from "node:assert/strict";
import { RecordStore, RecordsError, putItem, deleteItem, setUpVault } from "../js/records.js";
import { createVault, startReset, previousMasters, unlockWithPassword, readVault, writeVault } from "../js/vault.js";
import { memoryLocal } from "../js/local.js";
import { seal, open, keyId, VaultError } from "../js/crypto.js";
import { FakeDrive } from "./fake-drive.mjs";

const DAY = 86400000, P = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk";
const V = await createVault({ password: P });
const fails = (p, code) => assert.rejects(p, (e) => (e instanceof RecordsError || e instanceof VaultError) && e.code === code);
const texts = (s) => Object.values((s.records || s).items).filter((i) => !i.deleted).map((i) => i.text).sort();

async function world({ setup = true } = {}) {
  const w = { t: Date.parse("2026-01-01T09:00:00Z") };
  w.now = () => w.t; w.drive = new FakeDrive(w.now);
  if (setup) await setUpVault({ drive: w.drive, vault: V.vault, master: V.master });
  w.device = (local = memoryLocal(), v = V, olds = []) => Object.assign(new RecordStore({ drive: w.drive, local, master: v.master, vaultId: V.vault.vaultId, olds, now: w.now }), { disk: local });
  w.add = (s, text) => s.save((r) => { putItem(r, { type: "note", text }, new Date(w.t += 1000).toISOString()); });
  w.edit = (s, from, text) => s.save((r) => { const i = Object.values(r.items).find((x) => x.text === from); putItem(r, { ...i, text }, new Date(w.t += 1000).toISOString()); });
  return w;
}
const loaded = async (s) => { await s.load(); return s; };

test("saves encrypted, and another device reads it", async () => {
  const w = await world(), a = await loaded(w.device());
  const r = await w.add(a, "Emoglobina 14,2");
  assert.equal(r.sent, true);
  assert.deepEqual(texts(await loaded(w.device())), ["Emoglobina 14,2"]);
  for (const { bytes } of w.drive.files.values()) assert.ok(!Buffer.from(bytes).includes("Emoglobina"));
});

test("two devices saving at once keep both changes", async () => {
  const w = await world(), a = await loaded(w.device()), b = await loaded(w.device());
  await Promise.all([w.add(a, "A"), w.add(b, "B")]);
  await a.load(); await b.load();
  assert.deepEqual([texts(a), texts(b)], [["A", "B"], ["A", "B"]]);
});

test("quick saves on one device don't trip over each other", async () => {
  const w = await world(), a = await loaded(w.device());
  await Promise.all(["1", "2", "3", "4"].map((t) => w.add(a, t)));
  assert.deepEqual(texts(await loaded(w.device())), ["1", "2", "3", "4"]);
});

test("same note edited on both before syncing: both versions kept", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "note"); const b = await loaded(w.device());
  await w.edit(a, "note", "from Mac"); const r = await w.edit(b, "note", "from iPhone");
  assert.equal(r.conflicts.length, 1);
  assert.deepEqual(texts(await loaded(w.device())), ["from Mac", "from iPhone"]);
});

test("offline: kept encrypted on the device, survives a restart, sent later", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "before");
  w.drive.offline = true;
  const r = await w.add(a, "written offline");
  assert.deepEqual([r.sent, r.problem], [false, "unconfirmed"]);
  for (const v of a.disk.values()) if (v instanceof Uint8Array) assert.ok(!Buffer.from(v).includes("written offline"));
  const again = w.device(a.disk);
  assert.equal((await again.load()).source, "device");
  assert.deepEqual(texts(again), ["before", "written offline"]);
  assert.equal(again.unsent, true);
  w.drive.offline = false;
  const other = await loaded(w.device()); await w.add(other, "meanwhile");
  await again.load();
  assert.equal(again.unsent, false);
  assert.deepEqual(texts(await loaded(w.device())), ["before", "meanwhile", "written offline"]);
});

test("a save whose reply is lost isn't duplicated or lost", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "note");
  w.drive.fault = (op, p) => (op === "write" && p === "records.bin" ? "after" : null);
  await w.edit(a, "note", "edited");
  w.drive.fault = () => null;
  const again = await loaded(w.device(a.disk));
  assert.deepEqual([texts(again), again.unsent], [["edited"], false]);
});

test("offline with nothing stored on this device is an error, not an empty vault", async () => {
  const w = await world(); w.drive.offline = true;
  await assert.rejects(w.device().load(), (e) => e.code === "offline");
});

test("records file missing: said so, nothing written, and this device's copy can go back", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "note");
  await w.drive.remove("records.bin");
  await fails(w.device().load(), "missing");
  await fails(a.load(), "missing");
  assert.equal(w.drive.files.has("records.bin"), false);
  await a.restoreMissing();
  assert.deepEqual(texts(await loaded(w.device())), ["note"]);
});

test("saving while the records file is missing keeps the change and reports it", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "one");
  await w.drive.remove("records.bin");
  const r = await w.add(a, "two");
  assert.deepEqual([r.sent, r.problem], [false, "missing"]);
  await a.restoreMissing();
  assert.deepEqual(texts(await loaded(w.device())), ["one", "two"]);
});

test("OneDrive restores an older copy: warned, nothing changed", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "one"); await w.add(a, "two");
  w.drive.restore("records.bin", 1);
  const etag = w.drive.files.get("records.bin").etag;
  await assert.rejects(a.load(), (e) => e.code === "rollback" && e.device.items === 2 && e.onedrive.items === 1);
  assert.equal(w.drive.files.get("records.bin").etag, etag);
});

test("rollback, keep the newer copy: later additions from the older one are kept too", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "one"); await w.add(a, "two");
  w.drive.restore("records.bin", 1);
  await w.add(await loaded(w.device()), "added after the restore");
  await fails(a.load(), "rollback");   // even though the revision number has caught up
  await a.resolveRollback("keep-newer");
  assert.deepEqual(texts(await loaded(w.device())), ["added after the restore", "one", "two"]);
});

test("rollback, keep the newer copy", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "one"); await w.add(a, "two"); w.drive.restore("records.bin", 1);
  await fails(a.load(), "rollback");
  await a.resolveRollback("keep-newer");
  assert.deepEqual(texts(await loaded(w.device())), ["one", "two"]);
  await a.load();
});

test("rollback, accept the older copy: the newer one is kept as a backup", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "one"); const other = await loaded(w.device()); await w.add(a, "two"); await other.load();
  w.drive.restore("records.bin", 1);
  await fails(a.load(), "rollback");
  const before = (await a.listBackups()).length;
  await a.resolveRollback("accept-older");
  assert.deepEqual(texts(a), ["one"]);
  await other.load();
  assert.deepEqual(texts(other), ["one"], "other devices follow without another warning");
  const backups = await a.listBackups();
  assert.equal(backups.length, before + 1);
  const kept = await Promise.all(backups.map(async (b) => texts(await a.openBackup(b.name))));
  assert.ok(kept.some((k) => k.join() === "one,two"));
});

test("a newer app's records are refused, not rewritten", async () => {
  const w = await world(), f = w.drive.files.get("records.bin");
  await w.drive.write("records.bin", await seal(V.master, "records", "main", new TextEncoder().encode('{"format":2,"revision":9,"items":{}}')), f.etag);
  const etag = w.drive.files.get("records.bin").etag;
  await fails(w.device().load(), "newer-format");
  assert.equal(w.drive.files.get("records.bin").etag, etag);
});

test("damaged records are an error, not an empty vault", async () => {
  const w = await world(), f = w.drive.files.get("records.bin"), b = f.bytes.slice(); b[b.length - 1] ^= 1;
  await w.drive.write("records.bin", b, f.etag);
  await fails(w.device().load(), "auth");
});

test("setup interrupted at any point can be done again", async () => {
  for (let stop = 1; stop < 12; stop++) for (const kind of ["before", "after"]) {
    const w = await world({ setup: false });
    w.drive.fault = (o, p, n) => (n === stop ? kind : null);
    const first = await setUpVault({ drive: w.drive, vault: V.vault, master: V.master }).then(() => true, () => false);
    w.drive.fault = () => null;
    let v = V;
    if (!w.drive.files.has("vault.json")) { assert.equal(first, false); v = await createVault({ password: P2 }); await setUpVault({ drive: w.drive, vault: v.vault, master: v.master }); }
    assert.equal(readVault(w.drive.files.get("vault.json").bytes).keyId, v.vault.keyId);
    const s = w.device(memoryLocal(), v); await s.load(); await w.add(s, "works");
    if (stop > 6) break;
  }
});

test("setup never replaces an existing vault, or records whose key file is missing", async () => {
  const w = await world(), a = await loaded(w.device()); for (const t of ["one", "two", "three"]) await w.add(a, t);
  const v2 = await createVault({ password: P2 }), before = w.drive.files.get("records.bin").etag;
  await fails(setUpVault({ drive: w.drive, vault: v2.vault, master: v2.master }), "exists");
  await w.drive.remove("vault.json");
  await fails(setUpVault({ drive: w.drive, vault: v2.vault, master: v2.master }), "leftover");
  assert.equal(w.drive.files.get("records.bin").etag, before);
});

test("weekly backups: one a week, 12 kept", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "first");
  for (let i = 0; i < 30; i++) { w.t += DAY; await w.add(a, `day ${i}`); }
  const n = (await a.listBackups()).length;
  assert.ok(n >= 4 && n <= 5, `${n} after a month`);
  for (let i = 0; i < 20; i++) { w.t += 8 * DAY; await w.add(a, `week ${i}`); }
  const names = (await a.listBackups()).map((b) => b.name);
  assert.equal(names.length, 12);
  assert.ok(texts(await a.openBackup(names[0])).includes("first"));
});

test("a failed backup neither blocks the save nor removes an older one", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "first");
  for (let i = 0; i < 13; i++) { w.t += 8 * DAY; await w.add(a, `w${i}`); }
  const before = (await a.listBackups()).map((b) => b.name);
  w.drive.fault = (op, p) => (op === "read" && p.startsWith("backups/") ? "before" : null);   // can't verify the new one
  w.t += 8 * DAY;
  assert.equal((await w.add(a, "saved anyway")).sent, true);
  w.drive.fault = () => null;
  const after = (await a.listBackups()).map((b) => b.name);
  assert.ok(before.every((n) => after.includes(n)));
});

test("restoring a backup keeps what it replaces", async () => {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "old"); w.t += 8 * DAY; await w.add(a, "new");
  const [b] = await a.listBackups();
  await a.restoreBackup(b.name);
  assert.deepEqual(texts(await loaded(w.device())), ["old"]);
  const all = await Promise.all((await a.listBackups()).map(async (x) => texts(await a.openBackup(x.name)).join()));
  assert.ok(all.includes("new,old"));
});

// ------------------------------------------------------------------ exposed password
async function resetWorld() {
  const w = await world(), a = await loaded(w.device());
  await w.add(a, "one"); w.t += 8 * DAY; await w.add(a, "two");
  await w.drive.write("files/aa.bin", await seal(V.master, "files", "aa", new Uint8Array([1, 2, 3])));
  const r = await startReset(V.vault, V.master, P2);
  await w.drive.write("vault.json", writeVault(r.vault), w.drive.files.get("vault.json").etag);
  w.open = async () => {   // what any device does with the new password
    const vault = readVault((await w.drive.read("vault.json")).bytes), master = await unlockWithPassword(vault, P2);
    return w.device(memoryLocal(), { master }, await previousMasters(vault, master));
  };
  w.r = r; w.old = a;
  return w;
}

test("reset re-encrypts everything, then drops the old key", async () => {
  const w = await resetWorld(), s = await w.open(), seen = [];
  await s.load(); await s.continueReset((n, of) => seen.push([n, of]));
  const id = await keyId(w.r.master);
  for (const [p, f] of w.drive.files) if (p !== "vault.json") assert.equal(Buffer.from(f.bytes.slice(4, 8)).toString("hex"), id, p);
  assert.deepEqual(readVault(w.drive.files.get("vault.json").bytes).previous, []);
  assert.deepEqual(await open(w.r.master, "files", "aa", w.drive.files.get("files/aa.bin").bytes), new Uint8Array([1, 2, 3]));
  assert.deepEqual(texts(await loaded(await w.open())), ["one", "two"]);
  assert.deepEqual(seen.at(-1)[0], seen.at(-1)[1]);
});

test("reset interrupted after any step: everything still opens, and it can finish", async () => {
  for (let stop = 1; ; stop++) for (const kind of ["before", "after"]) {
    const w = await resetWorld(), start = w.drive.ops;
    w.drive.fault = (o, p, n) => (n >= start + stop ? kind : null);
    const done = await (async () => { const s = await w.open(); await s.load(); await s.continueReset(); return !s.unsent; })().catch(() => false);
    w.drive.fault = () => null;
    const s = await w.open(); await s.load();
    assert.deepEqual(texts(s), ["one", "two"], `stopped ${kind} step ${stop}`);
    await s.continueReset();
    assert.deepEqual(readVault(w.drive.files.get("vault.json").bytes).previous, []);
    assert.deepEqual(await open(w.r.master, "files", "aa", w.drive.files.get("files/aa.bin").bytes), new Uint8Array([1, 2, 3]));
    if (done && kind === "after") return;
    assert.ok(stop < 60, "ends");
  }
});

test("a device still using the old key can't overwrite after a reset", async () => {
  const w = await resetWorld(), s = await w.open(); await s.load(); await s.continueReset();
  const r = await w.add(w.old, "from the old device");
  assert.deepEqual([r.sent, r.problem], [false, "key"]);
  assert.deepEqual(texts(await loaded(await w.open())), ["one", "two"]);
});

test("locking during a save: it finishes with the right key, then the store is unusable", async () => {
  const w = await world(), key = V.master.slice(), a = new RecordStore({ drive: w.drive, local: memoryLocal(), master: key, vaultId: V.vault.vaultId, now: w.now });
  await a.load();
  const saving = w.add(a, "just in time");
  key.fill(0); await a.close();
  assert.equal((await saving).sent, true);
  assert.deepEqual(texts(await loaded(w.device())), ["just in time"]);
  assert.equal(a.records, null);
  await assert.rejects(w.add(a, "too late"));
});

// ------------------------------------------------------------------ found by the independent review
test("a change is on this device before any slow request ends", async () => {
  const w = await world(), a = await loaded(w.device()); let go; w.drive.hold = new Promise((r) => { go = r; });
  const syncing = a.load(), saving = w.add(a, "typed during a slow sync");
  await new Promise((r) => setTimeout(r, 30)); a.close();
  const b = w.device(a.disk); w.drive.hold = null; w.drive.offline = true; await b.load();
  assert.deepEqual(texts(b), ["typed during a slow sync"]);
  go(); await Promise.allSettled([syncing, saving]);
});

test("a change made while another is being sent is sent too", async () => {
  const w = await world(), a = await loaded(w.device()); let go; w.drive.hold = new Promise((r) => { go = r; });
  const one = w.add(a, "1"); await new Promise((r) => setTimeout(r, 20)); const two = w.add(a, "2"); w.drive.hold = null; go();
  assert.deepEqual([(await one).sent, (await two).sent], [true, true]); assert.equal(a.unsent, false);
  assert.deepEqual(texts(await loaded(w.device())), ["1", "2"]);
});

test("a save that is neither sent nor kept is an error", async () => {
  const w = await world(), a = await loaded(w.device()); a.retired = true; w.drive.offline = true;
  await assert.rejects(w.add(a, "nowhere"));
});

test("choosing the older copy without a connection changes nothing", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "one"); await w.add(a, "two"); w.drive.restore("records.bin", 1);
  await fails(a.load(), "rollback");
  w.drive.fault = (o, p) => (o === "write" && p === "records.bin" ? "before" : null);
  await assert.rejects(a.resolveRollback("accept-older")); assert.deepEqual(texts(a), ["one", "two"]);
  w.drive.fault = () => null; await a.resolveRollback("keep-newer"); assert.deepEqual(texts(await loaded(w.device())), ["one", "two"]);
});

test("a records file this key can't open is set aside before this device's copy replaces it", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "one");
  const other = await seal(new Uint8Array(32).fill(4), "records", "main", new Uint8Array([1])), f = w.drive.files.get("records.bin"); await w.drive.write("records.bin", other, f.etag);
  await fails(a.load(), "key"); await a.restoreMissing();
  assert.deepEqual(texts(await loaded(w.device())), ["one"]);
  assert.ok([...w.drive.files].some(([p, x]) => p.startsWith("aside/") && Buffer.compare(Buffer.from(x.bytes), Buffer.from(other)) === 0));
});

test("backups keep the date they were made, even after a reset", async () => {
  const w = await resetWorld(), made = (await w.old.listBackups()).map((b) => b.made); w.t += 30 * DAY;
  const s = await w.open(); await s.load(); await s.continueReset();
  assert.deepEqual((await s.listBackups()).map((b) => b.made).slice(0, made.length), made); assert.ok(Date.parse(made[0]) < w.t - 29 * DAY);
});

test("setup stops when only backups are left, and starting again keeps them", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "one"); w.t += 8 * DAY; await w.add(a, "two");
  await w.drive.remove("records.bin"); await w.drive.remove("vault.json");
  const v2 = await createVault({ password: P2 });
  await fails(setUpVault({ drive: w.drive, vault: v2.vault, master: v2.master }), "leftover");
  await setUpVault({ drive: w.drive, vault: v2.vault, master: v2.master, setAside: true });
  assert.equal((await w.drive.list("backups")).length, 0); assert.ok((await w.drive.list("aside")).length >= 1);
});

// ------------------------------------------------------------------ found by the recheck
const lose = (w) => { w.drive.fault = (op, p) => (op === "write" && p === "records.bin" ? "after" : null); };
const remove = (w, s, text) => s.save((r) => { deleteItem(r, Object.values(r.items).find((i) => i.text === text).id, new Date(w.t += 1000).toISOString()); });

test("a note whose save lost its reply stays deleted, even after a restart", async () => {
  for (const restart of [false, true]) {
    const w = await world(), a = await loaded(w.device()); lose(w); await w.add(a, "gone"); w.drive.fault = () => null;
    const b = restart ? w.device(a.disk) : a; if (restart) { w.drive.offline = true; await b.load(); w.drive.offline = false; }
    await remove(w, b, "gone"); await b.load(); assert.deepEqual(texts(await loaded(w.device())), []);
  }
});

test("editing twice around a lost reply isn't a conflict", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "v1"); lose(w); await w.edit(a, "v1", "v2"); w.drive.fault = () => null;
  await w.edit(a, "v2", "v3"); assert.deepEqual(texts(await loaded(w.device())), ["v3"]);
});

test("a real edit elsewhere still beats a deletion after a lost reply", async () => {
  const w = await world(), a = await loaded(w.device()); lose(w); await w.add(a, "v1"); w.drive.fault = () => null;
  await w.edit(await loaded(w.device()), "v1", "edited elsewhere"); await remove(w, a, "v1"); await a.load();
  assert.deepEqual(texts(await loaded(w.device())), ["edited elsewhere"]);
});

test("saving during a repair is refused, not dropped", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "one"); await w.drive.remove("records.bin");
  let go; w.drive.hold = new Promise((r) => { go = r; }); const fixing = a.restoreMissing(); await new Promise((r) => setTimeout(r, 10));
  await assert.rejects(w.add(a, "two")); w.drive.hold = null; go(); await fixing; await w.add(a, "three"); assert.deepEqual(texts(await loaded(w.device())), ["one", "three"]);
});

test("a backup dated in the future doesn't stop weekly backups", async () => {
  const w = await world(), a = await loaded(w.device()); await w.add(a, "0"); const t = w.t; w.t += 3650 * DAY; await w.add(a, "future"); w.t = t;
  for (let i = 0; i < 5; i++) { w.t += 8 * DAY; await w.add(a, `${i}`); }
  assert.ok((await a.listBackups()).filter((b) => Date.parse(b.made) <= w.t).length >= 5);
});

test("a deleted note stays deleted however many sends failed after the one that arrived", async () => {
  const w = await world(), a = await loaded(w.device()); lose(w); await w.add(a, "gone");
  w.drive.offline = true; for (let i = 0; i < 6; i++) await w.add(a, `offline ${i}`); await remove(w, a, "gone");
  w.drive.offline = false; w.drive.fault = () => null; await a.load();
  const t = texts(await loaded(w.device())); assert.equal(t.includes("gone"), false); assert.equal(t.length, 6);
});

test("many saves without a connection don't bloat this device's copy", async () => {
  const w = await world(), a = await loaded(w.device()); w.drive.offline = true;
  for (let i = 0; i < 60; i++) await w.add(a, "x".repeat(1000));
  assert.ok((await a.disk.get("device")).length < 400000, `${(await a.disk.get("device")).length} bytes`);
});
