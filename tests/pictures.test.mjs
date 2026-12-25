// Pictures of reports: what Apple's scanner misreads in the same way every time. The papers here are invented.
import test from "node:test";
import assert from "node:assert/strict";
import { suggest } from "../js/suggest.js";
import { unitOf } from "../js/catalogue.js";

const extra = { tests: [], names: {}, pins: new Set() }, X = [40, 220, 310, 400];
/** rows: cells of words; "word~70" was read with that certainty. */
const read = (rows, sure = false) => suggest({ v: 1, reader: sure ? "pdf" : "vision", sure, pages: [{ w: 595, h: 842, turn: 0, lines: [["Esame", "Risultato", "Unità", "Riferimento"], ...rows].map((cells, i) => cells.flatMap((t, c) => { let at = X[c]; return t.split(" ").filter(Boolean).map((x) => { const [word, q] = x.split("~"), w = word.length * 5.6, o = { t: word, x: at / 595, y: (140 + i * 20) / 842, w: w / 595, h: 11 / 842, c: Number(q || 90) }; at += w + 3; return o; }); })) }] }, extra);
const one = (...row) => { const s = read([row]); assert.equal(s.rows.length, 1, JSON.stringify(s)); return s.rows[0]; };

test("a unit read with i for l is the one that test uses", () => {
  for (const [name, unit, want] of [["Glicemia", "mg/di", "mg/dL"], ["Ferritina", "ng/mi", "ng/mL"], ["Ferritina", "ngimi", "ng/mL"], ["Vitamina B12", "pg/mI", "pg/mL"], ["Ferritina", "ngmL", "ng/mL"], ["TSH", "mUl/i", "mIU/L"]]) assert.equal(unitOf(unit, name === "Glicemia" ? "glucose" : { Ferritina: "ferritin", "Vitamina B12": "b12", TSH: "tsh" }[name]), want, unit);
  assert.equal(unitOf("mg/dL", "glucose"), null); assert.equal(unitOf("Wimi", "ferritin"), null); assert.equal(unitOf("", "ferritin"), null); assert.equal(unitOf("mg/di", "nope"), null);
  assert.equal(unitOf("mg/mi", "ferritin"), null, "another unit, not a misread one");
});
test("such rows are clear when the value was read well", () => {
  const r = one("Ferritina", "88", "ng/mi~30", "30 - 400"); assert.deepEqual([r.unit, r.range, r.clear, r.why], ["ng/mL", "30 - 400", true, []]);
  assert.equal(one("Glicemia~70", "92", "mg/di", "70 •~70 100").range, "70 - 100"); assert.equal(one("Glicemia~70", "92", "mg/di", "70 •~70 100").clear, true);
});
test("a doubtful value or end of the range still keeps the row out", () => {
  for (const row of [["Ferritina", "88~70", "ng/mL", "30 - 400"], ["Ferritina", "88", "ng/mL", "30 - 400~70"], ["Zonulinina~70", "88", "ng/mL", "30 - 400"]]) assert.equal(one(...row).clear, false, row.join(" "));
});
test("a dash that was lost is put back, and said", () => {
  const r = one("Ferritina", "88", "ng/mL", "30 400"); assert.equal(r.range, "30 - 400"); assert.equal(r.clear, false); assert.match(r.why.join(" "), /dash/);
  assert.equal(one("Ferritina", "88", "ng/mL", "400 30").range, "400 30");
});
test("real text is never changed", () => {
  const [r] = read([["Ferritina", "88", "ng/mi", "30 • 400"]], true).rows; assert.deepEqual([r.unit, r.range, r.clear], ["ng/mi", "30 • 400", false]);
});
