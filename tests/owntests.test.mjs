// The user's own tests and the names they matched: edited, undone, and joined to the list once it knows them.
import test from "node:test";
import assert from "node:assert/strict";
import { emptyRecords, putItem } from "../js/records.js";
import { saveEntry, extras, resultsOf, items, pin } from "../js/entries.js";
import { matchTest, testById, convert, TESTS } from "../js/catalogue.js";
import { read, search, trends } from "../js/views.js";
import { rowState } from "../js/tidy.js";
import { ownTests, saveTest, joinTest, deleteTest, matches, changeMatch, forgetMatch } from "../js/mytests.js";

const res = (id, name, raw, more = {}) => ({ id, name, raw, unit: "", range: "", note: "", ...more });
const start = (...results) => { const r = emptyRecords(); saveEntry(r, { id: "a", kind: "lab", date: "1/2/2026", labels: [], files: [], results }); return r; };
const id = (name, unit = "", extra) => { const m = matchTest(name, unit, extra); return m.options ? m.options.map((t) => t.id).sort() : m.test?.id ?? null; };

test("an own test gets a translation, a unit and a range, and saved results follow", () => {
  const r = start(res("x", "Zonulina", "61", { own: true })), own = "test:zonulina";
  saveTest(r, own, { name: "Zonulin", names: "Zonulina, Zonulina fecale", unit: "ng/mL", range: "M: < 60; F: < 50", group: "Stool" });
  const t = testById(own, extras(r)); assert.deepEqual([t.name, t.names, t.unit, t.group], ["Zonulin", ["Zonulina", "Zonulina fecale"], "ng/mL", "Stool"]);
  for (const n of ["zonulin", "ZONULINA", "Zonulina fecale"]) assert.equal(id(n, "", extras(r)), own, n);
  const x = read(resultsOf(r, "a")[0], extras(r)); assert.deepEqual([x.unit, x.rangeText, x.flag], ["ng/mL", "< 60", "high"]); assert.equal(trends(r, own)[0].unit, "ng/mL"); assert.equal(resultsOf(r, "a")[0].unit, "");
  assert.deepEqual(search(r, "zonulin").tests.map((y) => y.id), [own]); assert.deepEqual(search(r, "fecale").tests.map((y) => y.id), [own]);
});
test("the report's own range and unit always win", () => {
  const r = start(res("x", "Zonulina", "61", { own: true, unit: "ng/mL", range: "< 100" }), res("y", "Zonulina due", "61", { own: true, unit: "mg/L" })); saveTest(r, "test:zonulina", { name: "Zonulina", names: "", unit: "ng/mL", range: "< 60", group: "Other" }); saveTest(r, "test:zonulinadue", { name: "Zonulina due", names: "", unit: "ng/mL", range: "< 60", group: "Other" });
  const [x, y] = resultsOf(r, "a").map((z) => read(z, extras(r))); assert.equal(x.flag, null); assert.equal(x.rangeText, "< 100"); assert.equal(y.flag, null, "another unit than the range's"); assert.equal(y.unit, "mg/L");
});
test("what can't be saved says why, and changes nothing", () => {
  const r = start(res("x", "Zonulina", "61", { own: true }), res("y", "Istamina", "3", { own: true })), before = JSON.stringify(r.items), base = { name: "Zonulin", names: "", unit: "", range: "", group: "Other" };
  assert.throws(() => saveTest(r, "test:zonulina", { ...base, name: " " }), /name/); assert.throws(() => saveTest(r, "test:zonulina", { ...base, names: "Glicemia" }), /already.*Glucose/); assert.throws(() => saveTest(r, "test:zonulina", { ...base, names: "Istamina" }), /already/); assert.throws(() => saveTest(r, "test:zonulina", { ...base, range: "about ten" }), /range/);
  assert.equal(JSON.stringify(r.items), before);
});
test("an own test joins one on the list, with its results, names and pin", () => {
  const r = start(res("x", "Sideremia speciale", "80", { own: true, unit: "µg/dL" })); pin(r, "test:sideremiaspeciale", true); joinTest(r, "test:sideremiaspeciale", "iron");
  assert.equal(resultsOf(r, "a")[0].test, "iron"); assert.equal(items(r, "test").length, 0); assert.ok(extras(r).pins.has("iron")); assert.equal(extras(r).pins.has("test:sideremiaspeciale"), false); assert.equal(id("Sideremia speciale", "µg/dL", extras(r)), "iron");
  assert.equal(resultsOf(r, "a")[0].name, "Sideremia speciale");
});
test("own tests the list knows by now are offered to join, only where the unit fits", () => {
  const r = emptyRecords(); for (const [n, unit] of [["Zinco", "µg/dL"], ["Rame", "furlongs"], ["Zonulina", ""]]) { putItem(r, { type: "test", id: `test:${n.toLowerCase()}`, name: n, group: "Other" }); }
  saveEntry(r, { id: "a", kind: "lab", date: "1/2/2026", labels: [], files: [], results: [res("x", "Zinco", "80", { unit: "µg/dL", test: "test:zinco" }), res("y", "Rame", "80", { unit: "furlongs", test: "test:rame" }), res("z", "Zonulina", "8", { test: "test:zonulina" })] });
  assert.deepEqual(ownTests(r).map((o) => [o.test.name, o.count, o.known?.id ?? null]), [["Rame", 1, null], ["Zinco", 1, "zinc"], ["Zonulina", 1, null]]);
  assert.equal(id("Zinco", "µg/dL", extras(r)), "test:zinco", "until then, new results stay with the earlier ones");
  assert.throws(() => deleteTest(r, "test:zinco"), /results/); joinTest(r, "test:zinco", "zinc"); assert.equal(id("Zinco", "", extras(r)), "zinc");
});
test("a wrong match can be changed or forgotten, with the results saved under it", () => {
  const r = start(res("x", "Marcatore XY", "80", { unit: "µg/dL", test: "iron" }), res("y", "Ferro", "81", { unit: "µg/dL" }));
  assert.deepEqual(matches(r).map((m) => [m.name, m.test.id, m.count]), [["Marcatore XY", "iron", 1]]);
  changeMatch(r, "marcatorexy", "ferritin"); assert.deepEqual(resultsOf(r, "a").map((x) => x.test), ["ferritin", "iron"]); assert.equal(id("Marcatore XY", "", extras(r)), "ferritin");
  forgetMatch(r, "marcatorexy"); assert.deepEqual(matches(r), []); assert.equal(id("Marcatore XY", "", extras(r)), null); assert.equal(resultsOf(r, "a")[0].test, "ferritin");
});
test("while the user is choosing again, a row isn't saved", () => {
  const r = start(res("x", "Marcatore XY", "80", { unit: "µg/dL", test: "iron" })), x = res("n", "Marcatore XY", "90", { unit: "µg/dL", edited: true });
  assert.equal(rowState(r, x, { entry: "b", date: "2026-03-01" }).test.id, "iron"); const s = rowState(r, { ...x, choosing: true, accepted: true }, { entry: "b", date: "2026-03-01" }); assert.equal(s.use, false); assert.equal(s.test, null);
});
test("common Italian tests are on the list, in the unit reports use", () => {
  const all = { "PDW": "fL", "Piastrinocrito": "%", "Granulociti immaturi": "%", "Eritroblasti": "%", "Colinesterasi": "U/L", "Amilasi pancreatica": "U/L", "Ammonio": "µg/dL", "Acidi biliari": "µmol/L", "Clearance creatinina": "mL/min", "Cistatina C": "mg/L", "Alfa 1 globuline": "%", "Alfa 2 globuline": "g/dL", "Beta 1 globuline": "%", "Gamma globuline": "%", "Rapporto A/G": "",
    "Immunoglobuline IgG": "mg/dL", "IgA": "mg/dL", "IgE totali": "UI/mL", "Complemento C3": "mg/dL", "Fattore reumatoide": "UI/mL", "Anticorpi anti nucleo": "", "Anti-transglutaminasi IgA": "U/mL", "Titolo antistreptolisinico": "UI/mL", "Aptoglobina": "mg/dL", "Ceruloplasmina": "mg/dL", "Colesterolo VLDL": "mg/dL", "Apolipoproteina A1": "mg/dL", "Indice HOMA": "", "Peptide C": "ng/mL", "Fruttosamina": "µmol/L",
    "Vitamina B6": "µg/L", "Vitamina A": "µg/dL", "Vitamina E": "mg/L", "Zinco": "µg/dL", "Rame": "µg/dL", "Selenio": "µg/L", "T4 totale": "µg/dL", "Tireoglobulina": "ng/mL", "Calcitonina": "pg/mL", "Progesterone": "ng/mL", "DHEA-S": "µg/dL", "Androstenedione": "ng/mL", "ACTH": "pg/mL", "Aldosterone": "pg/mL", "Renina": "µUI/mL", "Ormone della crescita": "ng/mL", "Somatomedina C": "ng/mL", "Beta HCG": "mUI/mL",
    "Calcio ionizzato": "mmol/L", "Osmolalità": "mOsm/kg", "Acido lattico": "mmol/L", "Procalcitonina": "ng/mL", "Interleuchina 6": "pg/mL", "Attività protrombinica": "%", "Antitrombina III": "%", "Proteina C coagulativa": "%", "Proteina S": "%", "Troponina I": "ng/L", "Mioglobina": "ng/mL", "CK-MB": "ng/mL", "CEA": "ng/mL", "CA 19-9": "U/mL", "CA 125": "U/mL", "Alfafetoproteina": "ng/mL", "PSA libero/totale": "%",
    "HBsAg": "", "Anti-HCV": "", "Toxoplasma IgG": "UI/mL", "Calprotectina fecale": "µg/g", "Sangue occulto": "", "Corpi chetonici": "mg/dL", "Nitriti": "", "Urobilinogeno": "mg/dL", "Cellule epiteliali": "/µL", "Batteri": "/µL", "Proteinuria 24 ore": "mg/24h", "Calciuria": "mg/24h", "Altezza": "cm", "Indice di massa corporea": "kg/m²", "Saturazione ossigeno": "%", "Capacità ferro legante totale": "µg/dL", "Gruppo sanguigno": "" };
  for (const [n, u] of Object.entries(all)) assert.equal(typeof id(n, u), "string", `${n} ${u}: ${id(n, u)}`);
  assert.equal(id("Proteina C reattiva"), "crp"); assert.equal(id("PCT", "ng/mL"), "procalcitonin"); assert.equal(id("PCT", "%"), "plateletcrit"); assert.ok(TESTS.length >= 200, String(TESTS.length)); assert.equal(id("Beta 2 microglobulina"), "beta2-microglobulin");
});
test("a known unit without a safe conversion is kept, never converted", () => {
  assert.equal(convert("zinc", 80, "µg/dL", "µmol/L"), null); assert.equal(convert("zinc", 80, "µmol/L", "µg/dL"), null); assert.equal(convert("zinc", 80, "µmol/L", "µmol/L"), 80);
});
