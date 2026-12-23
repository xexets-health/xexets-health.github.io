import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../js/views.js";
import { saveEntry, saveHealth, pin, KINDS } from "../js/entries.js";
import { emptyRecords, putItem, deleteItem } from "../js/records.js";

const now = new Date(2026, 11, 22, 12); let n = 0;
const add = (r, date, results = [], more = {}) => { const id = `e${++n}`; saveEntry(r, { id, kind: "lab", date, title: "", labels: [], place: "", person: "", text: "", results: results.map(([name, raw, unit = "", range = "", x = {}], i) => ({ id: `${id}r${i}`, name, raw, unit, range, note: "", ...x })), ...more }, {}, { now }); return id; };
const glu = (raw, unit, range) => ["Glicemia", raw, unit, range];

test("one trend in the newest result's unit, with converted points labelled", () => {
  const r = emptyRecords(); add(r, "2024-01-01", [glu("5,0", "mmol/L", "3,9 - 5,5")]); add(r, "2025-01-01", [glu("110", "mg/dL", "70-100")]);
  const [t, ...more] = V.trends(r, "glucose"); assert.equal(more.length, 0); assert.equal(t.unit, "mg/dL");
  assert.deepEqual(t.points.map((p) => [p.date, p.shown, p.converted, p.flag, p.raw, p.from]), [["2024-01-01", "90", true, null, "5,0", "mmol/L"], ["2025-01-01", "110", false, "high", "110", "mg/dL"]]);
  assert.ok(Math.abs(t.points[0].range.low - 70.3) < 0.1 && Math.abs(t.points[0].range.high - 99.1) < 0.1); assert.deepEqual(t.units, ["mg/dL", "mmol/L"]);
  assert.deepEqual(V.trends(r, "glucose", "mmol/L")[0].points.map((p) => p.shown), ["5,0", "6.11"]);
});
test("units that can't be converted make separate trends", () => {
  const r = emptyRecords(); add(r, "2024-01-01", [["Lp(a)", "30", "mg/dL"]]); add(r, "2025-01-01", [["Lp(a)", "70", "nmol/L"]]); add(r, "2025-02-01", [["Lp(a)", "71", "nmol/l"]]);
  assert.deepEqual(V.trends(r, "lpa").map((t) => [t.unit, t.points.length]), [["nmol/l", 2], ["mg/dL", 1]]);
});
test("text results and '<' values are listed, never plotted as plain numbers", () => {
  const r = emptyRecords(); add(r, "2024-01-01", [["CRP", "<0,3", "mg/L"]]); add(r, "2025-01-01", [["CRP", "negativo"]]); add(r, "2025-02-01", [["CRP", "2", "mg/L"]]);
  const [t] = V.trends(r, "crp"); assert.deepEqual(t.points.map((p) => p.sign), ["<", ""]); assert.deepEqual(t.other.map((p) => p.raw), ["negativo"]);
  assert.equal(V.trends(r, "crp", "mg/dL")[0].points[0].shown, "<0.030");
});
test("an unresolved second version, and a result without its report, stay out of trends and overview", () => {
  const r = emptyRecords(), a = add(r, "2024-01-01", [glu("90", "mg/dL")]); putItem(r, { ...r.items[`${a}r0`], id: "copy", raw: "900", conflictOf: `${a}r0` }); putItem(r, { ...r.items[`${a}r0`], id: "lost", raw: "901", entry: "gone" });
  assert.deepEqual(V.trends(r, "glucose")[0].points.map((p) => p.raw), ["90"]); assert.equal(V.overview(r, now).flagged.length + V.overview(r, now).groups.flatMap((g) => g.tests).length, 1);
});
test("overview: flagged, then pinned, then by group; each test once", () => {
  const r = emptyRecords(); add(r, "2023-05-01", [["Ferritina", "96", "µg/L", "30-400"], ["TSH", "9", "mIU/L", "0,4-4"]]); add(r, "2026-11-12", [["TSH", "2,1", "mIU/L", "0,4-4"], ["Emoglobina", "12", "g/dL", "13-17"], ["Piastrine", "236", "10^3/uL"], ["VES", "30 *", "mm/h"], ["ALT", "20", "U/L"]], { place: "Lab A" });
  pin(r, "ferritin", true); pin(r, "haemoglobin", true); const o = V.overview(r, now);
  assert.deepEqual(o.flagged.map((x) => [x.test.id, x.latest.flag]), [["haemoglobin", "low"], ["esr", "marked"]]); assert.deepEqual(o.pinned.map((x) => [x.test.id, x.years]), [["ferritin", 3]]);
  assert.deepEqual(o.groups.map((g) => [g.name, g.tests.map((x) => x.test.id)]), [["Blood count", ["platelets"]], ["Liver", ["alt"]], ["Thyroid", ["tsh"]]]); assert.equal(o.groups[2].tests[0].points.length, 2); assert.equal(o.groups[2].tests[0].years, 0);
  assert.deepEqual([o.latest.entry.title, o.latest.results, o.latest.flagged], ["Blood test, Lab A", 5, 2]);
});
test("two results on one date: the later one in the report shows, both are listed", () => {
  const r = emptyRecords(); add(r, "2026-01-01", [glu("90", "mg/dL"), glu("140", "mg/dL")]); const o = V.overview(r, now); assert.equal(o.groups[0].tests[0].latest.raw, "140"); assert.equal(V.trends(r, "glucose")[0].points.length, 2);
});
test("a partial date sorts at its start", () => {
  const r = emptyRecords(); for (const d of ["2024-02-01", "2024", "2024-02", "2023-12-31"]) add(r, d, [glu("90", "mg/dL")]);
  assert.deepEqual(V.trends(r, "glucose")[0].points.map((p) => p.date), ["2023-12-31", "2024", "2024-02", "2024-02-01"]);
});
test("health summary shows what is current", () => {
  const r = emptyRecords(); const h = (id, more) => saveHealth(r, { id, ...more }, {}, { now });
  h("a", { type: "medication", name: "Old", until: "2020" }); h("b", { type: "medication", name: "Now", since: "2020" }); h("c", { type: "medication", name: "This year", until: "2026" }); h("d", { type: "condition", name: "Asthma" }); add(r, "2022-05-09", [], { kind: "vaccination", title: "Tetanus" });
  const o = V.overview(r, now).health; assert.deepEqual(o.medications.map((x) => x.name), ["Now", "This year"]); assert.deepEqual(o.conditions.map((x) => x.name), ["Asthma"]); assert.deepEqual(o.allergies, []); assert.deepEqual(o.vaccinations.map((x) => x.title), ["Tetanus"]); assert.equal(o.past, 1);
});

