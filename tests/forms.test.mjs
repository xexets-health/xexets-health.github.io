// Unfinished forms and attachments, through locking, restarts and password resets.
import test from "node:test";
import assert from "node:assert/strict";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem } from "../js/records.js";
import { fileKind, LIMIT } from "../js/files.js";
import { saveEntry, openDraft, isSaved, entries, resultsOf } from "../js/entries.js";
import { FakeDrive } from "./fake-drive.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", DAY = 86400000, code = (c) => (e) => e.code === c, open = new Set(), text = new TextEncoder();
const device = (drive, local = memoryLocal(), more = {}) => { const k = new Keeper({ drive, local, refreshWait: 50, passkeys: {}, ...more }); k.disk = local; open.add(k); return k; };
test.after(async () => { for (const k of open) await k.lock(); });
async function ready() { const w = { t: Date.UTC(2026, 0, 1) }, drive = new FakeDrive(() => w.t), mac = device(drive, memoryLocal(), { now: () => w.t }); await mac.start(); await mac.prepare(P1); await mac.finishSetup(); return Object.assign(w, { drive, mac }); }
async function phone(drive) { const k = device(drive); await k.start(); await k.unlockPassword(P1); return k; }
const pdf = (size = 5000, fill = 7) => { const b = new Uint8Array(size).fill(fill); b.set(text.encode("%PDF-1.7\n")); return b; };
const draft = (more = {}) => ({ form: "entry", id: "e1", kind: "lab", date: "3/2/2024", title: "Segreto", labels: ["knee"], place: "", person: "", text: "", files: [], seen: {}, results: Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, name: `Test ${i}`, raw: `${i},5`, unit: "", range: "", note: "", own: true })), ...more });
const leak = (map, words) => { for (const [k, v] of map) { const b = v?.bytes || v, s = `${k} ${b instanceof Uint8Array ? Buffer.from(b).toString("latin1") : JSON.stringify(b)}`; for (const w of words) assert.ok(!s.includes(w), `${w} in ${k}`); } };

test("25 half-typed results survive a lock, a restart and a password reset", async () => {
  const { drive, mac } = await ready(); mac.draft = () => draft(); await mac.lock();
  const seen = []; const spy = { ...mac.disk, get: mac.disk.get }; for (const k of ["draft:note"]) seen.push([k, await spy.get(k)]); leak(seen, ["Segreto", "Test 1", "knee"]);
  const k = device(drive, mac.disk); await k.start(); await k.unlockPassword(P1); assert.deepEqual(await k.loadDraft(), draft());
  await k.prepareReset(P1, P2); await k.commitReset(); assert.deepEqual(await k.loadDraft(), draft()); await k.lock(); await k.start(); await k.unlockPassword(P2); assert.equal((await k.loadDraft()).results.length, 25);
});
test("a draft from before this version opens as a note", () => {
  const d = openDraft({ id: "n1", changed: "2026-01-01T00:00:00.000Z", text: "Knee\npain" }); assert.deepEqual([d.form, d.kind, d.text, d.seen, d.results], ["entry", "note", "Knee\npain", { n1: "2026-01-01T00:00:00.000Z" }, []]); assert.deepEqual(openDraft(draft()), draft());
});
test("a draft that had been saved after all is recognised", async () => {
  const { mac } = await ready(); assert.equal(isSaved(mac.records, draft()), false); await mac.save((r) => { saveEntry(r, draft()); }); assert.equal(isSaved(mac.records, draft()), true); assert.equal(isSaved(mac.records, draft({ title: "x" })), false); assert.equal(isSaved(mac.records, draft({ date: "nonsense" })), false);
});
test("an archived draft comes back; beside another one it becomes a note with every line", async () => {
  const { drive, mac } = await ready(), k = await phone(drive); k.draft = () => draft(); await k.lock(); k.draft = () => null; await mac.prepareReset(P1, P2); await mac.commitReset();
  await k.start(); await k.unlockPassword(P2); assert.ok(k.archived); k.draft = () => draft({ id: "e2", title: "Other", results: [] }); await k.saveDraft(); await k.openArchive(P1);
  const [e] = entries(k.records); assert.equal(e.kind, "note"); for (const w of ["Segreto", "3/2/2024", "Test 0", "24,5", "knee"]) assert.ok(`${e.title} ${e.text} ${e.labels}`.includes(w), w);
});

