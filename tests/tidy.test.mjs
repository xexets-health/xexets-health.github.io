// Tidy up: what is listed, what is left out, and how it is saved. Invented data.
import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecords, deleteItem, mergeRecords } from "../js/records.js";
import { saveEntry, setText, resultsOf, entryById, editable } from "../js/entries.js";
import { toTidy, dismissTidy, rowState, saveTidy } from "../js/tidy.js";

const file = (id, name = "IMG_0001.jpg", kind = "image/jpeg") => ({ id, name, kind, size: 10 });
const LAB = "LABORATORIO AURORA\nEsame Risultato Unità\nGlicemia 92 mg/dL 70 - 100\nCreatinina 0,93 mg/dL 0,70 - 1,20", LETTER = "Gentile collega,\nha visto il paziente in ambulatorio.\nCordiali saluti";
const add = (r, id, more = {}) => saveEntry(r, { id, kind: "note", date: "", dateIs: "", title: "", labels: [], place: "", person: "", text: "", files: [], results: [], ...more });
const whys = (r, id) => toTidy(r).filter((x) => x.entry === id).map((x) => x.why);
const row = (id, name, raw, unit, range, more = {}) => ({ id, name, raw, unit, range, note: "", origin: "vision", at: { file: "f1", page: 1, x: 0, y: 0, w: 1, h: 1 }, why: [], clear: true, ...more });

test("each reason appears, and goes once it is settled", () => {
  const r = emptyRecords();
  add(r, "a", { files: [file("f1")] }); assert.deepEqual(whys(r, "a"), []);   // not scanned yet: nothing to say
  setText(r, "f1", "a", LAB, "scanned"); assert.deepEqual(whys(r, "a"), ["values", "title", "type", "date"]);
  add(r, "b", { files: [file("f2")], title: "Lettera", date: "1/2/2026" }); setText(r, "f2", "b", "", "failed"); assert.deepEqual(whys(r, "b"), ["failed"]);
  add(r, "c", { files: [file("f3")], title: "Lettera", kind: "letter", date: "1/2/2026" }); setText(r, "f3", "c", LETTER, "scanned"); assert.deepEqual(whys(r, "c"), []);
  add(r, "d", { files: [file("f4")], title: "Lettera", date: "1/2/2026" }); setText(r, "f4", "d", LETTER, "scanned"); assert.deepEqual(whys(r, "d"), ["type"]);
  add(r, "e", { text: "Only typed, no document." }); assert.deepEqual(whys(r, "e"), []);
  const base = editable(r, "a"); saveTidy(r, base, { title: "", kind: "lab", date: "12/11/2026", dateIs: "sample", place: "Aurora" }, [row("x1", "Glicemia", "92", "mg/dL", "70 - 100")]);
  assert.deepEqual(whys(r, "a"), []); assert.equal(entryById(r, "a").title, "Blood test, Aurora"); assert.equal(resultsOf(r, "a").length, 1);
});

test("typed values, a second version and a deleted record aren't listed", () => {
  const r = emptyRecords();
  add(r, "a", { kind: "lab", title: "x", date: "1/2/2026", files: [file("f1")], results: [{ id: "t", name: "Glicemia", raw: "92", unit: "mg/dL", range: "", note: "" }] }); setText(r, "f1", "a", LAB, "scanned"); assert.deepEqual(whys(r, "a"), []);
  add(r, "b", { files: [file("f2")] }); setText(r, "f2", "b", LAB, "scanned"); r.items.b.conflictOf = "a"; assert.deepEqual(whys(r, "b"), []);
  delete r.items.b.conflictOf; assert.ok(whys(r, "b").length); deleteItem(r, "b"); assert.deepEqual(whys(r, "b"), []);
});

test("dismissed stays dismissed on both devices, but a new document counts again", () => {
  const r = emptyRecords(); add(r, "a", { files: [file("f1")] }); setText(r, "f1", "a", LAB, "scanned");
  const start = structuredClone(r), phone = structuredClone(r); dismissTidy(r, "a"); assert.deepEqual(toTidy(r), []);
  saveEntry(phone, { ...editable(phone, "a"), text: "typed on the phone" }, editable(phone, "a").seen);
  const both = mergeRecords(start, phone, r).records; assert.deepEqual(toTidy(both), []); assert.equal(entryById(both, "a").text, "typed on the phone");
  const e = editable(both, "a"); saveEntry(both, { ...e, files: [...e.files, file("f2")] }, e.seen); setText(both, "f2", "a", LAB, "scanned"); assert.deepEqual(whys(both, "a"), ["values"]);
});

