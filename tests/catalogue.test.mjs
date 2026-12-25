import test from "node:test";
import assert from "node:assert/strict";
import { TESTS, SHARED, plainName, matchTest, likelyUnit, readUnit, convert, showConverted, testById } from "../js/catalogue.js";

const id = (name, unit = "", extra) => { const m = matchTest(name, unit, extra); return m.options ? m.options.map((t) => t.id).sort() : m.test?.id ?? null; };

test("English and Italian names, and abbreviations, are one test", () => {
  for (const [want, ...names] of [["haemoglobin", "Emoglobina", "Haemoglobin", "Hemoglobin", "Hb", "HGB", " EMOGLOBINA ", "Emoglobina (HGB)"], ["hba1c", "Emoglobina glicata", "HbA1c", "Hb A1c", "Emoglobina glicosilata"], ["ggt", "Gamma GT", "γ-GT", "GGT", "gamma-glutamiltransferasi"],
    ["vitamin-d", "Vitamina D", "25-OH Vitamina D", "Vitamin D (25-OH)", "25-idrossivitamina D"], ["total-cholesterol", "Colesterolo totale", "Cholesterol", "Colesterolo"], ["hdl", "HDL", "Colesterolo HDL", "HDL cholesterol"], ["ldl", "LDL", "Colesterolo LDL"],
    ["alt", "ALT", "GPT", "ALT (GPT)", "Alanina aminotransferasi"], ["ast", "AST", "GOT", "AST (GOT)"], ["tsh", "TSH", "Tireotropina"], ["ft4", "FT4", "T4 libero", "Free T4", "Tiroxina libera"], ["platelets", "Piastrine", "PLT", "Platelets"], ["esr", "VES", "ESR"], ["crp", "PCR", "Proteina C reattiva", "CRP"], ["psa", "PSA", "PSA totale"], ["iron", "Sideremia", "Ferro", "Iron"], ["glucose", "Glicemia"], ["pulse", "Frequenza cardiaca"]])
    for (const n of names) assert.equal(id(n, want === "haemoglobin" ? "g/dL" : ""), want, n);
});
test("similar tests stay apart, and nothing is matched by likeness", () => {
  assert.equal(id("Testosterone libero"), "free-testosterone"); assert.equal(id("Testosterone totale"), "testosterone"); assert.deepEqual(id("Azotemia", "mg/dL"), ["bun", "urea"]); assert.equal(id("Azotemia", "mmol/L"), "urea"); assert.equal(id("Attività protrombinica", "%"), "pt-activity"); assert.equal(convert("egfr", 90, "mL/min", "mL/min/1.73m²"), null); assert.equal(id("BUN"), "bun"); assert.equal(id("1,25-OH Vitamina D"), null); assert.equal(id("PSA libero"), "free-psa");
  for (const n of ["Emoglobin", "Colesterolo LDL ossidato", "", "xyz"]) assert.equal(id(n), null, n);
});
test("a name with two meanings is settled by its unit, or asked about", () => {
  assert.deepEqual(id("Creatinina"), ["creatinine", "urine-creatinine"]); assert.deepEqual(id("Creatinina", "mg/dL"), ["creatinine", "urine-creatinine"]); assert.equal(id("Creatinina", "µmol/L"), "creatinine"); assert.equal(id("Creatinina urinaria"), "urine-creatinine");
  assert.equal(id("Neutrofili", "%"), "neutrophils-pct"); assert.equal(id("Neutrofili", "10^3/uL"), "neutrophils"); assert.deepEqual(id("Neutrofili"), ["neutrophils", "neutrophils-pct"]); assert.equal(id("Neutrofili %"), "neutrophils-pct");
  assert.deepEqual(id("Testosterone"), ["free-testosterone", "testosterone"]); assert.equal(id("Testosterone", "ng/mL"), "testosterone");
});
test("the user's own tests and remembered names", () => {
  const extra = { tests: [{ id: "abc", name: "Zonulina", group: "Other" }], names: { [plainName("Creatinina")]: "creatinine", [plainName("Crea")]: "creatinine", [plainName("Gone")]: "deleted" } };
  assert.equal(id("zonulina", "", extra), "abc"); assert.deepEqual(id("Creatinina", "", extra), ["creatinine", "urine-creatinine"]); assert.equal(id("CREA", "", extra), "creatinine"); assert.equal(id("Gone", "", extra), null);
  assert.equal(id("Creatinina", "g/L", extra), "urine-creatinine");   // only one of the two is given in g/L
  assert.equal(testById("abc", extra).name, "Zonulina"); assert.equal(testById("tsh").name, "TSH"); assert.equal(testById("nope"), null);
});
test("no name belongs to two tests unless listed as shared", () => {
  const seen = new Map(); for (const t of TESTS) for (const n of new Set([t.name, ...t.names].map(plainName))) { if (seen.has(n)) assert.ok(SHARED.has(n), `${n}: ${seen.get(n)}, ${t.id}`); seen.set(n, t.id); }
  assert.equal(new Set(TESTS.map((t) => t.id)).size, TESTS.length); assert.ok(TESTS.length >= 80, `${TESTS.length}`);
  for (const t of TESTS) for (const u of Object.keys(t.units || {})) assert.equal(readUnit(u), u, `${t.id} ${u}`);
});
test("units however they are written", () => {
  for (const [want, ...all] of [["mg/dL", "mg/dl", "MG/DL", "mg / dL"], ["µg/dL", "ug/dL", "mcg/dl", "μg/dL", "µg/dl"], ["10³/µL", "10^3/uL", "x10³/µL", "10*3/mmc", "migliaia/mmc", "K/uL", "x10^3/µl", "10e3/uL", "10^3/mm3", "mila/mmc"], ["10⁹/L", "10^9/L", "x 10^9/l", "10*9/L"], ["10⁶/µL", "10^6/uL", "milioni/mmc", "M/uL"], ["10¹²/L", "10^12/L"], ["/µL", "/mmc", "/mm3", "cell/µL"], ["U/L", "u/l", "UI/L", "IU/L", "UI/l"], ["µIU/mL", "uUI/ml", "µU/mL", "microU/mL"], ["mIU/L", "mUI/L", "mU/L"], ["mmol/L", "mmol/l"], ["mEq/L", "meq/l"], ["fL", "fl"], ["%"], ["mL/min/1.73m²", "ml/min/1.73 m2", "mL/min/1,73m^2"], ["mm/h", "mm/ora", "mm/1h"], ["mmol/mol"], ["mmHg", "mm Hg"], ["kg", "Kg"], ["bpm", "battiti/min"]])
    for (const u of all) assert.equal(readUnit(u), want, u);
  assert.equal(readUnit("furlongs"), "furlongs"); assert.equal(readUnit(""), "");
});
test("published worked values", () => {
  for (const [t, a, from, b, to, near = 0.006] of [["glucose", 100, "mg/dL", 5.55, "mmol/L"], ["total-cholesterol", 200, "mg/dL", 5.17, "mmol/L"], ["triglycerides", 150, "mg/dL", 1.69, "mmol/L"], ["creatinine", 1, "mg/dL", 88.4, "µmol/L"], ["urea", 40, "mg/dL", 6.66, "mmol/L"], ["uric-acid", 6, "mg/dL", 356.9, "µmol/L"], ["bilirubin", 1, "mg/dL", 17.1, "µmol/L"],
    ["calcium", 10, "mg/dL", 2.5, "mmol/L"], ["magnesium", 2, "mg/dL", 0.823, "mmol/L"], ["phosphate", 3.5, "mg/dL", 1.13, "mmol/L"], ["iron", 100, "µg/dL", 17.9, "µmol/L"], ["vitamin-d", 30, "ng/mL", 75, "nmol/L"], ["b12", 500, "pg/mL", 369, "pmol/L"], ["folate", 10, "ng/mL", 22.65, "nmol/L"], ["ft4", 1, "ng/dL", 12.87, "pmol/L"], ["ft4", 10, "pg/mL", 12.87, "pmol/L"], ["ft3", 3, "pg/mL", 4.61, "pmol/L"],
    ["testosterone", 500, "ng/dL", 17.35, "nmol/L"], ["oestradiol", 100, "pg/mL", 367, "pmol/L"], ["cortisol", 10, "µg/dL", 276, "nmol/L"], ["hba1c", 6.5, "%", 47.5, "mmol/mol"], ["hba1c", 53, "mmol/mol", 7, "%"], ["haemoglobin", 14, "g/dL", 140, "g/L"], ["crp", 0.5, "mg/dL", 5, "mg/L"], ["tsh", 2, "µIU/mL", 2, "mIU/L"], ["ferritin", 96, "ng/mL", 96, "µg/L"], ["platelets", 236, "10³/µL", 236, "10⁹/L"], ["platelets", 236000, "/µL", 236, "10⁹/L"], ["red-cells", 4.8, "10⁶/µL", 4.8, "10¹²/L"], ["sodium", 140, "mEq/L", 140, "mmol/L"]]) {
    const got = convert(t, a, from, to); assert.ok(Math.abs(got / b - 1) < near, `${t}: ${a} ${from} = ${got}, expected ${b} ${to}`);
  }
});
test("every conversion works there and back", () => {
  const sure = (t) => Object.keys(t.units || {}).filter((u) => t.units[u] !== null);
  for (const t of TESTS) for (const a of sure(t)) for (const b of sure(t)) { const x = convert(t.id, convert(t.id, 7.3, a, b), b, a); assert.ok(Math.abs(x - 7.3) < 1e-9, `${t.id} ${a} ${b}`); }
});
test("no conversion where there isn't a reliable one", () => {
  assert.equal(convert("lpa", 30, "mg/dL", "nmol/L"), null); assert.equal(convert("calcium", 5, "mEq/L", "mmol/L"), null); assert.equal(convert("glucose", 5, "mmol/L", "furlongs"), null); assert.equal(convert("nope", 5, "mg/dL", "mmol/L"), null); assert.equal(convert("nope", 5, "x", "x"), 5);
  for (const t of ["lpa", "d-dimer", "insulin", "prolactin", "bun"]) assert.equal(Object.keys(testById(t).units).filter((u) => convert(t, 1, Object.keys(testById(t).units)[0], u) !== 1).length, 0, t);
});
test("converted values keep the original's precision", () => {
  assert.equal(showConverted(convert("glucose", 5, "mmol/L", "mg/dL"), "5,0"), "90"); assert.equal(showConverted(6.994, "126"), "6.99"); assert.equal(showConverted(47.545, "6.5"), "48"); assert.equal(showConverted(0.000123456, "0,12"), "0.00012"); assert.equal(showConverted(123456, "12"), "123456"); assert.equal(showConverted(5.55, "<5"), "5.6");
});
test("a badly read power in a unit gets one likely reading, never applied by itself", () => {
  for (const [t, want] of [["1043/pL", "10^3/µL"], ["10/%3/uL", "10^3/µL"], ["1076/uL", "10^6/µL"], ["10°6/pL", "10^6/µL"], ["10*3/pL", "10^3/µL"], ["mg/dl.", "mg/dL"], ["mUl/L", "mIU/L"], ["10^3/µL", null], ["mg/dL", null], ["abc", null], ["103", null], ["", null]]) assert.equal(likelyUnit(t), want, t);
  assert.equal(readUnit("1043/pL"), "1043/pL");
});
test("bone density, in both languages and either order", () => {
  for (const [want, ...names] of [["bone-spine-t", "T-score, lumbar spine L1-L4", "T-score rachide lombare", "Lumbar spine T-score", "Colonna lombare L1-L4 T-score", "T score lumbar spine"], ["bone-spine-bmd", "Bone density, lumbar spine L1-L4", "BMD L1-L4", "Densità minerale ossea rachide lombare"], ["bone-neck-r-z", "Z-score, femoral neck, right", "Z-score collo femorale destro"], ["bone-hip-l-bmd", "Bone density, total hip, left", "BMD femore totale sinistro"], ["bone-neck-t", "T-score, femoral neck"]]) for (const n of names) assert.equal(id(n), want, n);
  assert.equal(id("T-score"), null); assert.equal(id("T-score, L2-L4"), null, "another stretch of the spine"); assert.equal(readUnit("g/cm2"), "g/cm²"); assert.deepEqual(testById("bone-spine-t").units, { "": 1, "SD": 1 }); assert.equal(testById("bone-spine-t").group, "Bone density");
});
