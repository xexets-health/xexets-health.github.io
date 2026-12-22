// From words with places to a suggestion. The papers here are written out; tests/reading.test.mjs reads real ones.
import test from "node:test";
import assert from "node:assert/strict";
import { suggest } from "../js/suggest.js";
import { REPORT } from "./papers.mjs";

const extra = { tests: [], names: {}, pins: new Set() };
/** texts: [x, y, text] on A4, or an array of pages. */
const reading = (texts, { sure = true, c = 99 } = {}) => ({ v: 1, reader: sure ? "pdf" : "tesseract", sure, pages: (Array.isArray(texts[0]?.[0]) ? texts : [texts]).map((page) => {
  const lines = new Map();
  for (const [x, y, t, cc] of page) { let at = x; for (const w of t.split(" ")) { const width = w.length * 5.6; lines.set(y, [...(lines.get(y) || []), { t: w, x: at / 595, y: (y - 9) / 842, w: width / 595, h: 11 / 842, c: cc ?? (sure ? 100 : c) }]); at += width + 3; } }
  return { w: 595, h: 842, turn: 0, lines: [...lines].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a.x - b.x)) };
}) });
const COL = [40, 220, 310, 400], HEAD = [[40, 140, "Esame"], [220, 140, "Risultato"], [310, 140, "Unità"], [400, 140, "Valori di riferimento"]];
const table = (rows, { head = HEAD, col = COL, y = 160 } = {}) => [...head, ...rows.flatMap((r, i) => r.map((t, c) => (t ? [col[c], y + i * 20, t] : null)).filter(Boolean))];
const run = (texts, o) => suggest(reading(texts, o), extra), short = (s) => s.rows.map((r) => [r.name, r.raw, r.unit, r.range, r.test]);
const one = (row, o) => { const s = run(table([row]), o); assert.equal(s.rows.length, 1, JSON.stringify(s)); return s.rows[0]; };

