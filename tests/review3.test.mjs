// Findings from the review of the records part, each kept as a test.
import test from "node:test";
import assert from "node:assert/strict";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { emptyRecords, mergeRecords, putItem } from "../js/records.js";
import { lostResults } from "../js/entries.js";
import * as E from "../js/entries.js";
import { matchTest } from "../js/catalogue.js";
import { readValue, readDate, DateError } from "../js/values.js";
import { overview } from "../js/views.js";
import { FakeDrive } from "./fake-drive.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", DAY = 86400000, now = new Date(2026, 11, 22, 12), copy = structuredClone;
const row = (id, name, raw, more = {}) => ({ id, name, raw, unit: "", range: "", note: "", ...more });
const lab = (id, results, more = {}) => ({ form: "entry", id, kind: "lab", date: "3/2/2024", title: "", labels: [], place: "", person: "", text: "", files: [], results, ...more });
const pdf = () => { const b = new Uint8Array(500).fill(7); b.set(new TextEncoder().encode("%PDF-1.7\n")); return b; }, open = new Set();
const device = (drive, local = memoryLocal(), w = { t: Date.UTC(2026, 0, 1) }) => { const k = new Keeper({ drive, local, refreshWait: 50, passkeys: {}, now: () => w.t }); k.disk = local; open.add(k); return k; };
async function ready() { const w = { t: Date.UTC(2026, 0, 1) }, drive = new FakeDrive(() => w.t), mac = device(drive, memoryLocal(), w); await mac.start(); await mac.prepare(P1); await mac.finishSetup(); return { w, drive, mac }; }
test.after(async () => { for (const k of open) await k.lock(); });

test("tidying never removes files from an earlier vault, or from before the records were started again", async () => {
  { const { w, drive, mac } = await ready(), f = await mac.attach({ name: "a.pdf", bytes: pdf() }); await mac.save((r) => { E.saveEntry(r, lab("e", [], { files: [f], text: "x" })); }); await mac.lock(); drive.files.delete("vault.json"); w.t += 100 * DAY;
    const k = device(drive, memoryLocal(), w); assert.equal(await k.start(), "leftover"); await k.prepare(P2); await k.finishSetup({ setAside: true }); await k.save((r) => { putItem(r, { type: "note", text: "new" }); }); w.t += 100 * DAY; await k.save((r) => { putItem(r, { type: "note", text: "newer" }); }); await k.removeUnused(); assert.ok(drive.files.has(`files/${f.id}.bin`));
    await k.prepareReset(P2, P1); await k.commitReset(); await k.finishingReset; assert.equal(k.resetProblem, false); assert.equal(k.vault.previous.length, 0); assert.ok(drive.files.has(`files/${f.id}.bin`)); }
  { const { w, drive, mac } = await ready(), f = await mac.attach({ name: "a.pdf", bytes: pdf() }); await mac.lock(); drive.files.delete("records.bin"); w.t += 100 * DAY; const k = device(drive, memoryLocal(), w); await k.start(); await k.unlockPassword(P1); await k.startEmpty(); await k.save((r) => { putItem(r, { type: "note", text: "new" }, new Date(w.t).toISOString()); }); w.t += 10 * DAY; await k.removeUnused(); assert.ok(drive.files.has(`files/${f.id}.bin`)); }
});
test("a device with a wrong clock doesn't remove new files", async () => {
  const { w, drive, mac } = await ready(); await mac.save((r) => { putItem(r, { type: "note", text: "x" }, new Date(w.t).toISOString()); }); w.t += DAY; const f = await mac.attach({ name: "a.pdf", bytes: pdf() }); mac.now = () => w.t + 400 * DAY; await mac.removeUnused(); assert.ok(drive.files.has(`files/${f.id}.bin`));
});
test("during a reset, files that still use the old key open", async () => {
  const { drive, mac } = await ready(), f = await mac.attach({ name: "a.pdf", bytes: pdf() }); await mac.prepareReset(P1, P2); drive.fault = (op, p) => (op === "write" && p.startsWith("files/") ? "before" : null); await mac.commitReset(); await mac.finishingReset; assert.deepEqual(await mac.openFile(f), pdf());
});

