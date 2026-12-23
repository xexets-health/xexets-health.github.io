import test from "node:test";
import assert from "node:assert/strict";
import { Scanner } from "../js/scanning.js";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { saveEntry, deleteEntry, items } from "../js/entries.js";
import { filesIn } from "../js/files.js";
import { ReadError } from "../js/reading.js";
import { FakeDrive } from "./fake-drive.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", JPG = (n) => Uint8Array.from([0xff, 0xd8, 0xff, n]);
const until = async (f, what = "waited too long") => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(what); };
const paper = (text) => ({ v: 1, reader: "vision", sure: false, pages: [{ w: 10, h: 10, turn: 0, lines: [[{ t: text, x: 0, y: 0, w: 1, h: 0.1, c: 90 }]] }] });
const made = [];
test.after(async () => { for (const k of made) await k.leave(); });

/** A device with a scanner whose reader says what the last byte of a photo is. hold(): the next readings wait until go(). */
async function device(drive, { password = P1, ...extra } = {}) {
  const local = memoryLocal(), k = new Keeper({ drive, local, refreshWait: 300, ...extra }), log = [], d = { k, log, local, fail: () => null }; let wait = null; made.push(k);
  if (await k.start() === "new") { await k.prepare(password); await k.finishSetup(); } else await k.unlockPassword(password);
  d.hold = () => { let go; wait = new Promise((ok) => { go = ok; }); d.go = () => { wait = null; go(); }; };
  d.s = new Scanner({ keeper: k, read: async (bytes, file) => { const n = bytes.at(-1); log.push(n); await wait; const e = d.fail(n); if (e) throw e; return paper(`word${n}`); } });
  /** One record for each number, the last one the newest. */
  d.add = async (...ns) => { for (const n of ns) { const f = await k.attach({ name: `${n}.jpg`, bytes: JPG(n) }); await k.save((r) => saveEntry(r, { id: `e${n}`, kind: "note", date: `${n}/1/2026`, dateIs: "", title: `T${n}`, labels: [], place: "", person: "", text: "", files: [f], results: [] })); } };
  d.texts = () => items(k.records, "text").filter((t) => t.state === "scanned").map((t) => t.text).sort();
  d.idle = () => until(() => !d.s.busy, "the scanner should have finished");
  return d;
}
/** What another device sees in OneDrive now. */
async function seen(drive, password = P1) { const d = await device(drive, { password }); const t = d.texts(); return { t, d }; }

test("scans whatever needs it, newest first, and keeps the lines for later", async () => {
  const d = await device(new FakeDrive()); await d.add(1, 2, 3); d.s.check(); assert.equal(d.s.busy, true); await d.idle();
  assert.deepEqual(d.log, [3, 2, 1]); assert.deepEqual(d.texts(), ["word1", "word2", "word3"]);
  const t = items(d.k.records, "text")[0], [x] = t.readings; assert.equal(x.file, t.id.slice(5)); assert.ok(filesIn(d.k.records).includes(x.id));   // so tidying never removes it
  assert.equal((await d.k.openReading(x)).reader, "vision");
  d.s.check(); assert.equal(d.s.busy, false); assert.equal(d.log.length, 3);
});

test("says how far it is, and takes in new pictures from another device without starting again", async () => {
  const drive = new FakeDrive(), d = await device(drive), phone = await device(drive); await d.add(1, 2); await phone.k.sync();
  d.hold(); d.s.check(); await until(() => d.log.length === 1); assert.deepEqual([d.s.at, d.s.of], [1, 2]);
  await phone.add(5); await d.k.sync(); d.s.check(); assert.equal(d.s.of, 3); d.go(); await d.idle();
  assert.deepEqual(d.log, [2, 5, 1]);
});

test("pausing stops it, also in the middle of a file; carrying on takes that one again", async () => {
  const d = await device(new FakeDrive()); await d.add(1, 2); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  d.s.pause(); d.go(); await d.idle(); assert.deepEqual(d.texts(), []); d.s.check(); assert.equal(d.s.busy, false); assert.equal(d.s.paused, true);
  d.s.resume(); await d.idle(); assert.deepEqual(d.texts(), ["word1", "word2"]);
});

test("a file that can't be read is marked and never tried again; one that failed this time waits for the next time", async () => {
  const d = await device(new FakeDrive()); await d.add(1, 2, 3); d.fail = (n) => (n === 2 ? new ReadError("damaged") : n === 3 ? new ReadError("this time", true) : null);
  d.s.check(); await d.idle(); assert.deepEqual(d.log, [3, 2, 1]); assert.deepEqual(d.texts(), ["word1"]); assert.equal(items(d.k.records, "text").find((t) => t.entry === "e2").state, "failed");
  d.s.check(); assert.equal(d.s.busy, false); assert.equal(d.s.stuck, 1); d.fail = () => null; d.s.retry(); await d.idle(); assert.deepEqual(d.texts(), ["word1", "word3"]);
});

test("a record deleted meanwhile gets no text", async () => {
  const d = await device(new FakeDrive()); await d.add(1); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  await d.k.save((r) => { deleteEntry(r, "e1", r.items.e1.changed ? { e1: r.items.e1.changed } : {}); }); d.go(); await d.idle(); assert.equal(items(d.k.records, "text").length, 0);
});

test("without a connection it stops, and goes on at the next sync", async () => {
  const drive = new FakeDrive(), d = await device(drive); await d.add(1, 2); drive.offline = true; d.s.check(); await d.idle(); assert.equal(d.s.offline, true); assert.deepEqual(d.log, []);
  drive.offline = false; await d.k.sync(); d.s.check(); assert.equal(d.s.offline, false); await d.idle(); assert.equal(d.texts().length, 2);
});

