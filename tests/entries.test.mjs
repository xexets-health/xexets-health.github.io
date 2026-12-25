import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../js/entries.js";
import { emptyRecords, putItem, deleteItem, mergeRecords } from "../js/records.js";

const at = (n) => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString(), copy = structuredClone, now = new Date(2026, 11, 22, 12);
const lab = (more = {}) => ({ id: "e1", kind: "lab", date: "3/2/2024", dateIs: "sample", title: "", labels: [], place: "Lab A", person: "", text: "", files: [], results: [], ...more });
const row = (id, name, raw, more = {}) => ({ id, name, raw, unit: "", range: "", note: "", ...more });
const save = (r, d, seen = {}) => E.saveEntry(r, d, seen, { now });
const live = (r, type) => Object.values(r.items).filter((i) => !i.deleted && i.type === type);
const hb = row("r1", "Emoglobina", "14,2", { unit: "g/dL", range: "13,0 - 17,5" });

test("a blood test and its results are kept exactly as typed", () => {
  const r = emptyRecords(); save(r, lab({ results: [hb, row("r2", "", ""), row("r3", "Creatinina", "0,92", { unit: "mg/dl", test: "creatinine" })] }));
  const [e] = live(r, "entry"), rs = E.resultsOf(r, "e1");
  assert.equal(e.date, "2024-02-03"); assert.equal(e.title, "Blood test, Lab A"); assert.equal(e.results, undefined);
  assert.deepEqual(rs.map((x) => [x.name, x.raw, x.unit, x.range, x.test, x.order, x.entry, x.origin]), [["Emoglobina", "14,2", "g/dL", "13,0 - 17,5", "haemoglobin", 0, "e1", "typed"], ["Creatinina", "0,92", "mg/dl", "", "creatinine", 1, "e1", "typed"]]);
  assert.equal(E.extras(r).names.creatinina, "creatinine");   // remembered, because the name alone could mean two tests
});
test("every kind of record", () => {
  const r = emptyRecords();
  for (const kind of Object.keys(E.KINDS)) save(r, lab({ id: kind, kind, place: "", date: "2019", text: kind === "note" ? "First line\nsecond" : "" }));
  assert.deepEqual(live(r, "entry").map((e) => e.title), ["Blood test", "Measurement", "Eye test", "Scan report", "Visit", "Letter", "Vaccination", "Dental", "Nutrition/Diet", "Allergy/Intolerances", "First line"]);
  E.saveHealth(r, { id: "c", type: "condition", name: " Asthma ", since: "2010", until: "", text: "" }, {}, { now }); E.saveHealth(r, { id: "m", type: "medication", name: "Vitamin D3", dose: "1000 IU", how: "daily", since: "", until: "", text: "" }, {}, { now }); E.saveHealth(r, { id: "a", type: "allergy", name: "Penicillin", reaction: "Rash", text: "" }, {}, { now });
  assert.equal(r.items.c.name, "Asthma"); assert.equal(r.items.m.dose, "1000 IU"); assert.equal(r.items.a.reaction, "Rash");
  assert.throws(() => E.saveHealth(r, { id: "x", type: "condition", name: "" }, {}, { now }), /name/); assert.throws(() => E.saveHealth(r, { id: "x", type: "condition", name: "A", since: "2020", until: "2019" }, {}, { now }), /before/);
});
test("what can't be saved, says why", () => {
  const bad = (d, re) => { const r = emptyRecords(); assert.throws(() => save(r, d), re); assert.deepEqual(r, emptyRecords()); };
  bad(lab({ date: "soon" }), /date/); bad(lab({ results: [row("r1", "Emoglobina", "")] }), /Emoglobina.*value/); bad(lab({ results: [row("r1", "", "14,2")] }), /name/); bad(lab({ results: [row("r1", "Ferritina", "1.234")] }), /Ferritina.*1\.234.*1234/);
  bad(lab({ results: [row("r1", "Creatinina", "0,9")] }), /Creatinina.*which/i); bad(lab({ results: [row("r1", "Zonulina", "12")] }), /Zonulina.*which/i); bad(lab({ kind: "lab", place: "", results: [] , date: "31/2/2024" }), /day/);
  const r = emptyRecords(); save(r, lab({ results: [row("r1", "Ferritina", "1.234", { decimal: "," })] })); assert.equal(E.resultsOf(r, "e1")[0].decimal, ",");
});
test("a name can become the user's own test, once", () => {
  const r = emptyRecords(); save(r, lab({ results: [row("r1", "Zonulina", "12", { own: true })] })); save(r, lab({ id: "e2", results: [row("r2", "ZONULINA", "14")] }));
  assert.equal(live(r, "test").length, 1); assert.equal(E.resultsOf(r, "e1")[0].test, E.resultsOf(r, "e2")[0].test); assert.equal(E.extras(r).tests[0].name, "Zonulina");
});

