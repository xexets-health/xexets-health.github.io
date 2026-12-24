// Ranges given for men and for women: which part counts, in the text, in a document's table, and for results saved before.
import test from "node:test";
import assert from "node:assert/strict";
import { readRange, rangeFor, bySex } from "../js/values.js";
import { suggest } from "../js/suggest.js";
import { emptyRecords } from "../js/records.js";
import { saveEntry, extras, setSetting, resultsOf, checkResult } from "../js/entries.js";
import { read, overview } from "../js/views.js";

const ends = (t, sex) => { const r = readRange(t, { sex }); return r && [r.low, r.high]; };
test("the part for one sex, however it is written", () => {
  for (const t of ["Uomo: 13,0 - 17,5 Donna: 12,0 - 16,0", "Uomini 13,0-17,5; Donne 12,0-16,0", "M: 13.0 - 17.5 F: 12.0 - 16.0", "M 13,0-17,5 / F 12,0-16,0", "Donne: 12,0 - 16,0 Uomini: 13,0 - 17,5", "(M) 13,0 - 17,5 (F) 12,0 - 16,0", "13,0 - 17,5 (M) 12,0 - 16,0 (F)", "Male 13.0-17.5, Female 12.0-16.0", "Men: 13.0 to 17.5; Women: 12.0 to 16.0", "MASCHI: 13,0 - 17,5\nFEMMINE: 12,0 - 16,0",
    "Uomo: 13,0 - 17,5 g/dL Donna: 12,0 - 16,0 g/dL", "Uomini adulti: 13,0 - 17,5; Donne adulte: 12,0 - 16,0", "Bambini: 11,0 - 14,0 Uomini: 13,0 - 17,5 Donne: 12,0 - 16,0", "M = 13,0 - 17,5 - F = 12,0 - 16,0", "Valori: M 13,0-17,5 F 12,0-16,0"]) {
    assert.deepEqual(ends(t, "M"), [13, 17.5], t); assert.deepEqual(ends(t, "F"), [12, 16], t); assert.equal(ends(t, ""), null, t); assert.equal(bySex(t), true, t);
  }
  assert.deepEqual(ends("Uomo: < 50 Donna: < 35", "M"), [null, 50]); assert.deepEqual(ends("Uomini fino a 40, donne fino a 32", "F"), [null, 32]); assert.deepEqual(ends("Uomini e donne: 4 - 10", "F"), [4, 10]);
  assert.equal(rangeFor("Uomo: 13,0 - 17,5 Donna: 12,0 - 16,0", { sex: "M" }), "13,0 - 17,5"); assert.equal(rangeFor("4,00 - 10,00", { sex: "M" }), "4,00 - 10,00"); assert.equal(rangeFor("negativo", { sex: "M" }), "negativo");
});
test("when it isn't clear whose range it is, none is used", () => {
  for (const t of ["0-5 anni 10 - 12; M 13 - 17; F 12 - 16", "M 13 - 17 F", "Uomini 20-50 anni: 13 - 17 Donne: 12 - 16", "Uomini 13 - 17 Uomini 14 - 18", "Donne: 12 - 16", "max 40", "F1 - F2"]) if (t !== "max 40") assert.equal(ends(t, "M"), null, t);
  assert.deepEqual(ends("max 40", "M"), [null, 40]); assert.equal(bySex("4 - 10"), false); assert.equal(bySex("negativo"), false);
});

const HEAD = [[40, 140, "Esame"], [220, 140, "Risultato"], [310, 140, "Unità"], [400, 140, "Valori di riferimento"]];
const reading = (texts) => { const lines = new Map(); for (const [x, y, t] of texts) { let at = x; for (const w of t.split(" ")) { const width = w.length * 5.6; lines.set(y, [...(lines.get(y) || []), { t: w, x: at / 595, y: (y - 9) / 842, w: width / 595, h: 11 / 842, c: 100 }]); at += width + 3; } }
  return { v: 1, reader: "pdf", sure: true, pages: [{ w: 595, h: 842, turn: 0, lines: [...lines].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a.x - b.x)) }] }; };