test("timeline: newest first by year, with every filter together", () => {
  const r = emptyRecords(); add(r, "2024-01-01", [["Emoglobina", "12", "g/dL", "13-17"]], { labels: ["heart", "a"], place: "Lab A" }); add(r, "2026-03-01", [], { kind: "visit", labels: ["heart"], person: "Dr Rossi" }); add(r, "2026-02", [], { labels: ["heart", "a"], place: "Lab B" });
  const ids = (f) => V.timeline(r, f).map((y) => [y.year, y.entries.map((e) => e.entry.date)]);
  assert.deepEqual(ids({}), [["2026", ["2026-03-01", "2026-02"]], ["2024", ["2024-01-01"]]]); assert.deepEqual(ids({ kind: "lab" }).map((y) => y[0]), ["2026", "2024"]); assert.deepEqual(ids({ labels: ["heart", "a"], kind: "lab", year: "2024" }), [["2024", ["2024-01-01"]]]); assert.deepEqual(ids({ labels: ["HEART"], kind: "visit" }), [["2026", ["2026-03-01"]]]); assert.deepEqual(ids({ place: "Lab B" }), [["2026", ["2026-02"]]]); assert.deepEqual(ids({ text: "rossi" }), [["2026", ["2026-03-01"]]]);
  const e = V.timeline(r, { year: "2024" })[0].entries[0]; assert.deepEqual([e.results, e.flagged], [1, 1]);
});
test("search by any name of a test, tags, files and text, ignoring accents", () => {
  const r = emptyRecords(); add(r, "2024-01-01", [["HGB", "14", "g/dL"]]); add(r, "2024-02-01", [], { kind: "letter", text: "Perché è così", labels: ["ginocchio"], files: [{ id: "f", name: "risonanza.pdf", kind: "pdf", size: 1 }] }); saveHealth(r, { id: "m", type: "medication", name: "Ibuprofen" }, {}, { now });
  const s = (t) => { const x = V.search(r, t); return [x.tests.map((t) => t.id).join(), x.entries.map((e) => e.entry.kind).join(), x.health.map((h) => h.name).join()]; };
  assert.deepEqual(s("emoglobina"), ["haemoglobin", "lab", ""]); assert.deepEqual(s("Haemoglobin"), ["haemoglobin", "lab", ""]); assert.deepEqual(s("perche cosi"), ["", "letter", ""]); assert.deepEqual(s("GINOCCHIO"), ["", "letter", ""]); assert.deepEqual(s("risonanza"), ["", "letter", ""]); assert.deepEqual(s("ibu"), ["", "", "Ibuprofen"]); assert.deepEqual(s("  "), ["", "", ""]); assert.deepEqual(s("nothing"), ["", "", ""]);
});
test("search shows the words it found inside a document, with accents, ligatures and split words", async () => {
  const { setText } = await import("../js/entries.js"), r = emptyRecords(), id = add(r, "2024", [], { kind: "letter", title: "Lettera", files: [{ id: "f1", name: "a.pdf", kind: "pdf", size: 1 }] });
  setText(r, "f1", id, `${"Testo inventato. ".repeat(30)}Si consiglia proﬁlo tiroideo, perché la funzionalità epa-\ntica è nella norma. ${"Altro. ".repeat(4000)}ultimaparola`);
  const f = (text) => V.timeline(r, { text })[0]?.entries[0]?.found;
  const a = f("profilo"); assert.equal(a.hit, "profilo"); assert.ok(a.before.length < 60 && a.after.length < 120 && a.from === "a.pdf");
  assert.equal(f("FUNZIONALITA perche").hit, "funzionalità"); assert.ok(V.timeline(r, { text: "epatica" }).length === 1); assert.ok(f("ultimaparola")); assert.equal(f("lettera"), undefined); assert.equal(f("lettera assente"), undefined);
});
test("needs scanning: pictures, and PDFs known to hold scans; not text PDFs, scanned files or damaged ones", async () => {
  const { setText } = await import("../js/entries.js"), r = emptyRecords(), kinds = { f1: "image/jpeg", f2: "pdf", f3: "pdf", f4: "pdf", f5: "image/png", f6: "pdf" }, id = {};
  for (const [f, kind] of Object.entries(kinds)) id[f] = add(r, "2024", [], { kind: "letter", files: [{ id: f, name: f, kind, size: 1 }] });
  setText(r, "f2", id.f2, "part", "scan"); setText(r, "f3", id.f3, "all"); setText(r, "f5", id.f5, "words", "scanned"); setText(r, "f6", id.f6, "", "failed");
  assert.deepEqual(V.toScan(r).map((x) => x.file.id).sort(), ["f1", "f2"]); assert.deepEqual(V.timeline(r)[0].entries.filter((e) => e.scan).map((e) => e.entry.id).sort(), [id.f1, id.f2].sort());
});
test("every type of record can be filtered", () => { const r = emptyRecords(); for (const kind of Object.keys(KINDS)) add(r, "2024", [], { kind }); for (const kind of Object.keys(KINDS)) assert.equal(V.timeline(r, { kind })[0].entries.length, 1); });
