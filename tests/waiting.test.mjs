// Documents that haven't been checked yet.
import test from "node:test";
import assert from "node:assert/strict";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { emptyRecords, mergeRecords, putItem } from "../js/records.js";
import * as E from "../js/entries.js";
import * as V from "../js/views.js";
import * as W from "../js/waiting.js";
import { FakeDrive } from "./fake-drive.mjs";
import { samplePdf } from "./demo.mjs";

const copy = structuredClone, DAY = 86400000, f = (id) => ({ id, name: `${id}.pdf`, kind: "pdf", size: 9 });
const at = (iso) => new Date(iso), base = () => { const r = emptyRecords(); W.addWaiting(r, [f("f1")], { id: "w1", now: at("2026-03-04T10:00:00Z") }); return r; };
const reading = { v: 1, reader: "pdf", sure: true, pages: [{ w: 595, h: 842, turn: 0, lines: [[{ t: "TSH", x: 0.1, y: 0.1, w: 0.1, h: 0.01, c: 100 }]] }] };
const sheet = (r, raw = "2,1", more = {}) => ({ ...W.startDraft(r, "w1", { kind: "lab", date: "2024-02-03", dateIs: "sample", place: "Lab A", patient: "", title: "", rows: [{ name: "TSH", raw: "2,1", unit: "mIU/L", range: "", test: "tsh", clear: true, why: [], at: { page: 1, x: 0, y: 0, w: 1, h: 1 } }], left: [], text: "" }, reading), ...more });
const later = (r) => { for (const i of Object.values(r.items)) i.changed = "2027-01-01T00:00:00.000Z"; return r; };
const settle = (r, raw) => { const d = sheet(r); if (raw) d.results[0].raw = raw; W.settle(r, d, { text: "Referto inventato: perché ripetere" }); return r; };

