// The built-in tests: names in English and Italian, units, and the conversions known to be safe.
//
// Each conversion was checked two ways on 22 December 2026: worked out from the molar mass, and against Labcorp's published
// SI table (HbA1c: the IFCC/NGSP master equation). Free T3 there is the total T3 factor, same molecule; urea follows from
// urea nitrogen (0.357 x 28.01 / 60.06); vitamin D is the CDC's 2.4959 for total 25-OH vitamin D.
// Methods differ for lipoprotein(a), D-dimer, insulin and prolactin, so those are never converted.

const list = (s) => s.split("|").map((x) => x.trim()).filter(Boolean);
const CHOL = { "mg/dL": 1, "mmol/L": 0.02586, "g/L": 0.01 }, ENZ = { "U/L": 1 }, CELLS = { "10³/µL": 1, "10⁹/L": 1, "/µL": 1000 }, PCT = { "%": 1 }, ION = { "mmol/L": 1, "mEq/L": 1 }, GDL = { "g/dL": 1, "g/L": 10 };
const IU = { "mIU/L": 1, "µIU/mL": 1 }, HORM = { "mIU/mL": 1, "U/L": 1 }, SEC = { "s": 1 }, RATIO = { "": 1 };

// id, name, other names, group, units: main unit x factor = that unit; null: used for this test, but never converted. No units: any will do
const T = (group, sample, rows) => rows.map(([id, name, names, units]) => ({ id, name, names: list(names), group, sample, units }));
/** Given both as an amount and as a share, under one name: the unit tells them apart. */
const TWICE = [];
const white = (id, name, names, units = CELLS) => { TWICE.push(name, ...list(names)); return [[id, name, `${names}|${names.split("|").map((n) => `${n} #`).join("|")}`, units], [`${id}-pct`, `${name} %`, `${name}|${names}|${names.split("|").map((n) => `${n} %`).join("|")}`, PCT]]; };
const MASS = { "mg/dL": 1, "g/L": 0.01 }, NG = { "ng/mL": 1, "µg/L": 1 }, PG = { "pg/mL": 1, "ng/L": 1 }, AB = { "IU/mL": 1, "U/L": null, "": null };   // antibodies: every lab has its own scale
/** Tests with a positive or negative answer, or a different unit in every lab. */
const ANY = (rows) => rows.map(([id, name, names]) => [id, name, names]);

const DPT = { "D": 1, "dpt": 1, "diottrie": 1, "": 1 };
/** One line of an eye test. signs: needs a minus or a slash. least, most: anything beyond is questioned. */
export const EYE_LINES = [
  { id: "eye-vision", label: "Vision without glasses", hint: "10/10 or 1.0", names: "Visus naturale|Visus senza correzione|Visus sc|Acuità visiva naturale|Acuità visiva senza correzione|Uncorrected visual acuity|UCVA", unit: "", units: RATIO, signs: true, least: 0, most: 2.5 },
  { id: "eye-sphere", label: "Sphere", names: "Sfera|Sfero|SPH|SF", unit: "D", units: DPT, signs: true, least: -30, most: 30 },
  { id: "eye-cylinder", label: "Cylinder", names: "Cilindro|CYL|CIL", unit: "D", units: DPT, signs: true, least: -12, most: 12 },
  { id: "eye-axis", label: "Axis", names: "Asse|AX", unit: "°", units: { "°": 1, "": 1 }, least: 0, most: 180 },
  { id: "eye-add", label: "Addition for reading", names: "Addizione|ADD|Near addition|Addizione per vicino", unit: "D", units: DPT, least: 0, most: 5 },
  { id: "eye-corrected", label: "Vision with glasses", hint: "10/10 or 1.0", names: "Visus corretto|Visus con correzione|Visus cc|Acuità visiva corretta|Acuità visiva con correzione|Best corrected visual acuity|Corrected visual acuity|BCVA", unit: "", units: RATIO, signs: true, least: 0, most: 2.5 },
  { id: "eye-pressure", label: "Eye pressure", names: "Intraocular pressure|Pressione intraoculare|Pressione oculare|Tono oculare|Tonometria|IOP", unit: "mmHg", units: { "mmHg": 1 }, least: 3, most: 70 },
];
export const EYES = [{ id: "r", label: "Right", words: ["right eye", "OD", "occhio destro"] }, { id: "l", label: "Left", words: ["left eye", "OS", "OSN", "occhio sinistro"] }];

const HIPS = [["r", "right", ["right", "destro", "destra", "dx"]], ["l", "left", ["left", "sinistro", "sinistra", "sin", "sx"]]];
const BONES = [["spine", "lumbar spine L1-L4", ["lumbar spine L1-L4", "rachide lombare", "lumbar spine", "AP lumbar spine", "spine L1-L4", "L1-L4", "rachide lombare L1-L4", "colonna lombare", "colonna lombare L1-L4"]],
  ...[["neck", "femoral neck", ["femoral neck", "collo femorale", "collo del femore", "collo femore"]], ["hip", "total hip", ["total hip", "hip total", "total femur", "femore totale", "anca totale", "femore in toto"]]].flatMap(([id, label, names]) => [[id, label, names], ...HIPS.map(([s, side, words]) => [`${id}-${s}`, `${label}, ${side}`, names.flatMap((n) => words.flatMap((w) => [`${n} ${w}`, `${w} ${n}`]))])])];
/** What a bone density scan gives for each place: the density, and how far it is from young people (T) and from people of the same age (Z). */
const BONE = BONES.flatMap(([id, label, names]) => [["bmd", "Bone density", ["Bone density", "BMD", "Bone mineral density", "Densità ossea", "Densità minerale ossea"], { "g/cm²": 1 }], ["t", "T-score", ["T-score"], { "": 1, "SD": 1 }], ["z", "Z-score", ["Z-score"], { "": 1, "SD": 1 }]].map(([m, title, said, units]) => [`bone-${id}-${m}`, `${title}, ${label}`, said.flatMap((s) => names.flatMap((n) => [`${s} ${n}`, `${n} ${s}`])).join("|"), units]));

export const TESTS = [
  ...T("Blood count", "blood", [
    ["haemoglobin", "Haemoglobin", "Hemoglobin|Emoglobina|Hb|HGB", GDL],
    ["red-cells", "Red blood cells", "Red cells|RBC|Erythrocytes|Eritrociti|Globuli rossi|Emazie", { "10⁶/µL": 1, "10¹²/L": 1, "/µL": 1000000 }],
    ["haematocrit", "Haematocrit", "Hematocrit|Ematocrito|HCT|Ht|PCV", { "%": 1, "L/L": 0.01 }],
    ["mcv", "MCV", "Mean cell volume|Mean corpuscular volume|Volume corpuscolare medio|Volume globulare medio|VCM", { "fL": 1 }],
    ["mch", "MCH", "Mean cell haemoglobin|Mean corpuscular haemoglobin|Mean corpuscular hemoglobin|Emoglobina corpuscolare media|Contenuto medio di emoglobina|Contenuto emoglobinico medio", { "pg": 1 }],
    ["mchc", "MCHC", "Mean corpuscular haemoglobin concentration|Mean corpuscular hemoglobin concentration|Mean cell haemoglobin concentration|Concentrazione emoglobinica corpuscolare media|Concentrazione media di emoglobina|Concentrazione emoglobinica media", { "g/dL": 1, "g/L": 10, "%": 1 }],
    ["rdw", "RDW", "RDW-CV|Red cell distribution width|Ampiezza distribuzione eritrocitaria", PCT],
    ["platelets", "Platelets", "PLT|Piastrine|Conta piastrinica|Trombociti|Platelet count", CELLS],
    ["mpv", "MPV", "Mean platelet volume|Volume piastrinico medio", { "fL": 1 }],
    ["reticulocytes", "Reticulocytes", "Reticolociti|Reticolociti %", PCT], ["reticulocyte-count", "Reticulocyte count", "Reticolociti assoluti|Reticolociti #|Conta reticolocitaria", CELLS],
    ["rdw-sd", "RDW-SD", "Ampiezza distribuzione eritrocitaria SD", { "fL": 1 }], ["pdw", "PDW", "Platelet distribution width|Ampiezza distribuzione piastrinica", { "fL": 1, "%": null }], ["plateletcrit", "Plateletcrit", "Piastrinocrito|PCT", PCT],
    ...white("erythroblasts", "Erythroblasts", "Eritroblasti|NRBC"), ["hba2", "Haemoglobin A2", "Hemoglobin A2|Emoglobina A2|HbA2", PCT], ["hbf", "Haemoglobin F", "Hemoglobin F|Fetal haemoglobin|Emoglobina F|Emoglobina fetale|HbF", PCT], ["g6pd", "G6PD", "Glucosio-6-fosfato deidrogenasi|Glucose-6-phosphate dehydrogenase"],
    ["blood-group", "Blood group", "Gruppo sanguigno|Gruppo AB0|Gruppo ABO"], ["rh-factor", "Rh factor", "Fattore Rh|Rh"],
  ]),
  ...T("White cells", "blood", [
    ["white-cells", "White blood cells", "White cells|White cell count|White blood cell count|WBC|Leucocytes|Leukocytes|Leucociti|Globuli bianchi|Conta leucocitaria", CELLS],
    ...white("neutrophils", "Neutrophils", "Neutrofili|Granulociti neutrofili|NEUT"), ...white("lymphocytes", "Lymphocytes", "Linfociti|LYMPH"), ...white("monocytes", "Monocytes", "Monociti|MONO"),
    ...white("eosinophils", "Eosinophils", "Eosinofili|Granulociti eosinofili|EOS"), ...white("basophils", "Basophils", "Basofili|Granulociti basofili|BASO"),
    ...white("immature-granulocytes", "Immature granulocytes", "Granulociti immaturi|IG"),
  ]),
  ...T("Kidney", "blood", [
    ["creatinine", "Creatinine", "Creatinina|Creatininemia|Serum creatinine|Creatinina sierica|Creatinina ematica", { "mg/dL": 1, "µmol/L": 88.4 }],
    ["egfr", "eGFR", "GFR|VFG|Estimated GFR|Filtrato glomerulare|Filtrato glomerulare stimato|Velocità di filtrazione glomerulare|eGFR CKD-EPI", { "mL/min/1.73m²": 1 }],
    ["urea", "Urea", "Azotemia|Blood urea|Urea sierica", { "mg/dL": 1, "mmol/L": 0.1665 }],
    ["bun", "Blood urea nitrogen", "BUN|Urea nitrogen|Azoto ureico|Azotemia", { "mg/dL": 1 }],
    ["uric-acid", "Uric acid", "Urate|Acido urico|Uricemia", { "mg/dL": 1, "µmol/L": 59.48 }],
    ["cystatin-c", "Cystatin C", "Cistatina C", { "mg/L": 1 }], ["creatinine-clearance", "Creatinine clearance", "Clearance creatinina|Clearance della creatinina|Clearance creatininica", { "mL/min": 1, "mL/min/1.73m²": null }],
  ]),
  ...T("Liver", "blood", [
    ["alt", "ALT", "GPT|SGPT|ALT GPT|GPT ALT|Alanine aminotransferase|Alanina aminotransferasi|Alanina transaminasi|Transaminasi GPT", ENZ],
    ["ast", "AST", "GOT|SGOT|AST GOT|GOT AST|Aspartate aminotransferase|Aspartato aminotransferasi|Aspartato transaminasi|Transaminasi GOT", ENZ],
    ["ggt", "Gamma-GT", "GGT|Gamma GT|Gamma-glutamyl transferase|Gamma-glutamiltransferasi|Gamma-glutamil transferasi|Gamma-glutamil transpeptidasi", ENZ],
    ["alp", "Alkaline phosphatase", "ALP|Fosfatasi alcalina", ENZ],
    ["bilirubin", "Bilirubin, total", "Bilirubin|Total bilirubin|Bilirubina|Bilirubina totale", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["direct-bilirubin", "Bilirubin, direct", "Direct bilirubin|Conjugated bilirubin|Bilirubina diretta|Bilirubina coniugata", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["indirect-bilirubin", "Bilirubin, indirect", "Indirect bilirubin|Bilirubina indiretta", { "mg/dL": 1, "µmol/L": 17.1 }],
    ["amylase", "Amylase", "Amilasi|Amilasi totale", ENZ], ["lipase", "Lipase", "Lipasi", ENZ], ["pancreatic-amylase", "Pancreatic amylase", "Amilasi pancreatica|P-amilasi", ENZ],
    ["cholinesterase", "Cholinesterase", "Colinesterasi|Pseudocolinesterasi|Colinesterasi sierica|Pseudocholinesterase", { "U/L": 1, "kU/L": 0.001 }], ["ammonia", "Ammonia", "Ammonio|Ammoniemia|Ammoniaca", { "µg/dL": 1, "µmol/L": null }], ["bile-acids", "Bile acids", "Acidi biliari|Acidi biliari totali|Sali biliari", { "µmol/L": 1 }],
  ]),
  ...T("Proteins", "blood", [
    ["total-protein", "Total protein", "Proteine totali|Protidemia", GDL], ["albumin", "Albumin", "Albumina|Albuminemia", GDL], ["albumin-pct", "Albumin %", "Albumin|Albumina|Albumina %|Albumina elettroforesi", PCT],
    ...white("alpha1-globulins", "Alpha-1 globulins", "Alfa 1 globuline|Alfa 1|Alpha 1|Alfa-1-globulina|α1-globuline", GDL), ...white("alpha2-globulins", "Alpha-2 globulins", "Alfa 2 globuline|Alfa 2|Alpha 2|Alfa-2-globulina|α2-globuline", GDL),
    ...white("beta-globulins", "Beta globulins", "Beta globuline|Beta|Betaglobulina", GDL), ...white("beta1-globulins", "Beta-1 globulins", "Beta 1 globuline|Beta 1|Beta-1-globulina", GDL), ...white("beta2-globulins", "Beta-2 globulins", "Beta 2 globuline|Beta 2|Beta-2-globulina", GDL),
    ...white("gamma-globulins", "Gamma globulins", "Gamma globuline|Gamma|Gammaglobulina", GDL), ["globulins", "Globulins", "Globuline|Globuline totali", GDL], ["ag-ratio", "Albumin/globulin ratio", "Rapporto A/G|A/G|Rapporto albumina/globuline|A/G ratio", RATIO],
    ["monoclonal", "Monoclonal component", "Componente monoclonale|Picco monoclonale|M-protein", { "g/dL": 1, "g/L": 10, "%": null }], ["prealbumin", "Prealbumin", "Prealbumina|Transtiretina|Transthyretin", MASS], ["haptoglobin", "Haptoglobin", "Aptoglobina", MASS], ["ceruloplasmin", "Ceruloplasmin", "Ceruloplasmina|Caeruloplasmin", MASS],
    ["alpha1-antitrypsin", "Alpha-1 antitrypsin", "Alfa 1 antitripsina|AAT", MASS], ["beta2-microglobulin", "Beta-2 microglobulin", "Beta 2 microglobulina", { "mg/L": 1 }], ["kappa-free", "Kappa light chains, free", "Catene leggere libere kappa|Catene kappa libere|Free kappa light chains", { "mg/L": 1 }], ["lambda-free", "Lambda light chains, free", "Catene leggere libere lambda|Catene lambda libere|Free lambda light chains", { "mg/L": 1 }], ["kappa-lambda", "Kappa/lambda ratio", "Rapporto kappa/lambda", RATIO],
  ]),
  ...T("Immune system", "blood", [
    ["igg", "IgG", "Immunoglobuline IgG|Immunoglobuline G|Immunoglobulina G|Immunoglobulin G", MASS], ["iga", "IgA", "Immunoglobuline IgA|Immunoglobuline A|Immunoglobulina A|Immunoglobulin A", MASS], ["igm", "IgM", "Immunoglobuline IgM|Immunoglobuline M|Immunoglobulina M|Immunoglobulin M", MASS],
    ["ige", "IgE, total", "IgE|Total IgE|IgE totali|Immunoglobuline IgE|Immunoglobuline E|Immunoglobulin E", { "IU/mL": 1, "kU/L": 1 }], ["c3", "Complement C3", "Complemento C3|C3|Frazione C3", MASS], ["c4", "Complement C4", "Complemento C4|C4|Frazione C4", MASS],
    ["rheumatoid-factor", "Rheumatoid factor", "Fattore reumatoide|Reuma test|RF|FR", AB], ["anti-ccp", "Anti-CCP antibodies", "Anti-CCP|CCP|Anticorpi anti CCP|Anticorpi anti citrullina|Anticorpi anti peptide citrullinato", AB], ["aso", "Antistreptolysin O", "Titolo antistreptolisinico|Antistreptolisina O|ASLO|ASO|TASLO|TAS", AB],
    ["ttg-iga", "Anti-transglutaminase IgA", "Anti-transglutaminasi IgA|Anticorpi anti transglutaminasi IgA|tTG IgA|Anti-transglutaminase IgA antibodies|Anti-transglutaminase antibodies IgA|Tissue transglutaminase IgA|Anti-tissue transglutaminase IgA|Transglutaminase IgA antibodies|Tissue transglutaminase antibodies IgA", AB], ["ttg-igg", "Anti-transglutaminase IgG", "Anti-transglutaminasi IgG|Anticorpi anti transglutaminasi IgG|tTG IgG|Anti-transglutaminase IgG antibodies|Tissue transglutaminase IgG|Anti-tissue transglutaminase IgG", AB], ["dgp-iga", "Deamidated gliadin IgA", "Anti-gliadina deamidata IgA|Anticorpi anti gliadina IgA", AB], ["dgp-igg", "Deamidated gliadin IgG", "Anti-gliadina deamidata IgG|Anticorpi anti gliadina IgG", AB],
    ["anti-dsdna", "Anti-dsDNA antibodies", "Anti-dsDNA|Anti DNA|Anticorpi anti DNA nativo|Anticorpi anti dsDNA", AB], ["cardiolipin-igg", "Anticardiolipin IgG", "Anticorpi anti cardiolipina IgG|Anti-cardiolipina IgG", AB], ["cardiolipin-igm", "Anticardiolipin IgM", "Anticorpi anti cardiolipina IgM|Anti-cardiolipina IgM", AB],
    ...ANY([["ana", "Antinuclear antibodies", "ANA|ANA IFI|Anticorpi anti nucleo|Anticorpi antinucleo"], ["ena", "ENA antibodies", "ENA|Anti-ENA|Anticorpi anti antigeni nucleari estraibili|Anticorpi anti ENA|ENA screening"], ["p-anca", "p-ANCA", "Anti-MPO|MPO-ANCA|Anticorpi anti mieloperossidasi"], ["c-anca", "c-ANCA", "Anti-PR3|PR3-ANCA|Anticorpi anti proteinasi 3"], ["ama", "Antimitochondrial antibodies", "AMA|Anticorpi anti mitocondrio"], ["asma", "Smooth muscle antibodies", "ASMA|Anticorpi anti muscolo liscio"],
      ["apca", "Parietal cell antibodies", "APCA|Anticorpi anti cellule parietali gastriche|Anticorpi anti mucosa gastrica"], ["ema", "Endomysial antibodies", "EMA|Anti-endomisio|Anticorpi anti endomisio|Anti-endomisio IgA"], ["lupus-anticoagulant", "Lupus anticoagulant", "LAC|Anticoagulante lupico"]]),
  ]),
  ...T("Lipids", "blood", [
    ["total-cholesterol", "Total cholesterol", "Cholesterol|Colesterolo|Colesterolo totale|Colesterolemia", CHOL],
    ["hdl", "HDL cholesterol", "HDL|Colesterolo HDL|HDL-C", CHOL], ["ldl", "LDL cholesterol", "LDL|Colesterolo LDL|LDL-C|LDL calcolato|Colesterolo LDL calcolato", CHOL], ["non-hdl", "Non-HDL cholesterol", "Non HDL|Colesterolo non HDL", CHOL],
    ["triglycerides", "Triglycerides", "Trigliceridi|TG", { "mg/dL": 1, "mmol/L": 0.01129 }],
    ["lpa", "Lipoprotein(a)", "Lp(a)|Lipoproteina(a)", { "mg/dL": 1 }], ["apob", "Apolipoprotein B", "ApoB|Apolipoproteina B", { "mg/dL": 1, "g/L": 0.01 }],
    ["apoa1", "Apolipoprotein A1", "ApoA1|Apolipoproteina A1|Apolipoprotein A-I|Apolipoproteina AI", MASS], ["vldl", "VLDL cholesterol", "VLDL|Colesterolo VLDL", CHOL], ["cholesterol-ratio", "Total/HDL cholesterol ratio", "Colesterolo totale/HDL|Rapporto colesterolo totale/HDL|Rapporto colesterolo/HDL|Cholesterol/HDL ratio", RATIO],
  ]),
  ...T("Sugar", "blood", [
    ["glucose", "Glucose", "Glicemia|Glucosio|Blood glucose|Fasting glucose|Glicemia a digiuno|Glucosio ematico", { "mg/dL": 1, "mmol/L": 0.05551 }],
    ["hba1c", "HbA1c", "Glycated haemoglobin|Glycated hemoglobin|Emoglobina glicata|Emoglobina glicosilata|A1c|HbA1c (IFCC)|HbA1c IFCC|Haemoglobin A1c|Hemoglobin A1c", { "mmol/mol": 1, "%": [1 / 10.93, 23.5 / 10.93] }],
    ["insulin", "Insulin", "Insulina|Insulinemia", { "µIU/mL": 1, "mIU/L": 1 }],
    ["glucose-2h", "Glucose, after 2 hours", "Glicemia dopo 120 minuti|Glicemia 120 minuti|Glicemia 120 min|Glucosio 120 minuti|2-hour glucose", { "mg/dL": 1, "mmol/L": 0.05551 }], ["average-glucose", "Estimated average glucose", "Glicemia media stimata|eAG", { "mg/dL": 1, "mmol/L": 0.05551 }],
    ["homa", "HOMA index", "Indice HOMA|HOMA-IR|HOMA|HOMA index IR", RATIO], ["c-peptide", "C-peptide", "Peptide C|C peptide", { "ng/mL": 1, "µg/L": 1, "nmol/L": null }], ["fructosamine", "Fructosamine", "Fruttosamina", { "µmol/L": 1 }],
  ]),
  ...T("Iron", "blood", [
    ["iron", "Iron", "Ferro|Sideremia|Ferro sierico|Serum iron", { "µg/dL": 1, "µmol/L": 0.1791 }], ["ferritin", "Ferritin", "Ferritina", { "ng/mL": 1, "µg/L": 1 }],
    ["transferrin", "Transferrin", "Transferrina", { "mg/dL": 1, "g/L": 0.01 }], ["transferrin-saturation", "Transferrin saturation", "TSAT|Saturazione transferrina|Saturazione della transferrina", PCT],
    ["tibc", "Total iron-binding capacity", "TIBC|Capacità ferro legante totale|Capacità totale ferro legante|Capacità totale di legame del ferro|Transferrina TIBC", { "µg/dL": 1, "µmol/L": 0.1791 }], ["uibc", "Unsaturated iron-binding capacity", "UIBC|Capacità ferro legante latente|Capacità ferro legante insatura", { "µg/dL": 1, "µmol/L": 0.1791 }], ["transferrin-receptor", "Transferrin receptor, soluble", "Recettore solubile della transferrina|sTfR", { "mg/L": 1 }],
  ]),
  ...T("Vitamins", "blood", [
    ["vitamin-d", "Vitamin D (25-OH)", "Vitamin D|Vitamina D|25-OH vitamin D|25-OH vitamina D|25-OH vitamina D3|Vitamina D3 25-OH|Vitamina D totale|Vitamina D 25-OH totale|25-OH vitamina D totale|D3 25-OH + D2 25-OH|Vitamina D 25-OH|25-hydroxyvitamin D|25-OH vitamin D total|Vitamin D 25-OH|Vitamin D 25-OH total|Vitamin D 25-OH total (D2 + D3)|Total vitamin D|Vitamin D total|Vitamin D, 25-hydroxy|25-idrossivitamina D|Vitamina D (25-idrossi)|25-OH-D", { "ng/mL": 1, "nmol/L": 2.496 }],
    ["b12", "Vitamin B12", "B12|Vitamina B12|Cobalamina|Cobalamin", { "pg/mL": 1, "ng/L": 1, "pmol/L": 0.7378 }],
    ["folate", "Folate", "Folic acid|Folati|Acido folico|Folato", { "ng/mL": 1, "µg/L": 1, "nmol/L": 2.266 }],
    ["homocysteine", "Homocysteine", "Omocisteina", { "µmol/L": 1 }],
    ["active-b12", "Active vitamin B12", "Holotranscobalamin|Olotranscobalamina|Vitamina B12 attiva", { "pmol/L": 1 }], ["calcitriol", "Calcitriol", "Calcitriolo|1,25-diidrossivitamina D|1,25-dihydroxyvitamin D", { "pg/mL": 1, "ng/L": 1, "pmol/L": null }],
    ["vitamin-a", "Vitamin A", "Vitamina A|Retinol|Retinolo", { "µg/dL": 1, "µg/L": 10, "mg/L": 0.01, "µmol/L": null }], ["vitamin-b1", "Vitamin B1", "Vitamina B1|Tiamina|Thiamine", { "µg/L": 1, "ng/mL": 1, "nmol/L": null }], ["vitamin-b6", "Vitamin B6", "Vitamina B6|Piridossina|Pyridoxine|Piridossalfosfato", { "µg/L": 1, "ng/mL": 1, "nmol/L": null }],
    ["vitamin-c", "Vitamin C", "Vitamina C|Acido ascorbico|Ascorbic acid", { "mg/L": 1, "mg/dL": 0.1, "µmol/L": null }], ["vitamin-e", "Vitamin E", "Vitamina E|Tocoferolo|Tocopherol|Alfa-tocoferolo", { "mg/L": 1, "mg/dL": 0.1, "µmol/L": null }], ["vitamin-k", "Vitamin K", "Vitamina K|Vitamina K1", { ...NG, "nmol/L": null }],
    ["zinc", "Zinc", "Zinco|Serum zinc|Zinchemia|Zinco sierico", { "µg/dL": 1, "µg/L": 10, "µmol/L": null }], ["copper", "Copper", "Rame|Cupremia|Rame sierico", { "µg/dL": 1, "µg/L": 10, "µmol/L": null }], ["selenium", "Selenium", "Selenio|Selenio sierico", { "µg/L": 1, "ng/mL": 1, "µg/dL": 0.1, "µmol/L": null }],
  ]),
  ...T("Thyroid", "blood", [
    ["tsh", "TSH", "Thyrotropin|Tireotropina|Thyroid stimulating hormone|Ormone tireotropo|TSH reflex", IU],
    ["ft4", "Free T4", "FT4|T4 libero|Tiroxina libera|Free thyroxine|T4 free", { "pg/mL": 1, "ng/L": 1, "ng/dL": 0.1, "pmol/L": 1.287 }],
    ["ft3", "Free T3", "FT3|T3 libero|Triiodotironina libera|Free triiodothyronine|T3 free", { "pg/mL": 1, "ng/L": 1, "pmol/L": 1.536 }],
    ["anti-tpo", "Anti-TPO antibodies", "Anti-TPO|TPO antibodies|Thyroid peroxidase antibodies|Anti-thyroid peroxidase antibodies|Thyroid peroxidase antibody|Anticorpi anti-TPO|Anticorpi anti tireoperossidasi|AbTPO", { "IU/mL": 1 }],
    ["anti-tg", "Anti-thyroglobulin antibodies", "Anti-TG|Anticorpi anti tireoglobulina|AbTG", { "IU/mL": 1 }],
    ["t4", "T4, total", "Total T4|T4|T4 totale|Tiroxina|Tiroxina totale|Thyroxine", { "µg/dL": 1, "nmol/L": null }], ["t3", "T3, total", "Total T3|T3|T3 totale|Triiodotironina|Triiodotironina totale|Triiodothyronine", { "ng/mL": 1, "ng/dL": 100, "nmol/L": null }],
    ["trab", "TSH receptor antibodies", "TRAb|Anticorpi anti recettore TSH|Anticorpi anti recettore del TSH", { "U/L": 1 }], ["thyroglobulin", "Thyroglobulin", "Tireoglobulina|HTG|TG", NG], ["calcitonin", "Calcitonin", "Calcitonina", PG],
  ]),
  ...T("Hormones", "blood", [
    ["testosterone", "Testosterone, total", "Testosterone|Total testosterone|Testosterone totale", { "ng/mL": 1, "ng/dL": 100, "nmol/L": 3.467 }],
    ["free-testosterone", "Testosterone, free", "Testosterone|Free testosterone|Testosterone libero", { "pg/mL": 1, "pmol/L": 3.467 }],
    ["oestradiol", "Oestradiol", "Estradiol|Estradiolo|E2|17-beta estradiolo", { "pg/mL": 1, "ng/L": 1, "pmol/L": 3.671 }],
    ["prolactin", "Prolactin", "Prolattina|PRL", { "ng/mL": 1, "µg/L": 1 }], ["lh", "LH", "Luteinising hormone|Luteinizing hormone|Ormone luteinizzante", HORM], ["fsh", "FSH", "Follicle stimulating hormone|Ormone follicolo stimolante", HORM],
    ["cortisol", "Cortisol", "Cortisolo", { "µg/dL": 1, "nmol/L": 27.59 }], ["pth", "PTH", "Parathyroid hormone|Paratormone", { "pg/mL": 1, "ng/L": 1 }], ["shbg", "SHBG", "Sex hormone binding globulin|Globulina legante gli ormoni sessuali", { "nmol/L": 1 }],
    ["bioavailable-testosterone", "Testosterone, bioavailable", "Testosterone biodisponibile|Bioavailable testosterone", { "ng/mL": 1, "ng/dL": 100, "nmol/L": 3.467 }], ["dht", "Dihydrotestosterone", "DHT|Diidrotestosterone", { "pg/mL": 1, "ng/mL": 0.001, "ng/dL": 0.1 }], ["progesterone", "Progesterone", "Progesteronemia", { "ng/mL": 1, "µg/L": 1, "nmol/L": null }], ["17-oh-progesterone", "17-OH progesterone", "17-idrossiprogesterone|17-hydroxyprogesterone|17 alfa idrossiprogesterone", { "ng/mL": 1, "µg/L": 1, "nmol/L": null }],
    ["dheas", "DHEA-S", "Deidroepiandrosterone solfato|DHEA solfato|DHEA sulfate", { "µg/dL": 1, "µg/L": 10, "µmol/L": null }], ["androstenedione", "Androstenedione", "Delta 4 androstenedione|D4-androstenedione", { "ng/mL": 1, "ng/dL": 100, "nmol/L": null }], ["amh", "Anti-Müllerian hormone", "AMH|Ormone antimulleriano|Ormone anti-mülleriano", { "ng/mL": 1, "pmol/L": null }], ["beta-hcg", "Beta-hCG", "Beta HCG|hCG|Gonadotropina corionica|BHCG", HORM],
    ["acth", "ACTH", "Corticotropina|Ormone adrenocorticotropo|Adrenocorticotropic hormone", { "pg/mL": 1, "ng/L": 1, "pmol/L": null }], ["aldosterone", "Aldosterone", "Aldosteronemia", { "pg/mL": 1, "ng/L": 1, "ng/dL": 0.1, "pmol/L": null }], ["renin", "Renin", "Renina|Renina diretta|Renina attiva", IU], ["gh", "Growth hormone", "GH|Ormone della crescita|Somatotropina|HGH", NG],
    ["igf1", "IGF-1", "IGF-I|Somatomedina C|Somatomedin C|IGF 1", { ...NG, "nmol/L": null }], ["epo", "Erythropoietin", "EPO|Eritropoietina", HORM], ["gastrin", "Gastrin", "Gastrina|Gastrinemia", PG],
  ]),
  ...T("Electrolytes", "blood", [
    ["sodium", "Sodium", "Sodio|Sodio sierico|Na|Na+|Sodiemia", ION], ["potassium", "Potassium", "Potassio|Potassio sierico|K|K+|Potassiemia|Kaliemia", ION], ["chloride", "Chloride", "Cloro|Cloruro|Cl|Cloremia", ION], ["bicarbonate", "Bicarbonate", "Bicarbonato|Bicarbonati|HCO3", ION],
    ["calcium", "Calcium", "Calcio|Ca|Calcemia|Calcio totale|Calcio sierico|Total calcium", { "mg/dL": 1, "mmol/L": 0.2495 }], ["magnesium", "Magnesium", "Magnesio|Mg|Magnesiemia", { "mg/dL": 1, "mmol/L": 0.4114 }],
    ["phosphate", "Phosphate", "Phosphorus|Fosforo|Fosfato|Fosforemia|Fosforo inorganico", { "mg/dL": 1, "mmol/L": 0.3229 }],
    ["ionised-calcium", "Calcium, ionised", "Calcio ionizzato|Ionized calcium|Ionised calcium|Calcio libero", { "mmol/L": 1, "mg/dL": null }], ["corrected-calcium", "Calcium, corrected", "Calcio corretto|Corrected calcium|Calcio corretto per albumina", { "mg/dL": 1, "mmol/L": 0.2495 }],
    ["osmolality", "Osmolality", "Osmolalità|Osmolarità|Osmolalità plasmatica|Osmolarità plasmatica", { "mOsm/kg": 1, "mOsm/L": null }], ["lactate", "Lactate", "Lattato|Acido lattico|Lactic acid", { "mmol/L": 1, "mg/dL": null }],
  ]),
  ...T("Inflammation", "blood", [
    ["crp", "CRP", "C-reactive protein|PCR|Proteina C reattiva|hs-CRP|PCR ultrasensibile", { "mg/L": 1, "mg/dL": 0.1 }], ["esr", "ESR", "VES|Erythrocyte sedimentation rate|Velocità di eritrosedimentazione|Velocità eritrosedimentazione", { "mm/h": 1 }],
    ["procalcitonin", "Procalcitonin", "Procalcitonina|PCT", NG], ["il6", "Interleukin 6", "IL-6|Interleuchina 6", PG], ["mucoproteins", "Mucoproteins", "Mucoproteine|Glicoproteina acida|Alfa 1 glicoproteina acida|Orosomucoide", MASS],
  ]),
  ...T("Clotting", "blood", [
    ["inr", "INR", "PT-INR|PT INR", RATIO], ["pt", "Prothrombin time", "PT|Tempo di protrombina|Tempo di Quick", { "s": 1 }], ["pt-activity", "Prothrombin activity", "Attività protrombinica|PT|Tempo di protrombina|PT %|PT attività|Attività di protrombina", PCT], ["pt-ratio", "Prothrombin time ratio", "PT ratio|Ratio PT", RATIO], ["aptt-ratio", "aPTT ratio", "PTT ratio|Ratio aPTT|Ratio PTT", RATIO], ["aptt", "aPTT", "PTT|Tempo di tromboplastina parziale|APTT sec", SEC],
    ["fibrinogen", "Fibrinogen", "Fibrinogeno", { "mg/dL": 1, "g/L": 0.01 }], ["d-dimer", "D-dimer", "D-dimero|Dimero D", { "ng/mL": 1, "µg/L": 1 }],
    ["thrombin-time", "Thrombin time", "Tempo di trombina|TT", SEC], ["antithrombin", "Antithrombin", "Antitrombina|Antitrombina III|Antithrombin III|AT III", PCT], ["protein-c", "Protein C", "Proteina C coagulativa|Proteina C anticoagulante|Proteina C", PCT], ["protein-s", "Protein S", "Proteina S|Proteina S libera|Proteina S anticoagulante|Free protein S", PCT], ["factor-viii", "Factor VIII", "Fattore VIII", PCT],
  ]),
  ...T("Heart and muscle", "blood", [
    ["ck", "Creatine kinase", "CK|CPK|Creatinchinasi|Creatina chinasi|Creatinfosfochinasi", ENZ], ["ldh", "LDH", "Lactate dehydrogenase|Lattato deidrogenasi|Latticodeidrogenasi", ENZ], ["nt-probnp", "NT-proBNP", "NT proBNP|proBNP", { "pg/mL": 1, "ng/L": 1 }],
    ["bnp", "BNP", "Brain natriuretic peptide|Peptide natriuretico", PG], ["ck-mb", "CK-MB", "CPK-MB|Creatinchinasi MB", { "ng/mL": 1, "µg/L": 1, "U/L": null }], ["troponin-i", "Troponin I", "Troponina I|hs-Troponina I|Troponina I ultrasensibile|High-sensitivity troponin I", { "ng/L": 1, "pg/mL": 1, "ng/mL": 0.001 }], ["troponin-t", "Troponin T", "Troponina T|hs-Troponina T|Troponina T ultrasensibile|High-sensitivity troponin T", { "ng/L": 1, "pg/mL": 1, "ng/mL": 0.001 }],
    ["myoglobin", "Myoglobin", "Mioglobina", NG], ["aldolase", "Aldolase", "Aldolasi", ENZ],
  ]),
  ...T("Prostate", "blood", [["psa", "PSA", "PSA total|Total PSA|PSA totale|Antigene prostatico specifico", { "ng/mL": 1, "µg/L": 1 }], ["free-psa", "PSA, free", "Free PSA|PSA libero|PSA free", { "ng/mL": 1, "µg/L": 1 }], ["psa-ratio", "PSA, free/total", "PSA libero/totale|Rapporto PSA libero/totale|PSA ratio|Free/total PSA|PSA free/total", { "%": 1, "": 0.01 }]]),
  ...T("Tumour markers", "blood", [
    ["cea", "CEA", "Antigene carcinoembrionario|Antigene carcino-embrionario|Carcinoembryonic antigen", NG], ["ca-19-9", "CA 19-9", "Antigene CA 19-9|GICA", { "IU/mL": 1 }], ["ca-125", "CA 125", "Antigene CA 125", { "IU/mL": 1 }], ["ca-15-3", "CA 15-3", "Antigene CA 15-3", { "IU/mL": 1 }],
    ["afp", "Alpha-fetoprotein", "AFP|Alfafetoproteina|Alfa 1 fetoproteina", { "ng/mL": 1, "µg/L": 1, "IU/mL": null }], ["nse", "Neuron-specific enolase", "NSE|Enolasi neurone specifica|Enolasi neurono-specifica", NG], ["chromogranin-a", "Chromogranin A", "Cromogranina A|CgA", NG],
  ]),
  ...T("Infections", "blood", ANY([
    ["hbsag", "Hepatitis B surface antigen", "HBsAg|Antigene Australia|Antigene di superficie epatite B"], ["anti-hbs", "Hepatitis B surface antibodies", "Anti-HBs|HBsAb|Anticorpi anti HBs"], ["anti-hbc", "Hepatitis B core antibodies", "Anti-HBc|HBcAb|Anticorpi anti HBc|Anti-HBc totali"], ["anti-hcv", "Hepatitis C antibodies", "Anti-HCV|HCV Ab|Anticorpi anti HCV"], ["hav-igg", "Hepatitis A IgG", "HAV IgG|Anti-HAV IgG|Anticorpi anti HAV IgG"], ["hav-igm", "Hepatitis A IgM", "HAV IgM|Anti-HAV IgM|Anticorpi anti HAV IgM"],
    ["hiv", "HIV test", "HIV|Anti-HIV|HIV 1/2|Anti HIV 1/2|HIV Ag/Ab|Anticorpi anti HIV|HIV 1-2 Ab/Ag"], ["treponema", "Syphilis antibodies", "TPHA|TPPA|Anticorpi anti Treponema pallidum|Treponema pallidum"], ["rpr", "RPR", "VDRL"], ["h-pylori-igg", "Helicobacter pylori IgG", "Anticorpi anti Helicobacter pylori|Anticorpi anti Helicobacter pylori IgG"],
    ["toxoplasma-igg", "Toxoplasma IgG", "Anticorpi anti toxoplasma IgG|Toxo IgG"], ["toxoplasma-igm", "Toxoplasma IgM", "Anticorpi anti toxoplasma IgM|Toxo IgM"], ["rubella-igg", "Rubella IgG", "Rosolia IgG|Anticorpi anti rosolia IgG"], ["rubella-igm", "Rubella IgM", "Rosolia IgM|Anticorpi anti rosolia IgM"], ["cmv-igg", "Cytomegalovirus IgG", "CMV IgG|Citomegalovirus IgG|Anticorpi anti citomegalovirus IgG"], ["cmv-igm", "Cytomegalovirus IgM", "CMV IgM|Citomegalovirus IgM|Anticorpi anti citomegalovirus IgM"],
    ["ebv-vca-igg", "Epstein-Barr VCA IgG", "EBV VCA IgG|EBV IgG|VCA IgG"], ["ebv-vca-igm", "Epstein-Barr VCA IgM", "EBV VCA IgM|EBV IgM|VCA IgM"], ["ebna-igg", "Epstein-Barr EBNA IgG", "EBNA IgG|EBV EBNA IgG"], ["varicella-igg", "Chickenpox IgG", "Varicella IgG|Varicella zoster IgG|VZV IgG|Anticorpi anti varicella IgG"], ["measles-igg", "Measles IgG", "Morbillo IgG|Anticorpi anti morbillo IgG"], ["mumps-igg", "Mumps IgG", "Parotite IgG|Anticorpi anti parotite IgG"],
    ["borrelia-igg", "Borrelia IgG", "Lyme IgG|Anticorpi anti Borrelia IgG"], ["borrelia-igm", "Borrelia IgM", "Lyme IgM|Anticorpi anti Borrelia IgM"],
  ])),
  ...T("Urine", "urine", [
    ["urine-creatinine", "Creatinine, urine", "Creatinine|Creatinina|Urine creatinine|Creatinina urinaria|Creatininuria", { "mg/dL": 1, "g/L": 0.01, "mmol/L": 0.0884 }],
    ["urine-albumin", "Albumin, urine", "Albumin|Albumina|Urine albumin|Microalbumin|Microalbuminuria|Albuminuria|Albumina urinaria", { "mg/L": 1 }], ["acr", "Albumin/creatinine ratio", "ACR|Rapporto albumina/creatinina", { "mg/g": 1, "mg/mmol": 0.1131 }],
    ["urine-haemoglobin", "Haemoglobin, urine", "Haemoglobin|Hemoglobin|Emoglobina|Urine haemoglobin|Emoglobina urine|Emoglobinuria", { "mg/dL": 1 }], ["urine-white-cells", "White blood cells, urine", "White blood cells|White cells|WBC|Leucocytes|Leukocytes|Leucociti|Globuli bianchi|Urine leucocytes|Leucociti urine|Leukocyte esterase|Esterasi leucocitaria", { "/µL": 1 }],
    ["urine-red-cells", "Red blood cells, urine", "Red blood cells|Red cells|RBC|Erythrocytes|Eritrociti|Globuli rossi|Emazie|Emazie urine|Eritrociti urine", { "/µL": 1 }], ["urine-bilirubin", "Bilirubin, urine", "Bilirubin|Bilirubina|Urine bilirubin|Bilirubina urine", { "mg/dL": 1 }],
    ["urine-ph", "pH, urine", "pH|pH urine|pH urinario|Urine pH", RATIO], ["urine-gravity", "Specific gravity, urine", "Specific gravity|Peso specifico|Densità urine", RATIO],
    ["urine-glucose", "Glucose, urine", "Glucose|Glucosio|Urine glucose|Glucosio urine|Glicosuria", { "mg/dL": 1, "mmol/L": 0.05551 }], ["urine-protein", "Protein, urine", "Protein|Proteine|Urine protein|Proteine urine|Proteinuria", { "mg/dL": 1, "mg/L": 10 }],
    ["urine-ketones", "Ketones, urine", "Ketones|Corpi chetonici|Chetoni|Chetonuria|Chetoni urine", { "mg/dL": 1, "mmol/L": null }], ["urine-urobilinogen", "Urobilinogen, urine", "Urobilinogen|Urobilinogeno|Urobilinogeno urine", { "mg/dL": 1, "µmol/L": null, "": null }], ["urine-protein-24h", "Protein, urine in 24 hours", "Proteinuria 24 ore|Proteinuria 24h|Proteine urine 24 ore|Proteinuria delle 24 ore", { "mg/24h": 1, "g/24h": 0.001 }],
    ...ANY([["urine-nitrite", "Nitrite, urine", "Nitrite|Nitrites|Nitriti|Nitriti urine"], ["urine-colour", "Colour, urine", "Colore|Colore urine|Urine colour|Urine color"], ["urine-appearance", "Appearance, urine", "Aspetto|Aspetto urine|Urine appearance"], ["urine-epithelial", "Epithelial cells, urine", "Epithelial cells|Cellule epiteliali|Cellule epiteliali squamose|Cellule di sfaldamento|Cellule epiteliali di sfaldamento"], ["urine-casts", "Casts, urine", "Casts|Cilindri|Cilindri ialini|Cilindri urine"],
      ["urine-crystals", "Crystals, urine", "Crystals|Cristalli|Cristalli urine"], ["urine-bacteria", "Bacteria, urine", "Bacteria|Batteri|Flora batterica|Batteri urine"], ["urine-yeast", "Yeast, urine", "Yeast|Lieviti|Miceti"], ["urine-mucus", "Mucus, urine", "Mucus|Muco|Filamenti di muco"], ["urine-culture", "Urine culture", "Urinocoltura|Urocoltura|Esame colturale urine"],
      ["urine-volume", "Urine volume", "Diuresi|Volume urinario|Diuresi 24 ore|Volume urine 24 ore"], ["urine-sodium", "Sodium, urine", "Sodiuria|Sodio urinario|Urine sodium"], ["urine-potassium", "Potassium, urine", "Potassiuria|Potassio urinario|Urine potassium"], ["urine-calcium", "Calcium, urine", "Calciuria|Calcio urinario|Urine calcium"], ["urine-phosphate", "Phosphate, urine", "Fosfaturia|Fosforo urinario|Fosfato urinario|Urine phosphate"], ["urine-uric-acid", "Uric acid, urine", "Uricuria|Acido urico urinario|Urine uric acid"], ["urine-cortisol", "Cortisol, urine", "Cortisolo urinario|Cortisolo libero urinario|Cortisoluria|Urine cortisol"]]),
  ]),
  ...T("Stool", "stool", [
    ["calprotectin", "Calprotectin", "Calprotectina|Calprotectina fecale|Faecal calprotectin|Fecal calprotectin", { "µg/g": 1, "mg/kg": 1 }], ["elastase", "Pancreatic elastase", "Elastasi fecale|Elastasi pancreatica|Elastasi pancreatica fecale|Faecal elastase", { "µg/g": 1 }],
    ...ANY([["occult-blood", "Occult blood", "Sangue occulto|Sangue occulto fecale|Sangue occulto nelle feci|Ricerca sangue occulto|Faecal occult blood|FIT|SOF"], ["h-pylori-stool", "Helicobacter pylori antigen", "Antigene Helicobacter pylori|Antigene fecale Helicobacter pylori|Helicobacter pylori feci"], ["stool-culture", "Stool culture", "Coprocoltura"], ["stool-parasites", "Stool parasites", "Esame parassitologico|Esame parassitologico feci|Parassiti fecali"]]),
  ]),
  ...T("Measurements", "body", [
    ["systolic", "Blood pressure, upper", "Systolic|Systolic blood pressure|Pressione sistolica|Pressione massima", { "mmHg": 1 }], ["diastolic", "Blood pressure, lower", "Diastolic|Diastolic blood pressure|Pressione diastolica|Pressione minima", { "mmHg": 1 }],
    ["pulse", "Pulse", "Heart rate|Frequenza cardiaca|Battito cardiaco", { "bpm": 1 }], ["weight", "Weight", "Body weight|Peso|Peso corporeo", { "kg": 1 }],
    ["height", "Height", "Altezza|Statura", { "cm": 1 }], ["bmi", "BMI", "Body mass index|Indice di massa corporea|IMC", { "kg/m²": 1 }], ["waist", "Waist", "Circonferenza vita|Girovita|Waist circumference", { "cm": 1 }], ["temperature", "Temperature", "Temperatura|Temperatura corporea|Body temperature", { "°C": 1 }], ["spo2", "Oxygen saturation", "Saturazione ossigeno|Saturazione|SpO2|SatO2|Saturazione di ossigeno", PCT],
  ]),
  ...T("Bone density", "bone", BONE),
  ...T("Eyesight", "eyes", [...EYE_LINES.flatMap((l) => EYES.map((e) => [`${l.id}-${e.id}`, `${l.label}, ${e.words[0]}`, [l.label, ...l.names.split("|")].flatMap((n) => e.words.flatMap((w) => [`${n} ${w}`, `${w} ${n}`])).join("|"), l.units])),
    ["eye-pd", "Pupillary distance", "Interpupillary distance|Distanza interpupillare|Distanza pupillare", { "mm": 1 }]]),
];
export const GROUPS = [...new Set(TESTS.map((t) => t.group)), "Other"];

const GREEK = { "α": "alpha", "β": "beta", "γ": "gamma" };
/** Case, accents, spaces and punctuation don't matter. "%" and "#" do: they tell a share from a count. */
export const plainName = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[αβγ]/g, (c) => GREEK[c]).replaceAll("%", "pct").replaceAll("#", "abs").replace(/[^\p{L}\p{N}]/gu, "");
/** Names that really do mean two things. Any other repeat is a mistake, and a test catches it. */
export const SHARED = new Set(["TG", "Azotemia", "Creatinine", "Creatinina", "Albumin", "Albumina", "Glucose", "Glucosio", "Testosterone", "Neutrophils", "Neutrofili", "Granulociti neutrofili", "NEUT", "Lymphocytes", "Linfociti", "LYMPH", "Monocytes", "Monociti", "MONO", "Eosinophils", "Eosinofili", "Granulociti eosinofili", "EOS", "Basophils", "Basofili", "Granulociti basofili", "BASO",
  "Haemoglobin", "Hemoglobin", "Emoglobina", "White blood cells", "White cells", "WBC", "Leucocytes", "Leukocytes", "Leucociti", "Globuli bianchi", "Red blood cells", "Red cells", "RBC", "Erythrocytes", "Eritrociti", "Globuli rossi", "Emazie", "Bilirubin", "Bilirubina", "PCT", "PT", "Tempo di protrombina", ...TWICE].map(plainName));

const byName = new Map(), byId = new Map(TESTS.map((t) => [t.id, t]));
for (const t of TESTS) for (const n of new Set([t.name, ...t.names].map(plainName))) byName.set(n, [...(byName.get(n) || []), t]);

/** extra: { tests: the user's own, with { name, names, unit, range, group }, names: { plainName: testId }, sex } */
export const testById = (id, extra) => byId.get(id) || extra?.tests?.find((t) => t.id === id) || null;

/** For choosing: with a few of its other names, so that an Italian name can be recognised. */
export const longName = (t) => { const seen = new Set([plainName(t.name)]), more = (t.names || []).filter((n) => !/[#%]$/.test(n) && !seen.has(plainName(n)) && seen.add(plainName(n))).slice(0, 4); return more.length ? `${t.name} (${more.join(", ")})` : t.name; };

const fits = (t, unit) => !t.units || readUnit(unit) in t.units;
function lookUp(name, extra) {
  const n = plainName(name);
  if (!n) return [];
  const list = byName.get(n) || [], own = (extra?.tests || []).filter((t) => [t.name, ...(t.names || [])].some((x) => plainName(x) === n));
  return own.length === 1 && list.length === 1 ? own : [...list, ...own];   // kept as an own test before the list had it: new results stay with the earlier ones until the user joins the two
}
/** { test }, { options, usual } when the name means several tests, or { test: null }. Never the nearest guess. */
export function matchTest(name, unit = "", extra) {
  let found = lookUp(name, extra);
  // "Emoglobina (HGB)", "TSH - Tireotropina": both parts must mean the same test.
  const parts = !found.length && (String(name).match(/^(.+?)\s*[([](.+)[)\]]\s*$/) || String(name).match(/^(.+?)\s+[-–]\s+(.+)$/));
  if (parts) { const a = lookUp(parts[1], extra), b = lookUp(parts[2], extra); found = a.filter((t) => b.includes(t)); }
  const known = extra?.names?.[plainName(name)], kept = known && testById(known, extra);
  // What was chosen last time settles an unknown name, but not one that really has two meanings: the next report may mean the other.
  if (kept && !(found.length > 1 && found.includes(kept)) && (!unit || fits(kept, unit) || !found.some((t) => t !== kept && fits(t, unit)))) return { test: kept };
  if (found.length > 1 && unit) { const some = found.filter((t) => fits(t, unit)); if (some.length === 1) return { test: some[0] }; }
  return found.length > 1 ? { options: found, ...(kept && { usual: known }) } : { test: found[0] || null };
}

const UNITS = ["mg/dL", "g/dL", "g/L", "mg/L", "µg/dL", "µg/L", "ng/mL", "ng/dL", "ng/L", "pg/mL", "pg", "mmol/L", "µmol/L", "nmol/L", "pmol/L", "mmol/mol", "mEq/L", "U/L", "IU/mL", "mIU/L", "mIU/mL", "µIU/mL", "fL", "%", "L/L", "s", "mm/h", "mL/min", "mL/min/1.73m²", "mg/g", "mg/mmol", "mmHg", "kg", "bpm", "kU/L", "mOsm/kg", "mOsm/L", "µg/g", "mg/kg", "mg/24h", "g/24h", "cm", "kg/m²", "g/cm²", "°C", "10³/µL", "10⁶/µL", "10⁹/L", "10¹²/L", "/µL", "ratio"];
const SUP = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9 };
const unitKey = (s) => s.toLowerCase().replace(/\s+/g, "").replace(/μ/g, "µ").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (x) => `^${[...x].map((c) => SUP[c]).join("")}`).replace(/micro|^mc(?=[glui])|^u(?=(g|l|mol|iu|ui|u)\b)/g, "µ").replace(/\/(mcl|ul|mmc|mm\^?3)$/, "/µl")
  .replace(/ui(?=\/)/, "iu").replace(/^(cell[se]?|cellule)\/µl$/, "/µl").replace(/^(x|×)(?=10)/, "").replace(/^10(\*|e|\*\*)(?=\d)/, "10^").replace(/^(k|migliaia|mila)\/µl$/, "10^3/µl").replace(/^(m|milioni)\/µl$/, "10^6/µl").replace("1,73", "1.73").replace(/m\^?2$/, "m^2");
const SAME = { "iu/l": "U/L", "µu/ml": "µIU/mL", "mu/l": "mIU/L", "mu/ml": "mIU/mL", "u/ml": "IU/mL", "mm/ora": "mm/h", "mm/1h": "mm/h", "sec": "s", "sec.": "s", "battiti/min": "bpm", "/min": "bpm", "kiu/l": "kU/L", "mg/die": "mg/24h", "g/die": "g/24h", "mg/24ore": "mg/24h", "g/24ore": "g/24h", "mg/24hr": "mg/24h", "g/24hr": "g/24h" };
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

// Apple's recogniser takes l, I, i, 1, | and / for one another: "mg/di", "ngimi", "Ul/mL".
const alike = (s) => s.toLowerCase().replace(/\s+/g, "").replace(/[µμ]/g, "u").replace(/[iI1|/]/g, "l");
/** For a unit badly read from a picture: the only unit of this test that looks the same, or null. */
export function unitOf(text, testId) {
  const t = String(text).trim(), units = byId.get(testId)?.units;
  if (!t || !units || isUnit(t)) return null;
  const good = new Set([...unitNames].filter(([, u]) => u in units).flatMap(([k, u]) => [k, k.replace("iu", "ui")].flatMap((x) => [x, x.replace("/", "")]).filter((x) => alike(x) === alike(t)).map(() => u)));
  return good.size === 1 ? [...good][0] : null;
}

const line = (f) => (Array.isArray(f) ? f : [f, 0]);
/** null when there is no safe conversion. */
export function convert(testId, number, from, to) {
  const a = readUnit(from), b = readUnit(to), units = byId.get(testId)?.units;
  if (a === b) return number;
  if (!units || (units[a] ?? null) === null || (units[b] ?? null) === null) return null;
  const [m, c] = line(units[a]), [n, d] = line(units[b]);
  return ((number - c) / m) * n + d;
}
/** With as many significant figures as were typed, and at least two. */
export function showConverted(number, typed) {
  const digits = Math.max(2, String(typed).replace(/\D/g, "").replace(/^0+/, "").length), places = Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(number) || 1)));
  return (number * (1 + 1e-12)).toFixed(Math.min(places, 10));   // 5.55 is stored as 5.5499…
}
