import test from "node:test";
import assert from "node:assert/strict";
import { Kept } from "../js/kept.js";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { saveEntry, deleteEntry } from "../js/entries.js";
import { FakeDrive } from "./fake-drive.mjs";
import { bin, page, start } from "./browser.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", JPG = (n, size = 100) => { const b = new Uint8Array(size).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
const made = []; test.after(async () => { for (const k of made) await k.lock(); });
async function device(drive, { keep = {}, local = memoryLocal(), password = P1 } = {}) {
  const k = new Keeper({ drive, local, refreshWait: 300, keep: keep && { room: async () => Infinity, ...keep } }), d = { k, local, files: {} }; made.push(k);
  if (await k.start() === "new") { await k.prepare(password); await k.finishSetup(); } else await k.unlockPassword(password);
  /** A record for each number; higher numbers have later dates. */
  d.add = async (n, size) => { const f = await k.attach({ name: `${n}.jpg`, bytes: JPG(n, size) }); d.files[n] = f; await k.save((r) => saveEntry(r, { id: `e${n}`, kind: "note", date: `${n}/1/2026`, dateIs: "", title: `T${n}`, labels: [], place: "", person: "", text: "", files: [f], results: [] })); return f; };
  d.kept = async () => { const ids = new Set((await local.keys()).filter((x) => x.startsWith("doc:")).map((x) => x.split(":")[2])); return Object.keys(d.files).filter((n) => ids.has(d.files[n].id)).map(Number); };
  return d;
}
/** A Mac that has the records, and an iPhone that has just opened them. */
async function pair(sizes, keep) {
  const drive = new FakeDrive(), mac = await device(drive, { keep: null }); for (const [n, s] of sizes) await mac.add(n, s);
  const phone = await device(drive, { keep }); phone.files = mac.files; return { drive, mac, phone };
}
const reads = (drive) => { const seen = [], was = drive.fault; drive.fault = (op, p, n) => { if (op === "read" && p.startsWith("files/")) seen.push(p.slice(6, -4)); return was(op, p, n); }; return seen; };

test("kept documents open without a connection, and what is on the device is encrypted", async () => {
  const { drive, phone } = await pair([[1], [2]]); await phone.k.fillKept(); assert.deepEqual(await phone.k.kept.status(), { on: true, count: 2, of: 2, bytes: 200, full: false });
  drive.offline = true; assert.equal((await phone.k.openFile(phone.files[2])).at(-1), 2);
  for (const k of await phone.local.keys()) if (k.startsWith("doc:")) { const b = await phone.local.get(k); assert.ok(b instanceof Uint8Array); assert.equal(String.fromCharCode(...b.slice(0, 4)), "HRV1"); }
  await phone.k.lock(); await assert.rejects(phone.k.openFile(phone.files[2]), (e) => e.code === "locked");
  await phone.k.start(); await phone.k.unlockPassword(P1); assert.equal((await phone.k.openFile(phone.files[1])).at(-1), 1);
});

test("newest first, up to the limit; older ones make room for newer", async () => {
  const { drive, mac, phone } = await pair([[1], [2], [3]], { limit: 250 }), seen = reads(drive); await phone.k.fillKept();
  assert.deepEqual(seen, [phone.files[3].id, phone.files[2].id]); assert.deepEqual(await phone.kept(), [2, 3]); assert.equal((await phone.k.kept.status()).of, 3);
  await mac.add(9); await phone.k.sync(); await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [3, 9]);
  assert.equal((await phone.k.openFile(phone.files[1])).at(-1), 1);   // still there, from OneDrive
});

test("nothing is downloaded twice, and a document just opened or attached here isn't either", async () => {
  const { drive, phone } = await pair([[1], [2]]), seen = reads(drive); await phone.k.openFile(phone.files[1]); await phone.add(5); await phone.k.fillKept(); await phone.k.fillKept(); await phone.k.openFile(phone.files[2]);
  assert.deepEqual(seen.sort(), [phone.files[1].id, phone.files[2].id].sort()); assert.deepEqual(await phone.kept(), [1, 2, 5]);
});

test("a deleted record takes its kept documents along", async () => {
  const { mac, phone } = await pair([[1], [2]]); await phone.k.fillKept(); await mac.k.save((r) => { deleteEntry(r, "e1", { e1: r.items.e1.changed }); }); await phone.k.sync(); await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [2]);
});

test("a damaged copy is fetched again", async () => {
  const { phone } = await pair([[1]]); await phone.k.fillKept(); const [key] = (await phone.local.keys()).filter((x) => x.startsWith("doc:")), b = await phone.local.get(key), good = b.slice(); b[40] ^= 1; await phone.local.set(key, b);
  assert.equal((await phone.k.openFile(phone.files[1])).at(-1), 1); assert.deepEqual(await phone.local.get(key), good);
});