test("urine names never pass for blood", () => {
  const opts = (n, u) => matchTest(n, u).options?.map((t) => t.id).sort() ?? matchTest(n, u).test?.id;
  assert.deepEqual(opts("Emoglobina", ""), ["haemoglobin", "urine-haemoglobin"]); assert.equal(opts("Emoglobina", "g/dL"), "haemoglobin"); assert.equal(opts("Hb", ""), "haemoglobin");
  assert.deepEqual(opts("Leucociti", "/µL"), ["urine-white-cells", "white-cells"]); assert.equal(opts("Leucociti", "10^3/µL"), "white-cells"); assert.deepEqual(opts("Bilirubina", "mg/dL"), ["bilirubin", "urine-bilirubin"]); assert.deepEqual(opts("Eritrociti", "/µL"), ["red-cells", "urine-red-cells"]); assert.equal(opts("Bilirubina totale", "mg/dL"), "bilirubin");
});
test("a name with two meanings is asked every time the unit doesn't settle it", () => {
  const r = emptyRecords(); E.saveEntry(r, lab("e", [row("a", "Creatinina", "120", { unit: "mg/dL", test: "urine-creatinine" })]));
  assert.throws(() => E.saveEntry(r, lab("f", [row("b", "Creatinina", "0,9", { unit: "mg/dL" })])), /which test/); const m = matchTest("Creatinina", "mg/dL", E.extras(r)); assert.equal(m.options.length, 2); assert.equal(m.usual, "urine-creatinine"); assert.equal(matchTest("Creatinina", "µmol/L", E.extras(r)).test.id, "creatinine");
});
test("the same test twice in one report is pointed out", () => {
  const r = emptyRecords(); E.saveEntry(r, lab("e", [row("a", "TSH", "2"), row("b", "TSH", "3"), row("c", "Ferritina", "3")])); const l = E.resultsOf(r, "e"); assert.deepEqual(l.map((x) => E.checkResult(r, { ...x, date: "2024-02-03" }).some((w) => w.code === "twice" && !w.info)), [true, true, false]);
});
test("a report edited on one device and deleted on another comes back with its results", () => {
  const base = emptyRecords(); E.saveEntry(base, lab("e", [row("a", "TSH", "2"), row("b", "Ferritina", "9"), row("c", "HDL", "50")]), {}, { now });
  const phone = copy(base), mac = copy(base); const d = E.editable(phone, "e"); d.results = d.results.filter((x) => x.id !== "c"); E.saveEntry(phone, { ...d, text: "fasting" }, d.seen, { now }); E.deleteEntry(mac, "e", E.editable(mac, "e").seen);
  for (const [mine, theirs] of [[phone, mac], [mac, phone]]) { const { records } = mergeRecords(base, mine, theirs); assert.equal(E.entryById(records, "e").text, "fasting"); assert.deepEqual(E.resultsOf(records, "e").map((x) => x.raw), ["2", "9"]); }
  const both = copy(base); E.deleteEntry(both, "e", E.editable(both, "e").seen); assert.equal(E.resultsOf(mergeRecords(base, both, mac).records, "e").length, 0);
});
test("using the second version takes all of it, and nothing of the first", () => {
  const r = emptyRecords(); E.saveEntry(r, lab("e", [row("a", "WBC", "5.200", { decimal: ",", range: "4.000-10.000", unit: "/µL", test: "white-cells" })])); const { decimal, ...x } = r.items.a; void decimal; putItem(r, { ...x, id: "z", raw: "5.2", unit: "10^3/µL", conflictOf: "a" });
  E.useVersion(r, "z"); const a = r.items.a; assert.deepEqual([a.raw, a.decimal, a.unit, "conflictOf" in a], ["5.2", undefined, "10^3/µL", false]);
});
test("using a second version of a report keeps results added to it and the files of both", () => {
  const f = (id) => ({ id, name: id, kind: "pdf", size: 1 }), r = emptyRecords(); E.saveEntry(r, lab("e", [row("a", "TSH", "2")], { files: [f("f1")] })); putItem(r, { ...r.items.e, id: "e2", conflictOf: "e", files: [f("f2")] }); const d = E.editable(r, "e2"); d.results.push(row("b", "Ferritina", "9")); E.saveEntry(r, d, d.seen);
  E.useVersion(r, "e2"); assert.deepEqual(E.resultsOf(r, "e").map((x) => x.raw).sort(), ["2", "9"]); assert.deepEqual(r.items.e.files.map((x) => x.id).sort(), ["f1", "f2"]); assert.equal(lostResults(r).length, 0);
});
test("two-digit years are never moved a century, and an end date may be in the future", () => {
  assert.equal(readDate("15/01/26", now), "2026-01-15"); for (const t of ["15/01/27", "15/01/98"]) assert.throws(() => readDate(t, now), (e) => e instanceof DateError && /in full/.test(e.message)); assert.equal(readDate("15/01/2027", now, { future: true }), "2027-01-15"); assert.throws(() => readDate("15/01/2027", now), /future/);
  const r = emptyRecords(); E.saveHealth(r, { type: "medication", id: "m", name: "X", until: "15/01/2027" }, {}, { now }); assert.equal(overview(r, now).health.medications.length, 1);
});
test("an automatic title isn't fixed by editing", () => {
  const r = emptyRecords(); E.saveEntry(r, lab("e", [], { place: "Lab A", text: "x" })); const d = E.editable(r, "e"); assert.equal(d.title, ""); E.saveEntry(r, { ...d, place: "Lab B" }, d.seen); assert.equal(r.items.e.title, "Blood test, Lab B"); const f = E.editable(r, "e"); E.saveEntry(r, { ...f, title: "Mine" }, f.seen); assert.equal(E.editable(r, "e").title, "Mine");
});
test("marks and units in the value box", () => {
  assert.deepEqual(readValue("182 H*"), { kind: "number", number: 182, sign: "", mark: "high" }); assert.equal(readValue("H 5,2 *").mark, "high"); assert.equal(readValue("24 h").kind, "text"); assert.equal(readValue("+1").kind, "text"); assert.equal(readValue("5,2 L").mark, "low"); assert.equal(readValue("5,2 basso").mark, "low");
  const r = emptyRecords(), check = (raw, range) => E.checkResult(r, { id: "a", entry: "e", test: "glucose", name: "Glucose", raw, unit: "mg/dL", range, date: "2024-02-03" }); assert.ok(check("182 mg/dL", "70-100").some((w) => w.code === "text" && !w.info)); assert.ok(!check("assente", "70-100").some((w) => w.code === "text"));
});