test("attachments: small and large ones come back exactly, and nothing readable is stored", async () => {
  const { drive, mac } = await ready();
  for (const size of [9, 5e6, 6e7]) { const b = pdf(size), steps = [], f = await mac.attach({ name: "Referto Rossi.pdf", bytes: b }, (x) => steps.push(x)); assert.deepEqual([f.name, f.kind, f.size], ["Referto Rossi.pdf", "pdf", size]); const back = await mac.openFile(f); assert.ok(Buffer.from(back).equals(Buffer.from(b))); assert.ok(drive.files.has(`files/${f.id}.bin`)); }
  leak(drive.files, ["Referto", "%PDF"]);
});
test("what a file is comes from its contents, not its name", async () => {
  for (const [want, ...b] of [["pdf", 0x25, 0x50, 0x44, 0x46, 0x2d], ["image/jpeg", 0xff, 0xd8, 0xff, 0xe0], ["image/png", 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ["image/heic", 0, 0, 0, 24, ...text.encode("ftypheic")], [null, 0x4d, 0x5a, 1, 2], [null], [null, ...text.encode("<svg onload=x>")], [null, 0, 0, 0, 24, ...text.encode("ftypmp42")]]) assert.equal(fileKind(new Uint8Array(b)), want);
  const { drive, mac } = await ready(), before = drive.files.size; await assert.rejects(mac.attach({ name: "scan.pdf", bytes: new Uint8Array([0x4d, 0x5a, 1, 2]) }), /PDF/); await assert.rejects(mac.attach({ name: "x.pdf", bytes: new Uint8Array() }), /empty/); await assert.rejects(mac.attach({ name: "x.pdf", bytes: { length: LIMIT + 1 } }), /100 MB/); assert.equal(drive.files.size, before);
});
test("an upload that fails or loses its reply leaves nothing half-mentioned", async () => {
  const { drive, mac } = await ready(); for (const kind of ["before", "after"]) { drive.fault = (op, p) => (p.startsWith("files/") ? kind : null); await assert.rejects(mac.attach({ name: "a.pdf", bytes: pdf() })); } drive.fault = () => null; assert.equal(entries(mac.records).length, 0);
  drive.offline = true; await assert.rejects(mac.attach({ name: "a.pdf", bytes: pdf() }), code("unconfirmed")); drive.offline = false;
});
test("locked during an upload: it is refused, not attached", async () => {
  const { drive, mac } = await ready(); let go; drive.hold = new Promise((r) => { go = r; }); const p = mac.attach({ name: "a.pdf", bytes: pdf() }); p.catch(() => {}); await new Promise((r) => setTimeout(r, 20)); const l = mac.lock(); drive.hold = null; go(); await l; await assert.rejects(p, code("locked"));
});
test("altered, swapped and missing attachments are refused, by name", async () => {
  const { drive, mac } = await ready(), a = await mac.attach({ name: "a.pdf", bytes: pdf() }), b = await mac.attach({ name: "b.pdf", bytes: pdf(5000, 8) }), at = (f) => drive.files.get(`files/${f.id}.bin`);
  const saved = at(a).bytes.slice(); at(a).bytes[100] ^= 1; await assert.rejects(mac.openFile(a), /a\.pdf/); at(a).bytes = at(b).bytes.slice(); await assert.rejects(mac.openFile(a), /a\.pdf/); at(a).bytes = saved; await mac.openFile(a); drive.files.delete(`files/${a.id}.bin`); await assert.rejects(mac.openFile(a), /a\.pdf.*missing/);
});
test("a reset re-locks attachments, stopped anywhere", async () => {
  for (let stop = 1; stop < 14; stop++) {
    const { drive, mac } = await ready(), big = pdf(6e6), f = await mac.attach({ name: "a.pdf", bytes: big }); await mac.save((r) => { saveEntry(r, draft({ files: [f], results: [] })); }); await mac.prepareReset(P1, P2); const from = drive.ops; drive.fault = (o, p, n) => (n > from + stop ? "before" : null);
    await mac.commitReset().catch(() => {}); await mac.finishingReset; drive.fault = () => null; await mac.lock(); const k = device(drive, mac.disk); await k.start(); if (!await k.unlockPassword(P2).then(() => true, () => false)) await k.unlockPassword(P1); await k.finishingReset;
    assert.ok(Buffer.from(await k.openFile(f)).equals(Buffer.from(big)), `step ${stop}`);
  }
});
test("an attachment sent with the old key after a reset elsewhere is re-locked when the archive opens", async () => {
  const { drive, mac } = await ready(), k = await phone(drive); await mac.prepareReset(P1, P2); await mac.commitReset(); await mac.finishingReset;
  const f = await k.attach({ name: "late.pdf", bytes: pdf() }); k.draft = () => draft({ files: [f] }); await k.lock(); k.draft = () => null; await k.start(); await k.unlockPassword(P2); await assert.rejects(k.openFile(f)); await k.openArchive(P1);
  assert.equal((await k.loadDraft()).files[0].id, f.id); assert.ok(Buffer.from(await k.openFile(f)).equals(Buffer.from(pdf())));
});
test("unused attachments go after 90 days, never one that anything still mentions", async () => {
  const w = await ready(), { drive, mac } = w, f = []; await mac.save((r) => { putItem(r, { type: "note", text: "first" }, new Date(w.t).toISOString()); }); for (const n of ["entry", "draft", "backup", "unused"]) f.push(await mac.attach({ name: `${n}.pdf`, bytes: pdf() }));
  await mac.save((r) => { saveEntry(r, draft({ files: [f[0]], results: [] })); saveEntry(r, draft({ id: "e2", files: [f[2]], results: [] })); }); w.t += 8 * DAY; await mac.save((r) => { putItem(r, { type: "note", text: "x" }); }); await mac.save((r) => { r.items.e2 = { id: "e2", deleted: true, changed: new Date(w.t).toISOString() }; });
  mac.draft = () => draft({ files: [f[1]] }); await mac.saveDraft(); const left = () => f.map((x) => drive.files.has(`files/${x.id}.bin`));
  w.t += 60 * DAY; await mac.removeUnused(); assert.deepEqual(left(), [true, true, true, true]);
  w.t += 40 * DAY; drive.fault = (op, p) => (op === "read" && p.startsWith("backups/") ? "before" : null); await mac.removeUnused().catch(() => {}); assert.deepEqual(left(), [true, true, true, true]); drive.fault = () => null;
  drive.fault = (op, p) => (op === "write" && p === "records.bin" ? "before" : null); await mac.save((r) => { putItem(r, { type: "note", text: "unsent" }); }); await mac.removeUnused().catch(() => {}); assert.deepEqual(left(), [true, true, true, true]); drive.fault = () => null; await mac.sync();
  await mac.removeUnused(); assert.deepEqual(left(), [true, true, true, false]);
});