const seenOf = (r) => Object.fromEntries(Object.values(r.items).map((i) => [i.id, i.changed]));
test("editing: changes, additions and removals, and nothing else touched", () => {
  const r = emptyRecords(); save(r, lab({ results: [hb, row("r2", "TSH", "2,1")] })); for (const i of Object.values(r.items)) i.changed = at(1);
  const d = E.editable(r, "e1"); assert.equal(d.date, "3 Feb 2024"); d.results = [{ ...d.results[0], raw: "14,3" }, row("r9", "Ferritina", "96")]; save(r, d, d.seen);
  assert.deepEqual(E.resultsOf(r, "e1").map((x) => [x.id, x.raw]), [["r1", "14,3"], ["r9", "96"]]); assert.ok(r.items.r2.deleted); assert.equal(r.items.e1.changed, at(1));
  const again = copy(r); save(r, E.editable(r, "e1"), seenOf(r)); assert.deepEqual(r, again);
});
test("changed on another device while being edited: both versions kept", () => {
  const r = emptyRecords(); save(r, lab({ results: [hb] })); const d = E.editable(r, "e1");
  putItem(r, { ...r.items.e1, title: "theirs" }, at(1e8)); putItem(r, { ...r.items.r1, raw: "99" }, at(1e8)); save(r, { ...d, title: "mine", results: [{ ...d.results[0], raw: "15" }] }, d.seen);
  assert.deepEqual(live(r, "entry").map((e) => [e.title, e.conflictOf]), [["theirs", undefined], ["mine", "e1"]]); assert.deepEqual(live(r, "result").map((x) => [x.raw, x.conflictOf, x.entry]), [["99", undefined, "e1"], ["15", "r1", "e1"]]);
});
test("two devices add results to one report: all are kept", () => {
  const base = emptyRecords(); save(base, lab({ results: [hb] })); const a = copy(base), b = copy(base);
  for (const [r, id, name] of [[a, "ra", "TSH"], [b, "rb", "Ferritina"]]) { const d = E.editable(r, "e1"); d.results.push(row(id, name, "2")); save(r, d, d.seen); }
  const m = mergeRecords(base, a, b); assert.deepEqual(m.conflicts, []); assert.deepEqual(E.resultsOf(m.records, "e1").map((x) => x.id).sort(), ["r1", "ra", "rb"]);
});
test("a report deleted on one device while a result is added on the other: the result is still shown", () => {
  const base = emptyRecords(); save(base, lab({ results: [hb] })); const a = copy(base), b = copy(base);
  E.deleteEntry(a, "e1", seenOf(a)); assert.equal(live(a, "result").length, 0); const d = E.editable(b, "e1"); d.results.push(row("rb", "TSH", "2")); save(b, d, d.seen);
  const m = mergeRecords(base, a, b).records; assert.equal(m.items.e1.deleted, true); assert.deepEqual(E.lostResults(m).map((x) => x.id), ["rb"]);
});
test("deleting something that changed elsewhere is refused", () => {
  const r = emptyRecords(); save(r, lab({ results: [hb] })); const seen = seenOf(r); putItem(r, { ...r.items.r1, raw: "9" }, at(1e8)); assert.throws(() => E.deleteEntry(r, "e1", seen), /changed/); assert.ok(!r.items.e1.deleted);
});
test("an edit after the report was deleted elsewhere brings it back", () => {
  const r = emptyRecords(); save(r, lab({ results: [hb] })); const d = E.editable(r, "e1"); E.deleteEntry(r, "e1", d.seen); save(r, { ...d, title: "x" }, d.seen);
  assert.equal(live(r, "entry")[0].title, "x"); assert.equal(E.resultsOf(r, "e1").length, 1);
});

test("settings and own tests changed on two devices: the later one, no second version", () => {
  const base = emptyRecords(), a = copy(base), b = copy(base); E.remember(a, "Crea", "creatinine", at(1)); E.remember(b, "Crea", "urine-creatinine", at(2)); E.pin(a, "tsh", true, at(3)); E.pin(b, "tsh", false, at(1));
  for (const [x, y] of [[a, b], [b, a]]) { const m = mergeRecords(base, x, y); assert.deepEqual(m.conflicts, []); assert.equal(E.extras(m.records).names.crea, "urine-creatinine"); assert.deepEqual([...E.extras(m.records).pins], ["tsh"]); }
});