test("no space: keeps what fits, gives some back for the records, and never stops the app", async () => {
  const local = memoryLocal(), set = local.set; let left = 3; local.set = async (k, v) => { if (k.startsWith("doc:") && left-- <= 0) throw new DOMException("full", "QuotaExceededError"); return set(k, v); };
  const drive = new FakeDrive(), mac = await device(drive, { keep: null }); for (const n of [1, 2, 3, 4, 5]) await mac.add(n); const phone = await device(drive, { local, keep: { spare: 100 } }); phone.files = mac.files;
  await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [4, 5]); assert.equal((await phone.k.kept.status()).full, true);
  assert.equal((await phone.k.openFile(phone.files[1])).at(-1), 1); await phone.k.save((r) => { r.items.e1.title = "x"; }); const seen = reads(drive); await phone.k.fillKept(); assert.deepEqual(seen, []);
});

test("leaves room on a nearly full iPhone", async () => { const { phone } = await pair([[1], [2], [3]], { room: async () => 150, spare: 0 }); await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [3]); });

test("after a password reset the old copies go, and new ones come", async () => {
  const { drive, mac, phone } = await pair([[1], [2]]); await phone.k.fillKept(); const old = (await phone.local.keys()).filter((x) => x.startsWith("doc:"));
  await mac.k.prepareReset(P1, P2); await mac.k.commitReset(); await phone.k.lock(); await phone.k.start(); await phone.k.unlockPassword(P2); await phone.k.fillKept();
  const now = (await phone.local.keys()).filter((x) => x.startsWith("doc:")); assert.equal(now.length, 2); assert.ok(old.every((x) => !now.includes(x))); drive.offline = true; assert.equal((await phone.k.openFile(phone.files[1])).at(-1), 1);
});

test("the switch removes them and stays off; removing the device's data leaves nothing", async () => {
  const { phone } = await pair([[1], [2]]); await phone.k.fillKept(); await phone.k.kept.turn(false); assert.deepEqual(await phone.kept(), []); await phone.k.fillKept(); await phone.k.openFile(phone.files[1]); assert.deepEqual(await phone.kept(), []); assert.equal((await phone.k.kept.status()).on, false);
  await phone.k.kept.turn(true); await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [1, 2]); await phone.k.forgetDevice(); assert.deepEqual(await phone.local.keys(), []);
});

test("locking, switching off and removing the data stop a download, and it doesn't arrive afterwards", async () => {
  for (const stop of [(k) => k.lock(), (k) => k.kept.turn(false), (k) => k.forgetDevice()]) {
    const { drive, phone } = await pair([[1], [2], [3]]); let go; drive.hold = new Promise((ok) => { go = ok; }); const p = phone.k.fillKept(); await new Promise((r) => setTimeout(r, 20)); const s = stop(phone.k); go(); drive.hold = null; await s; await p; await new Promise((r) => setTimeout(r, 20)); assert.deepEqual(await phone.kept(), []);
  }
});

test("without a connection it stops quietly and goes on the next time", async () => {
  const { drive, phone } = await pair([[1], [2]]); drive.offline = true; await phone.k.fillKept(); assert.deepEqual(await phone.kept(), []); drive.offline = false; await phone.k.fillKept(); assert.deepEqual(await phone.kept(), [1, 2]);
});

test("the Mac app and other computers keep none", async () => { const d = await device(new FakeDrive(), { keep: null }); await d.add(1); await d.k.fillKept(); await d.k.openFile(d.files[1]); assert.equal(d.k.kept, null); assert.deepEqual(await d.kept(), []); });

test("Kept documents on the screens", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  const phone = `Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)'});`;
  await Promise.all([
    t.test("Settings says how many are kept, and the switch removes them after asking nothing", async (t) => {
      const js = await page(t, "/?demo=records", phone);
      const r = await js("await until(async()=>true); const line=()=>document.querySelector('.kept')?.textContent||''; go('Settings'); await until(()=>/^2 documents kept/.test(line())); const o=[line()]; document.querySelector('.kept input').click(); await until(()=>/fetched/.test(line())); o.push((await demo.local.keys()).filter(k=>k.startsWith('doc:')).length, document.querySelector('.kept input').checked); document.querySelector('.kept input').click(); await until(()=>/^2 documents kept/.test(line())); return o");
      assert.match(r[0], /^2 documents kept on this iPhone, \d+ KB/); assert.deepEqual(r.slice(1), [0, false]);
    }),
    t.test("a document opens in its record without a signal", async (t) => {
      const js = await page(t, "/?demo=records", phone);
      assert.equal(await js("await until(()=>demo.keeper.kept); await w(600); demo.drive.offline=true; go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); await until(()=>document.querySelector('.doc canvas')?.dataset.drawn); return true"), true);
    }),
    t.test("a computer has no such line", async (t) => { const js = await page(t); assert.equal(await js("go('Settings'); await until(()=>h()==='Settings'); return !!document.querySelector('.kept')"), false); }),
  ]);
});