const rows = (texts, sex = "M") => { const s = suggest(reading(texts), { tests: [], names: {}, pins: new Set(), sex }); return Object.assign(s.rows.map((r) => [r.name, r.raw, r.range, r.clear]), { left: s.left }); };
const NEXT = [[40, 220, "Glicemia"], [220, 220, "92"], [310, 220, "mg/dL"], [400, 220, "70 - 100"]], GLUCOSE = ["Glicemia", "92", "70 - 100", true];
test("a table with both ranges on one line, over two lines, and around the row", () => {
  const hb = (y) => [[40, y, "Emoglobina"], [220, y, "14,1"], [310, y, "g/dL"]], want = (range) => [["Emoglobina", "14,1", range, true], GLUCOSE];
  const one = [...HEAD, ...hb(160), [400, 160, "M: 13,0 - 17,5 F: 12,0 - 16,0"], ...NEXT]; assert.deepEqual([...rows(one)], want("13,0 - 17,5")); assert.deepEqual([...rows(one, "F")], want("12,0 - 16,0"));
  const under = [...HEAD, ...hb(160), [400, 160, "Uomo: 13,0 - 17,5"], [400, 174, "Donna: 12,0 - 16,0"], ...NEXT]; assert.deepEqual([...rows(under)], want("13,0 - 17,5")); assert.deepEqual([...rows(under, "F")], want("12,0 - 16,0")); assert.equal(rows(under).left.length, 0);
  const apart = [...HEAD, ...hb(160), [385, 160, "Uomo"], [440, 160, "13,0 - 17,5"], [385, 174, "Donna"], [440, 174, "12,0 - 16,0"], ...NEXT]; assert.deepEqual([...rows(apart)], want("13,0 - 17,5"));
  const around = [...HEAD, [40, 160, "Leucociti"], [220, 160, "5,20"], [310, 160, "10^3/µL"], [400, 160, "4,00 - 10,00"], [400, 188, "Uomini: 13,0 - 17,5"], ...hb(195), [400, 202, "Donne: 12,0 - 16,0"], ...NEXT.map(([x, y, t]) => [x, y + 10, t])];
  assert.deepEqual([...rows(around)], [["Leucociti", "5,20", "4,00 - 10,00", true], ...want("13,0 - 17,5")]);
});
test("without headings too", () => {
  const t = [[40, 160, "Emoglobina"], [220, 160, "14,1"], [310, 160, "g/dL"], [400, 160, "Uomo: 13,0 - 17,5"], [400, 174, "Donna: 12,0 - 16,0"], ...NEXT];
  assert.deepEqual([...rows(t)], [["Emoglobina", "14,1", "13,0 - 17,5", true], GLUCOSE]); assert.deepEqual([...rows(t, "F")][0][2], "12,0 - 16,0");
});
test("without a sex, the whole text stays and nothing is flagged by it", () => {
  const t = [...HEAD, [40, 160, "Emoglobina"], [220, 160, "12,5"], [310, 160, "g/dL"], [400, 160, "M: 13,0 - 17,5 F: 12,0 - 16,0"]]; assert.equal([...rows(t, "")][0][2], "M: 13,0 - 17,5 F: 12,0 - 16,0");
});
test("results saved before with both ranges follow the setting", () => {
  const r = emptyRecords(); saveEntry(r, { id: "a", kind: "lab", date: "1/2/2026", labels: [], files: [], results: [{ id: "x", name: "Emoglobina", raw: "12,5", unit: "g/dL", range: "Uomo: 13,0 - 17,5 Donna: 12,0 - 16,0", note: "", test: "haemoglobin" }] });
  assert.equal(extras(r).sex, "M"); const x = () => read(resultsOf(r, "a")[0], extras(r)); assert.equal(x().flag, "low"); assert.equal(x().rangeText, "13,0 - 17,5"); assert.equal(overview(r).flagged.length, 1);
  assert.equal(checkResult(r, resultsOf(r, "a")[0]).some((w) => w.code === "no-range"), false);
  setSetting(r, "sex", "F"); assert.equal(x().flag, null); assert.equal(overview(r).flagged.length, 0); setSetting(r, "sex", ""); assert.equal(x().flag, null); assert.equal(x().rangeText, "Uomo: 13,0 - 17,5 Donna: 12,0 - 16,0");
  assert.equal(resultsOf(r, "a")[0].range, "Uomo: 13,0 - 17,5 Donna: 12,0 - 16,0");
});