test("notes written before this version", () => {
  const r = emptyRecords(); putItem(r, { type: "note", id: "n1", text: "Knee pain\nafter walks" }, "2026-03-05T12:00:00.000Z");
  const [e] = E.entries(r); assert.deepEqual([e.kind, e.date, E.titleOf(e), e.labels, e.files], ["note", "2026-03-05", "Knee pain", [], []]);
  const d = E.editable(r, "n1"); assert.equal(d.title, ""); save(r, { ...d, labels: ["knee"] }, d.seen); assert.equal(r.items.n1.type, "entry"); assert.equal(r.items.n1.created, "2026-03-05T12:00:00.000Z"); assert.equal(live(r, "note").length, 0);
});
test("titles", () => {
  const long = "word ".repeat(40); assert.ok(E.titleOf({ kind: "note", text: long }).length <= 61); assert.equal(E.titleOf({ kind: "note", text: "" }), "Note"); assert.equal(E.titleOf({ kind: "visit", place: "Clinic", person: "Dr Rossi" }), "Visit, Dr Rossi"); assert.equal(E.titleOf({ kind: "visit", title: "Mine" }), "Mine");
});
test("tags: one spelling, renamed, joined and removed", () => {
  const r = emptyRecords(); save(r, lab({ labels: [" Cardiology ", "cardiology", "", "knee"] })); save(r, lab({ id: "e2", labels: ["CARDIOLOGY", "a  b"] }));
  assert.deepEqual(r.items.e1.labels, ["Cardiology", "knee"]); assert.deepEqual(r.items.e2.labels, ["Cardiology", "a b"]);
  E.renameLabel(r, "Cardiology", "Heart"); assert.deepEqual(r.items.e2.labels, ["Heart", "a b"]); E.renameLabel(r, "knee", "heart"); assert.deepEqual(r.items.e1.labels, ["Heart"]); E.renameLabel(r, "heart", "HEART"); assert.deepEqual(r.items.e1.labels, ["HEART"]);
  E.removeLabel(r, "heart"); assert.deepEqual(r.items.e1.labels, []); assert.equal(live(r, "entry").length, 2); assert.throws(() => save(r, lab({ id: "e3", labels: ["x".repeat(41)] })), /40/); assert.throws(() => E.renameLabel(r, "a b", " "), /name/);
});

test("results worth checking", () => {
  const r = emptyRecords(); save(r, lab({ id: "old", results: [row("o1", "Glucosio", "5,0", { unit: "mmol/L", test: "glucose" })] }));
  const codes = (more, date = "2025-01-01") => E.checkResult(r, { id: "n", entry: "new", date, ...row("n", "Glicemia", "90", { unit: "mg/dL", test: "glucose" }), ...more }).map((w) => w.code);
  assert.deepEqual(codes({}), []); assert.deepEqual(codes({ raw: "900" }), ["last"]); assert.deepEqual(codes({ raw: "9" }), ["last"]); assert.deepEqual(codes({ raw: "600", range: "70-100" }), ["range", "last"]); assert.deepEqual(codes({ raw: "90", unit: "furlongs" }), ["unit"]); assert.deepEqual(codes({ unit: "" }), ["no-unit"]);
  assert.deepEqual(codes({ raw: "90 H", range: "70-100" }), ["mark"]); assert.deepEqual(codes({ range: "1-2 / 3-4" }), ["no-range"]); assert.deepEqual(codes({ raw: "5,0", unit: "mmol/l" }, "2024-02-03"), ["again"]); assert.deepEqual(codes({ raw: "tracce" }), []); assert.deepEqual(codes({ raw: "10", range: "70-100" }), ["range", "last"]);
});

// ------------------------------------------------------------------ choosing between two versions
test("the second version can replace the first, keeping its results, or be dropped", () => {
  for (const use of [true, false]) {
    const r = emptyRecords(); save(r, lab({ results: [hb] })); const seen = E.editable(r, "e1").seen; r.items.e1 = { ...r.items.e1, text: "theirs", changed: at(50) };
    save(r, lab({ text: "mine", results: [hb] }), seen); const second = live(r, "entry").find((e) => e.conflictOf); assert.equal(second.text, "mine");
    if (use) E.useVersion(r, second.id); else E.dropVersion(r, second.id);
    const l = live(r, "entry"); assert.deepEqual(l.map((e) => [e.id, e.text, e.conflictOf]), [["e1", use ? "mine" : "theirs", undefined]]); assert.equal(E.resultsOf(r, "e1").length, 1);
  }
});
test("choosing a second version of a result brings it into the trend, also when the first is gone", () => {
  for (const gone of [false, true]) {
    const r = emptyRecords(); save(r, lab({ results: [hb] })); putItem(r, { ...r.items.r1, id: "x", raw: "15,2", conflictOf: "r1" }); if (gone) deleteItem(r, "r1");
    E.useVersion(r, "x"); assert.deepEqual(E.resultsOf(r, "e1").map((x) => [x.raw, x.conflictOf]), [["15,2", undefined]]);
  }
});
test("second versions of health items and old notes", () => {
  const r = emptyRecords(); putItem(r, { type: "allergy", id: "a", name: "Penicillin", reaction: "", text: "" }); putItem(r, { type: "allergy", id: "b", name: "Penicillin", reaction: "rash", text: "", conflictOf: "a" }); E.useVersion(r, "b"); assert.deepEqual(live(r, "allergy").map((i) => [i.id, i.reaction]), [["a", "rash"]]);
  putItem(r, { type: "note", id: "n", text: "one" }); putItem(r, { type: "note", id: "m", text: "two", conflictOf: "n" }); E.useVersion(r, "m"); assert.deepEqual(E.entries(r).map((e) => [e.id, e.text, e.conflictOf]), [["n", "two", undefined]]);
});
