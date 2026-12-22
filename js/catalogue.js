// The built-in tests: names in English and Italian, units, and the conversions known to be safe.
//
// Each conversion was checked two ways on 22 December 2026: worked out from the molar mass, and against Labcorp's published
// SI table (HbA1c: the IFCC/NGSP master equation). Free T3 there is the total T3 factor, same molecule; urea follows from
// urea nitrogen (0.357 x 28.01 / 60.06); vitamin D is the CDC's 2.4959 for total 25-OH vitamin D.
// Methods differ for lipoprotein(a), D-dimer, insulin and prolactin, so those are never converted.

const list = (s) => s.split("|").map((x) => x.trim()).filter(Boolean);
const CHOL = { "mg/dL": 1, "mmol/L": 0.02586, "g/L": 0.01 }, ENZ = { "U/L": 1 }, CELLS = { "10³/µL": 1, "10⁹/L": 1, "/µL": 1000 }, PCT = { "%": 1 }, ION = { "mmol/L": 1, "mEq/L": 1 }, GDL = { "g/dL": 1, "g/L": 10 };
const IU = { "mIU/L": 1, "µIU/mL": 1 }, HORM = { "mIU/mL": 1, "U/L": 1 }, SEC = { "s": 1 }, RATIO = { "": 1 };