test("the invented report: every row, its heading and its date", () => {
  const s = run(REPORT); assert.equal(s.rows.length, 11); assert.deepEqual(short(s)[0], ["Leucociti", "5,20", "10^3/µL", "4,00 - 10,00", "white-cells"]); assert.deepEqual(short(s)[7], ["Colesterolo totale", "212 *", "mg/dL", "< 200", "total-cholesterol"]); assert.deepEqual(short(s)[9].slice(0, 4), ["PCR", "<0,1", "mg/dL", "< 0,5"]);
  assert.deepEqual([s.kind, s.date, s.dateIs, s.place, s.patient], ["lab", "2026-11-12", "sample", "LABORATORIO AURORA (inventato)", "PROVA INVENTATA"]);
  assert.deepEqual(s.rows.filter((r) => !r.clear).map((r) => [r.name, r.why.length > 0]), [["Ferritina", true]]); assert.deepEqual(s.left, []);
  assert.equal(s.rows[0].at.page, 1); assert.ok(s.rows[0].at.y < 186 / 842 && s.rows[0].at.y + s.rows[0].at.h > 186 / 842);
});
test("the previous result is never taken for the new one", () => {
  const head = [[40, 140, "Test"], [200, 140, "Result"], [270, 140, "Previous"], [350, 140, "Units"], [440, 140, "Reference range"]], col = [40, 200, 270, 350, 440];
  assert.deepEqual(short(run(table([["TSH", "2.10", "4.90", "mIU/L", "0.27 - 4.20"], ["Ferritin", "", "88", "ng/mL", "30 - 400"]], { head, col })), ), [["TSH", "2.10", "mIU/L", "0.27 - 4.20", "tsh"]]);
  const before = run(table([["TSH", "4,90", "2,10", "mUI/L", "0,27 - 4,20"]], { head: [[40, 140, "Esame"], [200, 140, "Precedente"], [270, 140, "Esito"], [350, 140, "U.M."], [440, 140, "Riferimento"]], col })); assert.equal(before.rows[0].raw, "2,10");
  assert.equal(run(table([["Ferritin", "", "88", "ng/mL", "30 - 400"]], { head, col })).left.length, 1, "a row with only an old result is shown, not dropped");
});
test("two values without headings are never clear", () => {
  const s = run(table([["TSH", "2,10", "4,90", "0,27 - 4,20"]], { head: [], col: [40, 200, 270, 440] })); assert.ok(s.rows.every((r) => !r.clear)); assert.equal(s.rows.length + s.left.length, 1);
});
test("without headings, the usual order is used", () => { assert.deepEqual(short(run(table([["TSH", "2,10", "mUI/L", "0,27 - 4,20"]], { head: [] }))), [["TSH", "2,10", "mUI/L", "0,27 - 4,20", "tsh"]]); });
test("blood and urine: the heading decides, until the next one", () => {
  const s = run(table([["Emoglobina", "14,1", "g/dL", "13,0 - 17,5"], ["ESAME URINE"], ["Emoglobina", "assente", "", "assente"], ["Glucosio", "assente", "mg/dL", "assente"], ["pH", "6,0", "", "5,0 - 7,5"], ["CHIMICA CLINICA"], ["Glucosio", "92", "mg/dL", "70 - 100"]]));
  assert.deepEqual(s.rows.map((r) => r.test), ["haemoglobin", "urine-haemoglobin", "urine-glucose", "urine-ph", "glucose"]);
});
test("misreadings are never clear, and the reason is given", () => {
  for (const [row, why] of [[["Eritrociti", "4741", "10^6/µL", "4,50 - 5,90"], /range|decimal/i], [["TSH", "1,82", "mUI/L", "0,27 - 420"], /decimal/i], [["PCR", "<0,1", "mg/dL", "<05"], /range/i], [["Leucociti", "§,20", "10^3/µL", "4,00 - 10,00"], /number/i], [["Colesterolo totale", "212°", "mg/dL", "< 200"], /number/i], [["Colesterolo totale", "212+", "mg/dL", "< 200"], /number/i], [["Leucociti", "5,20", "1043/pL", "4,00 - 10,00"], /unit/i], [["Ferritina", "1.234", "ng/mL", "30 - 400"], /two ways|1\.234/i], [["Zonulina", "12", "ng/mL", "< 20"], /which test/i]]) {
    const r = one(row); assert.equal(r.clear, false, row.join(" ")); assert.match(r.why.join(" "), why, row.join(" "));
  }
  assert.equal(one(["Eritrociti", "4,71", "10^6/µL", "4,50 - 5,90"]).clear, true);
});
test("a scan's row isn't clear when one of its words was hard to read", () => {
  const rows = table([["TSH", "2,10", "mUI/L", "0,27 - 4,20"]]); assert.equal(suggest(reading(rows, { sure: false }), extra).rows[0].clear, true);
  assert.equal(suggest(reading(rows.map((w) => (w[2] === "2,10" ? [...w, 61] : w)), { sure: false }), extra).rows[0].clear, false);
});
test("names and ranges over two lines, notes and methods under a row", () => {
  const s = run([...HEAD, [40, 160, "Vitamina D"], [220, 160, "18,6 *"], [310, 160, "ng/mL"], [400, 160, "30,0 - 100,0"], [40, 171, "(25-OH)"], [40, 200, "Colesterolo LDL"], [220, 200, "101"], [310, 200, "mg/dL"], [400, 200, "Uomini: < 130"], [400, 212, "Donne: < 120"], [40, 224, "Metodo: enzimatico"], [40, 250, "TSH"], [220, 250, "1,82"], [310, 250, "mUI/L"], [400, 250, "0,27 - 4,20"]]);
  assert.deepEqual(short(s), [["Vitamina D (25-OH)", "18,6 *", "ng/mL", "30,0 - 100,0", "vitamin-d"], ["Colesterolo LDL", "101", "mg/dL", "Uomini: < 130; Donne: < 120", "ldl"], ["TSH", "1,82", "mUI/L", "0,27 - 4,20", "tsh"]]); assert.equal(s.rows[1].clear, false);
});
test("two columns of results on one page", () => {
  const head = [[40, 140, "Esame"], [130, 140, "Risultato"], [190, 140, "Unità"], [320, 140, "Esame"], [410, 140, "Risultato"], [470, 140, "Unità"]];
  const s = run([...head, [40, 160, "TSH"], [130, 160, "1,82"], [190, 160, "mUI/L"], [320, 160, "Ferritina"], [410, 160, "88"], [470, 160, "ng/mL"]]); assert.deepEqual(s.rows.map((r) => [r.name, r.raw, r.unit]), [["TSH", "1,82", "mUI/L"], ["Ferritina", "88", "ng/mL"]]);
});
test("a second page repeats the headings, and rows go on", () => {
  const top = [[40, 60, "LABORATORIO AURORA"], [40, 90, "Data prelievo: 12/11/2026"]], s = run([[...top, ...table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"]])], [...top, ...table([["Ferritina", "88", "ng/mL", "30 - 400"]]), [40, 800, "Pagina 2 di 2"]]]);
  assert.deepEqual(s.rows.map((r) => [r.name, r.at.page]), [["TSH", 1], ["Ferritina", 2]]); assert.deepEqual(s.left, []);
});
test("dates: the sample, else the report; never birth or printing; nothing when unsure", () => {
  const rows = table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"]]), date = (...lines) => { const s = run([...lines.map((t, i) => [40, 40 + i * 16, t]), ...rows]); return [s.date, s.dateIs]; };
  assert.deepEqual(date("Nato il: 01/01/1970", "Data stampa: 20/11/2026", "Data referto: 14/11/2026"), ["2026-11-14", "report"]);
  assert.deepEqual(date("Date of birth: 01/01/1970", "Collected: 3 Feb 2024 08:15", "Reported: 05/02/2024"), ["2024-02-03", "sample"]);
  assert.deepEqual(date("Nato il 01/01/1970", "Stampato il 20/11/2026"), ["", ""]); assert.deepEqual(date("Milano, 14/11/2026"), ["2026-11-14", "report"]);
  assert.deepEqual(date("Data prelievo: 12/11/2026", "Data prelievo: 13/11/2026"), ["", ""]); assert.deepEqual(date("Data prelievo: 12/11/2099"), ["", ""]);
});
test("a scan report and a letter: kind, date and text, and no results", () => {
  const mri = run([[40, 60, "CENTRO DIAGNOSTICO BETA"], [40, 90, "RISONANZA MAGNETICA POLSO DESTRO"], [40, 110, "Data esame: 20/05/2025"], [40, 140, "Non si osservano fratture. Cisti di 4 mm sul versante dorsale."]]); assert.deepEqual([mri.kind, mri.date, mri.rows.length], ["scan", "2025-05-20", 0]); assert.match(mri.text, /Cisti di 4 mm/); assert.deepEqual(mri.left, []);
  const letter = run([[40, 60, "Invented Clinic"], [40, 90, "11 January 2025"], [40, 120, "Dear Dr Example,"], [40, 140, "I reviewed this patient today. Please repeat ferritin in 3 months."]]); assert.deepEqual([letter.kind, letter.date, letter.rows.length], ["letter", "2025-01-11", 0]);
});
test("a row's place keeps its columns apart, so the picture can leave out the space between them", () => {
  const { at } = one(["TSH", "1,82", "mUI/L", "0,27 - 4,20"]); assert.equal(at.parts.length, 4); assert.ok(at.parts.every((q, i, a) => q.w > 0 && (!i || q.x > a[i - 1].x + a[i - 1].w))); assert.ok(Math.abs(at.parts[1].x - 220 / 595) < 0.01);
});
test("a line with a number that wasn't understood is always shown", () => {
  const s = run(table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"], ["", "", "", ""], ["12,5", "", "", ""]])); assert.deepEqual(s.left.map((l) => [l.text, l.at.page]), [["12,5", 1]]);
});

// ------------------------------------------------------------------ found by the review of 22 December
const FIVE = [40, 200, 270, 350, 440], five = (old, y = 140) => [[40, y, "Esame"], [200, y, "Risultato"], ...(old ? [[270, y, old]] : []), [350, y, "Unità"], [440, y, "Valori di riferimento"]];
const OLD = [["Ferritina", "", "88", "ng/mL", "30 - 400"], ["Glicemia", "92", "105", "mg/dL", ""]];
test("however the old column is headed, an old result is never suggested as the new one", () => {
  for (const h of ["Prec.", "Esito prec.", "Valore prec.", "Ris. prec.", "Val. preced.", "Ultimo", "03/02/2025", "Colonna X", ""]) {
    const s = run(table(OLD, { head: five(h), col: FIVE })); assert.ok(!s.rows.some((r) => /88|105/.test(r.raw)), `${h}: ${JSON.stringify(short(s))}`); assert.ok(s.left.some((l) => l.text.includes("88")) || !h, `${h}: the old 88 is shown`);
    if (["Colonna X", ""].includes(h)) assert.ok(s.rows.every((r) => !r.clear), h);
  }
});
test("a heading over two lines still names the old column", () => {
  for (const head of [[...five("Risultato"), [200, 151, "attuale"], [270, 151, "precedente"]], [...five(""), [270, 151, "precedente"]], [[270, 129, "Precedente"], ...five("Risultato")]]) {
    const s = run(table(OLD, { head, col: FIVE, y: 175 })); assert.ok(!s.rows.some((r) => /88|105/.test(r.raw)), JSON.stringify(short(s))); assert.equal(s.rows.find((r) => r.name === "Glicemia").raw, "92");
  }
});
test("two numbers under one heading are never joined", () => {
  const s = run(table([["Glicemia", "92", "105", "mg/dL", ""]], { head: five("Risultato"), col: FIVE })); assert.equal(s.rows[0].raw, "92"); assert.equal(s.rows[0].clear, false); assert.match(s.rows[0].why.join(" "), /105/);
});
test("each part of a row's picture carries the heading above it", () => { assert.deepEqual(one(["TSH", "1,82", "mUI/L", "0,27 - 4,20"]).at.parts.map((q) => q.head), ["Esame", "Risultato", "Unità", "Valori di riferimento"]); });
const GLU = ["Glucosio", "92", "mg/dL", "70 - 100"], CREA = ["Creatinina", "0,93", "mg/dL", "0,70 - 1,20"];
const notUrine = (s, name) => { const r = s.rows.find((x) => x.name === name); assert.ok(r, name); assert.ok(!(r.clear && /^urine/.test(r.test || "")), JSON.stringify([r.test, r.clear])); return r; };
test("blood on a page after the urine page isn't filed as urine", () => {
  const p1 = table([["ESAME URINE"], ["pH", "6,0", "", "5,0 - 7,5"]]), p2 = [[40, 122, "CHIMICA CLINICA"], ...table([GLU, CREA])], s = run([p1, p2]); assert.equal(notUrine(s, "Glucosio").test, "glucose"); assert.equal(notUrine(s, "Creatinina").test, "creatinine");
  assert.equal(notUrine(run([p1, table([GLU])]), "Glucosio").clear, false);   // nothing says which: never clear
});
test("a comment or a test name that mentions urine isn't a heading", () => {
  const comment = run(table([["CHIMICA CLINICA"], CREA, ["Si consiglia di ripetere anche esame delle urine"], GLU])); assert.equal(notUrine(comment, "Glucosio").test, "glucose");
  const split = run([...HEAD, [40, 160, "CHIMICA CLINICA"], [40, 180, "Albumina urinaria"], [220, 191, "12"], [310, 191, "mg/L"], [400, 191, "< 20"], ...GLU.map((t, i) => [COL[i], 215, t])]); assert.equal(notUrine(split, "Glucosio").test, "glucose");
});
test("rows above a page's first heading are never dropped", () => {
  const rows = [["Ferritina", "88", "ng/mL", "30 - 400"], ["Vitamina D", "18,6 *", "ng/mL", "30,0 - 100,0"]], early = rows.flatMap((r, i) => r.map((t, c) => [COL[c], 60 + i * 20, t])), tsh = table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"]]);
  for (const s of [run([tsh, [...early, ...tsh]]), run([...early, ...tsh])]) { const all = [...s.rows.map((r) => r.raw), ...s.left.map((l) => l.text)].join(" | "); assert.match(all, /88/); assert.match(all, /18,6/); }
  assert.equal(run(REPORT).left.length, 0);
});
test("dates: a label above counts, a bare date on a lab report doesn't, and acceptance isn't the sample", () => {
  const rows = table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"]]), date = (...top) => { const s = run([...top, ...rows]); return [s.date, s.dateIs]; };
  assert.deepEqual(date([40, 60, "Data di nascita"], [200, 60, "Sesso"], [40, 73, "01/01/1970"], [200, 73, "M"]), ["", ""]); assert.deepEqual(date([40, 60, "20/11/2026"]), ["", ""]);
  assert.deepEqual(date([40, 60, "Data prelievo"], [40, 73, "12/11/2026"]), ["2026-11-12", "sample"]); assert.deepEqual(date([40, 60, "Data accettazione: 12/11/2026"]), ["2026-11-12", ""]);
});
test("the patient's name, however it is printed; never a number", () => {
  const rows = table([["TSH", "1,82", "mUI/L", "0,27 - 4,20"]]), who = (...top) => run([...top, ...rows]).patient;
  assert.equal(who([40, 60, "Paziente:"], [200, 60, "MARIO PROVA"]), "MARIO PROVA"); assert.equal(who([40, 60, "Cognome: PROVA"], [40, 76, "Nome: MARIO"]), "PROVA MARIO"); assert.equal(who([40, 60, "Paziente"], [40, 73, "MARIO PROVA"]), "MARIO PROVA");
  assert.equal(who([40, 60, "Patient name: Mario Prova"]), "Mario Prova"); assert.equal(who([40, 60, "Patient ID: 12345"]), ""); assert.equal(who([40, 60, "Paziente: MARIO PROVA nato il 01/01/1970"]), "MARIO PROVA");
});