test("doubtful rows stay out until accepted or corrected", () => {
  const r = emptyRecords(); add(r, "a", { files: [file("f1")] });
  const at = { entry: "a", date: "2026-11-12" }, use = (x, all = [x]) => rowState(r, x, { ...at, all }).use;
  assert.equal(use(row("1", "Glicemia", "92", "mg/dL", "70 - 100")), true);
  const hard = row("2", "Glicemia", "92", "mg/dL", "70 - 100", { clear: false, why: ["Part of this row was hard to read."] });
  assert.equal(use(hard), false); assert.equal(use({ ...hard, accepted: true }), true); assert.equal(use({ ...hard, edited: true }), true);
  assert.equal(use(row("3", "Glicemia", "92", "mg/dL", "70 - 100", { accepted: false })), false);
  const pl = rowState(r, row("4", "Piastrine", "231", "10^3/pL", "150 - 400"), at); assert.equal(pl.use, false); assert.match(pl.why.join(" "), /pL/); assert.equal(pl.unit, "10^3/µL");
  const far = row("5", "Glicemia", "920", "mg/dL", "70 - 100"); assert.equal(use(far), false); assert.equal(use({ ...far, edited: true }), false, "corrected to something still odd");
  const twice = [row("6", "Glicemia", "92", "mg/dL", "70 - 100"), row("7", "Glicemia", "93", "mg/dL", "70 - 100")]; assert.equal(use(twice[0], twice), false);
  // What can't be saved can't be accepted either.
  const lost = rowState(r, row("8", "Qualcosa di strano", "5", "mg/dL", "", { accepted: true }), at); assert.equal(lost.use, false); assert.ok(lost.problem);
  assert.equal(rowState(r, row("9", "Glicemia", "1.234", "mg/dL", "", { accepted: true }), at).use, false);
});

test("a value far from the last one is doubtful, although it was read clearly", () => {
  const r = emptyRecords(); add(r, "old", { kind: "lab", date: "1/1/2026", results: [{ id: "o", name: "Ferritina", raw: "20", unit: "ng/mL", range: "", note: "" }] });
  assert.equal(rowState(r, row("1", "Ferritina", "200", "ng/mL", ""), { entry: "a", date: "2026-11-12" }).use, false);
});

test("saving never replaces what was typed, not even meanwhile on the iPhone", () => {
  const r = emptyRecords(); add(r, "a", { files: [file("f1")] }); setText(r, "f1", "a", LAB, "scanned");
  const base = editable(r, "a"), e = editable(r, "a");
  saveEntry(r, { ...e, title: "My title", text: "from the phone", date: "3/3/2026", results: [{ id: "t", name: "Glicemia", raw: "92", unit: "mg/dL", range: "", note: "typed" }] }, e.seen);
  saveTidy(r, base, { title: "Other", kind: "lab", date: "12/11/2026", dateIs: "sample", place: "Aurora" }, [row("x1", "Glicemia", "92", "mg/dL", "70 - 100"), row("x2", "Creatinina", "0,93", "mg/dL", "0,70 - 1,20", { test: "creatinine" })]);
  const now = entryById(r, "a"); assert.deepEqual([now.title, now.text, now.date, now.kind, now.place], ["My title", "from the phone", "2026-03-03", "lab", "Aurora"]);
  assert.deepEqual(resultsOf(r, "a").map((x) => [x.name, x.note]), [["Glicemia", "typed"], ["Creatinina", ""]]); assert.ok(!Object.values(r.items).some((i) => i.conflictOf));
});

test("saving twice, or on two Macs, keeps one of each; a deleted record isn't brought back", () => {
  const r = emptyRecords(); add(r, "a", { files: [file("f1")] }); setText(r, "f1", "a", LAB, "scanned");
  const base = editable(r, "a"), f = { title: "", kind: "lab", date: "12/11/2026", dateIs: "sample", place: "" }, rows = [row("x1", "Glicemia", "92", "mg/dL", "70 - 100")], other = structuredClone(r), start = structuredClone(r);
  saveTidy(r, base, f, rows); saveTidy(r, base, f, rows); saveTidy(other, base, f, rows); assert.equal(resultsOf(mergeRecords(start, r, other).records, "a").length, 1);
  deleteItem(other, "a"); assert.throws(() => saveTidy(other, base, f, rows), /deleted/); assert.equal(other.items.a.deleted, true);
});

test("a patient's name is remembered once", () => {
  const r = emptyRecords(); add(r, "a", { files: [file("f1")] }); const f = { title: "x", kind: "lab", date: "", dateIs: "", place: "" };
  saveTidy(r, editable(r, "a"), f, [], ["ROSSI MARIO"]); saveTidy(r, editable(r, "a"), f, [], ["Mario Rossi"]); assert.deepEqual(r.items.patients.value, ["ROSSI MARIO"]);
});