// id, name, other names, group, units: main unit x factor = that unit
const T = (group, sample, rows) => rows.map(([id, name, names, units]) => ({ id, name, names: list(names), group, sample, units }));
const white = (id, name, names) => [[id, name, `${names}|${names.split("|").map((n) => `${n} #`).join("|")}`, CELLS], [`${id}-pct`, `${name} %`, `${name}|${names}|${names.split("|").map((n) => `${n} %`).join("|")}`, PCT]];

export const TESTS = [
  ...T("Blood count", "blood", [
    ["haemoglobin", "Haemoglobin", "Hemoglobin|Emoglobina|Hb|HGB", GDL],
    ["red-cells", "Red blood cells", "Red cells|RBC|Erythrocytes|Eritrociti|Globuli rossi|Emazie", { "10⁶/µL": 1, "10¹²/L": 1 }],
    ["haematocrit", "Haematocrit", "Hematocrit|Ematocrito|HCT|Ht|PCV", { "%": 1, "L/L": 0.01 }],
    ["mcv", "MCV", "Mean cell volume|Volume corpuscolare medio|Volume globulare medio|VCM", { "fL": 1 }],
    ["mch", "MCH", "Mean cell haemoglobin|Contenuto medio di emoglobina|Contenuto emoglobinico medio", { "pg": 1 }],
    ["mchc", "MCHC", "Concentrazione media di emoglobina|Concentrazione emoglobinica media", { "g/dL": 1, "g/L": 10, "%": 1 }],
    ["rdw", "RDW", "RDW-CV|Red cell distribution width|Ampiezza distribuzione eritrocitaria", PCT],
    ["platelets", "Platelets", "PLT|Piastrine|Trombociti|Platelet count", CELLS],
    ["mpv", "MPV", "Mean platelet volume|Volume piastrinico medio", { "fL": 1 }],
    ["reticulocytes", "Reticulocytes", "Reticolociti", PCT],
  ]),
  ...T("White cells", "blood", [
    ["white-cells", "White blood cells", "White cells|WBC|Leucocytes|Leukocytes|Leucociti|Globuli bianchi", CELLS],
    ...white("neutrophils", "Neutrophils", "Neutrofili|Granulociti neutrofili|NEUT"), ...white("lymphocytes", "Lymphocytes", "Linfociti|LYMPH"), ...white("monocytes", "Monocytes", "Monociti|MONO"),
    ...white("eosinophils", "Eosinophils", "Eosinofili|Granulociti eosinofili|EOS"), ...white("basophils", "Basophils", "Basofili|Granulociti basofili|BASO"),
  ]),
  ...T("Kidney", "blood", [
    ["creatinine", "Creatinine", "Creatinina|Creatininemia|Serum creatinine|Creatinina sierica|Creatinina ematica", { "mg/dL": 1, "µmol/L": 88.4 }],
    ["egfr", "eGFR", "GFR|VFG|Estimated GFR|Filtrato glomerulare|Filtrato glomerulare stimato|Velocità di filtrazione glomerulare|eGFR CKD-EPI", { "mL/min/1.73m²": 1 }],
    ["urea", "Urea", "Azotemia|Blood urea|Urea sierica", { "mg/dL": 1, "mmol/L": 0.1665 }],
    ["bun", "Blood urea nitrogen", "BUN|Urea nitrogen|Azoto ureico|Azotemia", { "mg/dL": 1 }],
    ["uric-acid", "Uric acid", "Urate|Acido urico|Uricemia", { "mg/dL": 1, "µmol/L": 59.48 }],
  ]),
  ...T("Liver", "blood", [
    ["alt", "ALT", "GPT|SGPT|ALT GPT|GPT ALT|Alanine aminotransferase|Alanina aminotransferasi|Transaminasi GPT", ENZ],
    ["ast", "AST", "GOT|SGOT|AST GOT|GOT AST|Aspartate aminotransferase|Aspartato aminotransferasi|Transaminasi GOT", ENZ],
    ["ggt", "Gamma-GT", "GGT|Gamma GT|Gamma-glutamyl transferase|Gamma-glutamiltransferasi|Gamma-glutamil transpeptidasi", ENZ],
    ["alp", "Alkaline phosphatase", "ALP|Fosfatasi alcalina", ENZ],
    ["bilirubin", "Bilirubin, total", "Bilirubin|Total bilirubin|Bilirubina|Bilirubina totale", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["direct-bilirubin", "Bilirubin, direct", "Direct bilirubin|Conjugated bilirubin|Bilirubina diretta|Bilirubina coniugata", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["indirect-bilirubin", "Bilirubin, indirect", "Indirect bilirubin|Bilirubina indiretta", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["amylase", "Amylase", "Amilasi|Amilasi totale", ENZ], ["lipase", "Lipase", "Lipasi", ENZ],
  ]),
  ...T("Proteins", "blood", [
    ["total-protein", "Total protein", "Proteine totali|Protidemia", GDL], ["albumin", "Albumin", "Albumina|Albuminemia", GDL],
  ]),
  ...T("Lipids", "blood", [
    ["total-cholesterol", "Total cholesterol", "Cholesterol|Colesterolo|Colesterolo totale|Colesterolemia", CHOL],
    ["hdl", "HDL cholesterol", "HDL|Colesterolo HDL|HDL-C", CHOL], ["ldl", "LDL cholesterol", "LDL|Colesterolo LDL|LDL-C|LDL calcolato|Colesterolo LDL calcolato", CHOL], ["non-hdl", "Non-HDL cholesterol", "Non HDL|Colesterolo non HDL", CHOL],
    ["triglycerides", "Triglycerides", "Trigliceridi", { "mg/dL": 1, "mmol/L": 0.01129 }],
    ["lpa", "Lipoprotein(a)", "Lp(a)|Lipoproteina(a)", { "mg/dL": 1 }], ["apob", "Apolipoprotein B", "ApoB|Apolipoproteina B", { "mg/dL": 1, "g/L": 0.01 }],
  ]),
  ...T("Sugar", "blood", [
    ["glucose", "Glucose", "Glicemia|Glucosio|Blood glucose|Fasting glucose|Glicemia a digiuno|Glucosio ematico", { "mg/dL": 1, "mmol/L": 0.05551 }],
    ["hba1c", "HbA1c", "Glycated haemoglobin|Glycated hemoglobin|Emoglobina glicata|Emoglobina glicosilata|A1c", { "mmol/mol": 1, "%": [1 / 10.93, 23.5 / 10.93] }],
    ["insulin", "Insulin", "Insulina|Insulinemia", { "µIU/mL": 1, "mIU/L": 1 }],
  ]),
  ...T("Iron", "blood", [
    ["iron", "Iron", "Ferro|Sideremia|Serum iron", { "µg/dL": 1, "µmol/L": 0.1791 }], ["ferritin", "Ferritin", "Ferritina", { "ng/mL": 1, "µg/L": 1 }],
    ["transferrin", "Transferrin", "Transferrina", { "mg/dL": 1, "g/L": 0.01 }], ["transferrin-saturation", "Transferrin saturation", "TSAT|Saturazione transferrina|Saturazione della transferrina", PCT],
  ]),
  ...T("Vitamins", "blood", [
    ["vitamin-d", "Vitamin D (25-OH)", "Vitamin D|Vitamina D|25-OH vitamin D|25-OH vitamina D|Vitamina D 25-OH|25-hydroxyvitamin D|25-idrossivitamina D|Vitamina D (25-idrossi)|25-OH-D", { "ng/mL": 1, "nmol/L": 2.496 }],
    ["b12", "Vitamin B12", "B12|Vitamina B12|Cobalamina|Cobalamin", { "pg/mL": 1, "ng/L": 1, "pmol/L": 0.7378 }],
    ["folate", "Folate", "Folic acid|Folati|Acido folico|Folato", { "ng/mL": 1, "µg/L": 1, "nmol/L": 2.266 }],
    ["homocysteine", "Homocysteine", "Omocisteina", { "µmol/L": 1 }],
  ]),
  ...T("Thyroid", "blood", [
    ["tsh", "TSH", "Thyrotropin|Tireotropina|Thyroid stimulating hormone|Ormone tireotropo|TSH reflex", IU],
    ["ft4", "Free T4", "FT4|T4 libero|Tiroxina libera|Free thyroxine|T4 free", { "pg/mL": 1, "ng/L": 1, "ng/dL": 0.1, "pmol/L": 1.287 }],
    ["ft3", "Free T3", "FT3|T3 libero|Triiodotironina libera|Free triiodothyronine|T3 free", { "pg/mL": 1, "ng/L": 1, "pmol/L": 1.536 }],
    ["anti-tpo", "Anti-TPO antibodies", "Anti-TPO|TPO antibodies|Anticorpi anti-TPO|Anticorpi anti tireoperossidasi|AbTPO", { "IU/mL": 1 }],
    ["anti-tg", "Anti-thyroglobulin antibodies", "Anti-TG|Anticorpi anti tireoglobulina|AbTG", { "IU/mL": 1 }],
  ]),
  ...T("Hormones", "blood", [
    ["testosterone", "Testosterone, total", "Testosterone|Total testosterone|Testosterone totale", { "ng/mL": 1, "ng/dL": 100, "nmol/L": 3.467 }],
    ["free-testosterone", "Testosterone, free", "Testosterone|Free testosterone|Testosterone libero", { "pg/mL": 1, "pmol/L": 3.467 }],
    ["oestradiol", "Oestradiol", "Estradiol|Estradiolo|E2|17-beta estradiolo", { "pg/mL": 1, "ng/L": 1, "pmol/L": 3.671 }],
    ["prolactin", "Prolactin", "Prolattina|PRL", { "ng/mL": 1, "µg/L": 1 }], ["lh", "LH", "Luteinising hormone|Luteinizing hormone|Ormone luteinizzante", HORM], ["fsh", "FSH", "Follicle stimulating hormone|Ormone follicolo stimolante", HORM],
    ["cortisol", "Cortisol", "Cortisolo", { "µg/dL": 1, "nmol/L": 27.59 }], ["pth", "PTH", "Parathyroid hormone|Paratormone", { "pg/mL": 1, "ng/L": 1 }], ["shbg", "SHBG", "Sex hormone binding globulin", { "nmol/L": 1 }],
  ]),
  ...T("Electrolytes", "blood", [
    ["sodium", "Sodium", "Sodio|Na|Na+|Sodiemia", ION], ["potassium", "Potassium", "Potassio|K|K+|Potassiemia|Kaliemia", ION], ["chloride", "Chloride", "Cloro|Cloruro|Cl|Cloremia", ION], ["bicarbonate", "Bicarbonate", "Bicarbonato|Bicarbonati|HCO3", ION],
    ["calcium", "Calcium", "Calcio|Ca|Calcemia|Calcio totale|Total calcium", { "mg/dL": 1, "mmol/L": 0.2495 }], ["magnesium", "Magnesium", "Magnesio|Mg|Magnesiemia", { "mg/dL": 1, "mmol/L": 0.4114 }],
    ["phosphate", "Phosphate", "Phosphorus|Fosforo|Fosfato|Fosforemia|Fosforo inorganico", { "mg/dL": 1, "mmol/L": 0.3229 }],
  ]),
  ...T("Inflammation", "blood", [
    ["crp", "CRP", "C-reactive protein|PCR|Proteina C reattiva|hs-CRP|PCR ultrasensibile", { "mg/L": 1, "mg/dL": 0.1 }], ["esr", "ESR", "VES|Erythrocyte sedimentation rate|Velocità di eritrosedimentazione|Velocità eritrosedimentazione", { "mm/h": 1 }],
  ]),
  ...T("Clotting", "blood", [
    ["inr", "INR", "PT-INR|PT INR", RATIO], ["pt", "Prothrombin time", "PT|Tempo di protrombina", { "s": 1 }], ["aptt", "aPTT", "PTT|Tempo di tromboplastina parziale|APTT sec", SEC],
    ["fibrinogen", "Fibrinogen", "Fibrinogeno", { "mg/dL": 1, "g/L": 0.01 }], ["d-dimer", "D-dimer", "D-dimero|Dimero D", { "ng/mL": 1, "µg/L": 1 }],
  ]),
  ...T("Heart and muscle", "blood", [
    ["ck", "Creatine kinase", "CK|CPK|Creatinchinasi|Creatina chinasi|Creatinfosfochinasi", ENZ], ["ldh", "LDH", "Lactate dehydrogenase|Lattato deidrogenasi|Latticodeidrogenasi", ENZ], ["nt-probnp", "NT-proBNP", "NT proBNP|proBNP", { "pg/mL": 1, "ng/L": 1 }],
  ]),
  ...T("Prostate", "blood", [["psa", "PSA", "PSA total|Total PSA|PSA totale|Antigene prostatico specifico", { "ng/mL": 1, "µg/L": 1 }], ["free-psa", "PSA, free", "Free PSA|PSA libero|PSA free", { "ng/mL": 1, "µg/L": 1 }]]),
  ...T("Urine", "urine", [
    ["urine-creatinine", "Creatinine, urine", "Creatinine|Creatinina|Urine creatinine|Creatinina urinaria|Creatininuria", { "mg/dL": 1, "g/L": 0.01, "mmol/L": 0.0884 }],
    ["urine-albumin", "Albumin, urine", "Albumin|Albumina|Urine albumin|Microalbumin|Microalbuminuria|Albuminuria|Albumina urinaria", { "mg/L": 1 }], ["acr", "Albumin/creatinine ratio", "ACR|Rapporto albumina/creatinina", { "mg/g": 1, "mg/mmol": 0.1131 }],
    ["urine-haemoglobin", "Haemoglobin, urine", "Haemoglobin|Hemoglobin|Emoglobina|Urine haemoglobin|Emoglobina urine|Emoglobinuria", { "mg/dL": 1 }], ["urine-white-cells", "White blood cells, urine", "White blood cells|White cells|WBC|Leucocytes|Leukocytes|Leucociti|Globuli bianchi|Urine leucocytes|Leucociti urine|Leukocyte esterase|Esterasi leucocitaria", { "/µL": 1 }],
    ["urine-red-cells", "Red blood cells, urine", "Red blood cells|Red cells|RBC|Erythrocytes|Eritrociti|Globuli rossi|Emazie|Emazie urine|Eritrociti urine", { "/µL": 1 }], ["urine-bilirubin", "Bilirubin, urine", "Bilirubin|Bilirubina|Urine bilirubin|Bilirubina urine", { "mg/dL": 1 }],
    ["urine-ph", "pH, urine", "pH|pH urine|pH urinario|Urine pH", RATIO], ["urine-gravity", "Specific gravity, urine", "Specific gravity|Peso specifico|Densità urine", RATIO],
    ["urine-glucose", "Glucose, urine", "Glucose|Glucosio|Urine glucose|Glucosio urine|Glicosuria", { "mg/dL": 1, "mmol/L": 0.05551 }], ["urine-protein", "Protein, urine", "Protein|Proteine|Urine protein|Proteine urine|Proteinuria", { "mg/dL": 1, "mg/L": 10 }],
  ]),
  ...T("Measurements", "body", [
    ["systolic", "Blood pressure, upper", "Systolic|Systolic blood pressure|Pressione sistolica|Pressione massima", { "mmHg": 1 }], ["diastolic", "Blood pressure, lower", "Diastolic|Diastolic blood pressure|Pressione diastolica|Pressione minima", { "mmHg": 1 }],
    ["pulse", "Pulse", "Heart rate|Frequenza cardiaca|Battito cardiaco", { "bpm": 1 }], ["weight", "Weight", "Body weight|Peso|Peso corporeo", { "kg": 1 }],
  ]),
];
export const GROUPS = [...new Set(TESTS.map((t) => t.group)), "Other"];

const GREEK = { "α": "alpha", "β": "beta", "γ": "gamma" };
/** Case, accents, spaces and punctuation don't matter. "%" and "#" do: they tell a share from a count. */
export const plainName = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[αβγ]/g, (c) => GREEK[c]).replaceAll("%", "pct").replaceAll("#", "abs").replace(/[^\p{L}\p{N}]/gu, "");
/** Names that really do mean two things. Any other repeat is a mistake, and a test catches it. */
export const SHARED = new Set(["Azotemia", "Creatinine", "Creatinina", "Albumin", "Albumina", "Glucose", "Glucosio", "Testosterone", "Neutrophils", "Neutrofili", "Granulociti neutrofili", "NEUT", "Lymphocytes", "Linfociti", "LYMPH", "Monocytes", "Monociti", "MONO", "Eosinophils", "Eosinofili", "Granulociti eosinofili", "EOS", "Basophils", "Basofili", "Granulociti basofili", "BASO",
  "Haemoglobin", "Hemoglobin", "Emoglobina", "White blood cells", "White cells", "WBC", "Leucocytes", "Leukocytes", "Leucociti", "Globuli bianchi", "Red blood cells", "Red cells", "RBC", "Erythrocytes", "Eritrociti", "Globuli rossi", "Emazie", "Bilirubin", "Bilirubina"].map(plainName));

const byName = new Map(), byId = new Map(TESTS.map((t) => [t.id, t]));
for (const t of TESTS) for (const n of new Set([t.name, ...t.names].map(plainName))) byName.set(n, [...(byName.get(n) || []), t]);

/** extra: { tests: the user's own, names: { plainName: testId } } */
export const testById = (id, extra) => byId.get(id) || extra?.tests?.find((t) => t.id === id) || null;

const fits = (t, unit) => !t.units || readUnit(unit) in t.units;
function lookUp(name, extra) {
  const n = plainName(name);
  if (!n) return [];
  return [...(byName.get(n) || []), ...(extra?.tests || []).filter((t) => plainName(t.name) === n)];
}
/** { test }, { options, usual } when the name means several tests, or { test: null }. Never the nearest guess. */
export function matchTest(name, unit = "", extra) {
  let found = lookUp(name, extra);
  // "Emoglobina (HGB)": both parts must mean the same test.
  const parts = !found.length && String(name).match(/^(.+?)\s*[([](.+)[)\]]\s*$/);
  if (parts) { const a = lookUp(parts[1], extra), b = lookUp(parts[2], extra); found = a.filter((t) => b.includes(t)); }
  const known = extra?.names?.[plainName(name)], kept = known && testById(known, extra);
  // What was chosen last time settles an unknown name, but not one that really has two meanings: the next report may mean the other.
  if (kept && !(found.length > 1 && found.includes(kept)) && (!unit || fits(kept, unit) || !found.some((t) => t !== kept && fits(t, unit)))) return { test: kept };
  if (found.length > 1 && unit) { const some = found.filter((t) => fits(t, unit)); if (some.length === 1) return { test: some[0] }; }
  return found.length > 1 ? { options: found, ...(kept && { usual: known }) } : { test: found[0] || null };
}

const UNITS = ["mg/dL", "g/dL", "g/L", "mg/L", "µg/dL", "µg/L", "ng/mL", "ng/dL", "ng/L", "pg/mL", "pg", "mmol/L", "µmol/L", "nmol/L", "pmol/L", "mmol/mol", "mEq/L", "U/L", "IU/mL", "mIU/L", "mIU/mL", "µIU/mL", "fL", "%", "L/L", "s", "mm/h", "mL/min", "mL/min/1.73m²", "mg/g", "mg/mmol", "mmHg", "kg", "bpm", "10³/µL", "10⁶/µL", "10⁹/L", "10¹²/L", "/µL"];
const SUP = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9 };
const unitKey = (s) => s.toLowerCase().replace(/\s+/g, "").replace(/μ/g, "µ").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (x) => `^${[...x].map((c) => SUP[c]).join("")}`).replace(/micro|^mc(?=[glui])|^u(?=(g|l|mol|iu|ui|u)\b)/g, "µ").replace(/\/(mcl|ul|mmc|mm\^?3)$/, "/µl")
  .replace(/ui(?=\/)/, "iu").replace(/^(cell[se]?|cellule)\/µl$/, "/µl").replace(/^(x|×)(?=10)/, "").replace(/^10(\*|e|\*\*)(?=\d)/, "10^").replace(/^(k|migliaia|mila)\/µl$/, "10^3/µl").replace(/^(m|milioni)\/µl$/, "10^6/µl").replace("1,73", "1.73").replace(/m\^?2$/, "m^2");
const SAME = { "iu/l": "U/L", "µu/ml": "µIU/mL", "mu/l": "mIU/L", "mu/ml": "mIU/mL", "u/ml": "IU/mL", "mm/ora": "mm/h", "mm/1h": "mm/h", "sec": "s", "sec.": "s", "battiti/min": "bpm", "/min": "bpm" };
const unitNames = new Map([...UNITS.map((u) => [unitKey(u), u]), ...Object.entries(SAME)]);
/** The usual way of writing a unit, or the text itself if the unit isn't known. */
export const readUnit = (text) => unitNames.get(unitKey(String(text))) || String(text).trim();
export const isUnit = (text) => unitNames.has(unitKey(String(text)));
/** For a unit that was badly read from a picture: what it most likely says, or null. Only ever offered, never applied. */
export function likelyUnit(text) {
  const t = String(text).trim();
  if (!t || isUnit(t)) return null;
  const power = t.match(/^10\D{0,2}\d?\D?(12|[369])\/([pµμu]?)l\W?$/i), tries = [power && `10^${power[1]}/${power[2] ? "µ" : ""}L`, t.replace(/[.,;:*'’]+$/, ""), t.replace(/U[l1|]/g, "UI"), t.replace(/^[pn]g(?=\/dl$)/i, "µg")];
  const good = tries.find((x) => x && x !== t && isUnit(x));
  return good ? (good === tries[0] ? good : readUnit(good)) : null;
}

const line = (f) => (Array.isArray(f) ? f : [f, 0]);
/** null when there is no safe conversion. */
export function convert(testId, number, from, to) {
  const a = readUnit(from), b = readUnit(to), units = byId.get(testId)?.units;
  if (a === b) return number;
  if (!units || !(a in units) || !(b in units)) return null;
  const [m, c] = line(units[a]), [n, d] = line(units[b]);
  return ((number - c) / m) * n + d;
}
/** With as many significant figures as were typed, and at least two. */
export function showConverted(number, typed) {
  const digits = Math.max(2, String(typed).replace(/\D/g, "").replace(/^0+/, "").length), places = Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(number) || 1)));
  return (number * (1 + 1e-12)).toFixed(Math.min(places, 10));   // 5.55 is stored as 5.5499…
}