test("two Macs scanning the same picture end with one text, and no second version", async () => {
  const drive = new FakeDrive(), a = await device(drive); await a.add(1); const b = await device(drive); a.hold(); b.hold(); a.s.check(); b.s.check(); await until(() => a.log.length && b.log.length);
  a.go(); b.go(); await a.idle(); await b.idle(); const { t, d } = await seen(drive); assert.deepEqual(t, ["word1"]); assert.ok(!Object.values(d.k.records.items).some((i) => i.conflictOf));
});

test("locking hides the records at once; what was waiting is finished with a key of its own, which is then wiped", async () => {
  const drive = new FakeDrive(); let last = null; const d = await device(drive, { onStandIn: (s) => { last = s; } }); await d.add(1, 2, 3); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  const key = d.k.session.master; await d.k.lock(); assert.equal(d.k.records, null); assert.equal(d.k.unlocked, false); assert.ok(key.every((b) => b === 0)); assert.equal(d.s.busy, true); assert.equal(last.open, true);
  d.go(); await d.idle(); assert.equal(last.open, false); assert.ok(last.wiped); assert.deepEqual(d.log, [3, 2, 1]); assert.deepEqual((await seen(drive)).t, ["word1", "word2", "word3"]);
});

test("locking with nothing to scan, or while paused, leaves no key behind", async () => {
  let n = 0; const d = await device(new FakeDrive(), { onStandIn: () => { n++; } }); await d.k.lock(); await d.k.start(); await d.k.unlockPassword(P1);
  await d.add(1); d.s.pause(); d.s.check(); await d.k.lock(); assert.equal(n, 0); assert.equal(d.s.busy, false);
});

test("sleep and quitting wipe that key at once", async () => {
  const drive = new FakeDrive(); let last = null; const d = await device(drive, { onStandIn: (s) => { last = s; } }); await d.add(1, 2); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  await d.k.lock(); assert.equal(last.open, true); await d.k.leave(); assert.equal(last.open, false); assert.ok(last.wiped); d.go(); await d.idle(); assert.deepEqual((await seen(drive)).t, []);
  // Straight from being unlocked, too.
  await d.k.start(); await d.k.unlockPassword(P1); d.hold(); d.s.check(); await until(() => d.log.length > 1); await d.k.leave(); assert.ok(last.wiped); d.go(); await d.idle(); assert.equal(d.k.unlocked, false); assert.deepEqual((await seen(drive)).t, []);
});

test("ten minutes after locking it gives up", async () => {
  const drive = new FakeDrive(); let last = null, t = 1e6; const d = await device(drive, { now: () => t, onStandIn: (s) => { last = s; } }); await d.add(1, 2); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  await d.k.lock(); t += 9 * 60000; assert.equal(last.open, true); t += 61000; assert.equal(last.open, false); d.go(); await d.idle(); assert.ok(last.wiped); assert.equal(d.log.length, 1); assert.deepEqual((await seen(drive)).t, []);
});

test("unlocking again takes over from it, and nothing is lost", async () => {
  const drive = new FakeDrive(); let last = null; const d = await device(drive, { onStandIn: (s) => { last = s; } }); await d.add(1, 2, 3); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  await d.k.lock(); await d.k.start(); await d.k.unlockPassword(P1); assert.ok(last.wiped); d.s.check(); await d.k.save((r) => { r.items.e1.title = "Changed"; r.items.e1.changed = new Date().toISOString(); }); d.go(); await until(() => d.texts().length === 3 && !d.s.busy);
  const { t, d: other } = await seen(drive); assert.equal(t.length, 3); assert.equal(other.k.records.items.e1.title, "Changed"); assert.equal(d.k.unsent, false);
});

test("a password reset on another device meanwhile: what was read is thrown away", async () => {
  const drive = new FakeDrive(), d = await device(drive); await d.add(1); const other = await device(drive); d.hold(); d.s.check(); await until(() => d.log.length === 1); await d.k.lock();
  await other.k.prepareReset(P1, P2); await other.k.commitReset(); d.go(); await d.idle(); const r = await seen(drive, P2); assert.deepEqual(r.t, []);
  r.d.s.check(); await r.d.idle(); assert.deepEqual(r.d.texts(), ["word1"]);
});

test("changes the user couldn't send before locking are still there afterwards", async () => {
  const drive = new FakeDrive(), d = await device(drive); await d.add(1); d.hold(); d.s.check(); await until(() => d.log.length === 1);
  drive.fault = (op, p) => (op === "write" && p === "records.bin" ? "before" : null); await d.k.save((r) => { r.items.e1.title = "Unsent"; r.items.e1.changed = new Date().toISOString(); }); assert.equal(d.k.unsent, true); await d.k.lock(); drive.fault = () => null;
  d.go(); await d.idle(); await d.k.start(); await d.k.unlockPassword(P1); assert.equal(d.k.records.items.e1.title, "Unsent"); assert.deepEqual(d.texts(), ["word1"]);
});

test("forgetting this device leaves nothing behind, even while it is finishing", async () => {
  const drive = new FakeDrive(), d = await device(drive); await d.add(1, 2); d.hold(); d.s.check(); await until(() => d.log.length === 1); await d.k.lock(); await d.k.forgetDevice(); d.go(); await d.idle(); await new Promise((r) => setTimeout(r, 50)); assert.equal(d.local.values().length, 0);
});