test("a waiting document is listed, newest first, and is nowhere else", () => {
  const r = base(); W.addWaiting(r, [f("f2")], { id: "w2", now: at("2026-03-05T10:00:00Z") });
  assert.deepEqual(W.waiting(r).map((w) => [w.id, w.state]), [["w2", "unread"], ["w1", "unread"]]); assert.equal(E.entries(r).length, 0); assert.deepEqual(V.timeline(r), []); assert.equal(V.overview(r).latest, null); assert.deepEqual(V.search(r, "f1").entries, []);
});
test("settling turns it into a record with its own date, its file and where each result came from", () => {
  const r = settle(base()); assert.equal(W.waiting(r).length, 0); const e = E.entryById(r, "w1"); assert.deepEqual([e.date, e.kind, e.files.map((x) => x.id), e.created], ["2024-02-03", "lab", ["f1"], "2026-03-04T10:00:00.000Z"]);
  const [x] = E.resultsOf(r, "w1"); assert.deepEqual([x.raw, x.test, x.origin, x.at], ["2,1", "tsh", "pdf", { file: "f1", page: 1, x: 0, y: 0, w: 1, h: 1 }]);
});
test("without a date, it takes the day it was added to Review", () => {
  const r = base(), d = sheet(r); d.date = ""; W.settle(r, d, {}); assert.deepEqual([r.items.w1.date, r.items.w1.dateIs], [E.localDay("2026-03-04T10:00:00Z"), "added"]);
});
test("both devices settle it: once if they agree, two versions of what differs if they don't", () => {
  const b = base(); { const { records, conflicts } = mergeRecords(b, settle(copy(b)), later(settle(copy(b)))); assert.deepEqual(conflicts, []); assert.equal(E.entries(records).length, 1); assert.equal(E.resultsOf(records, "w1").length, 1); }
  const { records, conflicts } = mergeRecords(b, settle(copy(b), "2,7"), settle(copy(b))); assert.equal(conflicts.length, 1); assert.equal(E.entries(records).length, 1); assert.equal(V.trends(records, "tsh")[0].points.length, 1);
});
test("settled here and changed or dismissed there: the record stays; dismissed here and read there: it stays gone", () => {
  const b = base(), read = copy(b), gone = copy(b), done = settle(copy(b)); W.setReading(read, "w1", [{ file: "f1", id: "x", size: 1 }]); W.dismiss(gone, "w1");
  for (const other of [read, gone]) for (const [m, t] of [[done, other], [other, done]]) { const { records, conflicts } = mergeRecords(b, m, t); assert.equal(records.items.w1.type, "entry"); assert.equal(conflicts.length, 0); assert.equal(E.resultsOf(records, "w1").length, 1); }
  for (const [m, t] of [[gone, read], [read, gone]]) assert.equal(W.waiting(mergeRecords(b, m, t).records).length, 0);
  const other = copy(b); W.setReading(other, "w1", [{ file: "f1", id: "y", size: 1 }]); const { records, conflicts } = mergeRecords(b, read, other); assert.equal(conflicts.length, 0); assert.equal(W.waiting(records).length, 1);
});
test("photos of one report are joined in order", () => {
  const r = base(); W.addWaiting(r, [f("f2")], { id: "w2" }); W.addWaiting(r, [f("f3")], { id: "w3" }); W.setReading(r, "w3", [{ file: "f3", id: "r3", size: 1 }]); W.join(r, ["w3", "w1"]);
  assert.deepEqual(W.waiting(r).map((w) => w.id).sort(), ["w2", "w3"]); assert.deepEqual(r.items.w3.files.map((x) => x.id), ["f3", "f1"]); assert.deepEqual([r.items.w3.state, r.items.w3.readings.length], ["unread", 1]);
  const all = W.combine([{ file: "f3", reading }, { file: "f1", reading: { ...reading, sure: false, reader: "tesseract" } }]); assert.equal(all.sure, false); assert.deepEqual(all.pages.map((p) => [p.file, p.page]), [["f3", 1], ["f1", 1]]);
});
const filesOf = (r) => [...new Set(Object.values(r.items).filter((i) => !i.deleted).flatMap((i) => (i.files || []).map((x) => x.id)))].sort();
test("photos joined on one device while the other reads, checks or dismisses the first: no photo is lost", () => {
  const b = base(); W.addWaiting(b, [f("f2")], { id: "w2", now: at("2026-03-04T11:00:00Z") }); const joined = copy(b); W.join(joined, ["w1", "w2"]);
  const read = later((() => { const r = copy(b); W.setReading(r, "w1", [{ file: "f1", id: "x", size: 1 }]); return r; })()), done = settle(copy(b)), gone = copy(b); W.dismiss(gone, "w1");
  for (const [m, t] of [[joined, read], [read, joined]]) { const { records } = mergeRecords(b, m, t); assert.deepEqual(records.items.w1.files.map((x) => x.id), ["f1", "f2"]); assert.equal(records.items.w1.state, "unread"); assert.equal(records.items.w1.readings.length, 1); assert.equal(W.waiting(records).length, 1); }
  for (const [m, t] of [[joined, done], [done, joined]]) { const { records, conflicts } = mergeRecords(b, m, t); assert.deepEqual(filesOf(records), ["f1", "f2"]); assert.deepEqual(conflicts, []); assert.deepEqual(records.items.w1.files.map((x) => x.id), ["f1"], "an unchecked page isn't slipped into the record"); assert.deepEqual(W.waiting(records).map((w) => w.files.map((x) => x.id)), [["f2"]]); }
  for (const [m, t] of [[joined, gone], [gone, joined]]) assert.deepEqual(filesOf(mergeRecords(b, m, t).records), ["f2"]);
  const one = mergeRecords(b, joined, done).records, two = mergeRecords(b, done, joined).records; assert.deepEqual(W.waiting(one).map((w) => w.id), W.waiting(two).map((w) => w.id));
});
test("a check that started before the document was read or joined elsewhere still becomes the record", () => {
  for (const change of [(r) => W.setReading(r, "w1", [{ file: "f1", id: "x", size: 1 }]), (r) => W.setReading(r, "w1", [], "failed"), (r) => W.join(r, ["w1", "w2"])]) {
    const r = base(); W.addWaiting(r, [f("f2")], { id: "w2" }); const d = sheet(r); change(r); later(r); W.settle(r, d, { text: "x" });
    assert.equal(r.items.w1.type, "entry"); assert.equal(E.entries(r).length, 1); assert.equal(E.resultsOf(r, "w1").length, 1); assert.ok(!Object.values(r.items).some((i) => i.conflictOf)); assert.equal(E.lostResults(r).length, 0); assert.deepEqual(filesOf(r), ["f1", "f2"]); assert.equal(W.waiting(r).length, 1 );
  }
});
test("a saved check is recognised as saved, so it isn't opened again after locking", () => {
  const r = base(), d = sheet(r); d.results[0].at.parts = [{ x: 0, w: 1, head: "Esame" }]; W.settle(r, d, {}); assert.equal(E.isSaved(r, d), true); assert.ok(!JSON.stringify(r).includes("parts")); d.results[0].raw = "2,2"; assert.equal(E.isSaved(r, d), false);
});
test("two rows with one ID are refused, never merged", () => { const r = base(), d = sheet(r); d.results.push({ ...d.results[0], name: "PCR", raw: "0,3", test: "crp" }); assert.throws(() => W.settle(r, d, {}), /same row/); });
test("each joined document keeps its own text", () => { const r = base(); W.addWaiting(r, [f("f2")], { id: "w2" }); W.join(r, ["w1", "w2"]); W.settle(r, sheet(r), { texts: { f1: "uno", f2: "due" } }); assert.deepEqual([...E.docText(r)], [["f1", "uno"], ["f2", "due"]]); });
test("search finds words inside the document, and deleting the record deletes them", () => {
  const r = settle(base()); assert.deepEqual(V.search(r, "PERCHE ripetere").entries.map((e) => e.entry.id), ["w1"]); const d = E.editable(r, "w1"); E.deleteEntry(r, "w1", d.seen); assert.doesNotMatch(JSON.stringify(r), /ripetere/);
  const q = settle(base()), e = E.editable(q, "w1"); E.saveEntry(q, { ...e, files: [], text: "kept" }, e.seen); assert.doesNotMatch(JSON.stringify(q), /ripetere/); const long = base(); W.settle(long, sheet(long), { text: "x".repeat(300000) }); assert.equal(long.items["text:f1"].text.length, 200000);
});
test("editing a record that came from a document keeps where its results are", () => {
  const r = settle(base()), d = E.editable(r, "w1"); E.saveEntry(r, { ...d, place: "Lab B" }, d.seen); const [x] = E.resultsOf(r, "w1"); assert.equal(x.at.file, "f1"); assert.equal(x.origin, "pdf");
});

const open = new Set(); test.after(async () => { for (const k of open) await k.lock(); });
const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk";
test("readings are encrypted, survive tidying and a password reset, and go when nothing needs them", async () => {
  const w = { t: Date.UTC(2026, 0, 1) }, drive = new FakeDrive(() => w.t), local = memoryLocal(), k = new Keeper({ drive, local, refreshWait: 50, passkeys: {}, now: () => w.t }); open.add(k); await k.start(); await k.prepare(P1); await k.finishSetup();
  await k.save((r) => { putItem(r, { type: "note", text: "first" }, new Date(w.t).toISOString()); });
  const file = await k.attach({ name: "Referto Rossi.pdf", bytes: samplePdf("Referto") }); await k.save((r) => { W.addWaiting(r, [file], { id: "w", now: new Date(w.t) }); }); const ref = await k.saveReading(reading); await k.save((r) => W.setReading(r, "w", [{ file: file.id, ...ref }]));
  assert.deepEqual(await k.openReading(ref), reading); for (const [name, x] of drive.files) assert.doesNotMatch(name + new TextDecoder("latin1").decode(x.bytes), /Rossi|TSH|Referto/);
  w.t += 200 * DAY; await k.removeUnused(); assert.ok(drive.files.has(`files/${ref.id}.bin`) && drive.files.has(`files/${file.id}.bin`));
  await k.prepareReset(P1, P2); await k.commitReset(); await k.finishingReset; assert.deepEqual(await k.openReading(ref), reading);
  await k.save((r) => { W.dismiss(r, "w"); }); for (const n of [...drive.files.keys()].filter((x) => x.startsWith("backups/"))) drive.files.delete(n); await k.save((r) => { W.addWaiting(r, [f("z")], { id: "z", now: new Date(w.t) }); }); w.t += 200 * DAY; await k.save((r) => { W.dismiss(r, "z"); }); await k.removeUnused(); assert.ok(!drive.files.has(`files/${ref.id}.bin`));
});
