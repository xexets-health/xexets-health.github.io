// A record written by a model on the user's own computer, pasted in as text. The app never talks to a model: this is the prompt for it, and the way back.
import { KINDS, TOPICS } from "./entries.js";
import { readDate, readValue } from "./values.js";

export const PROMPT = `You copy one medical document, in Italian or English, into a short text form that an app will read. Look at the document I attach. If I attach none, ask me for it.

Answer with this form only, with nothing before or after it:

Type: one of ${Object.keys(KINDS).filter((k) => !TOPICS.includes(k)).map((k) => KINDS[k]).join(", ")}
Title: a short title in English
Date: when the sample was taken or the exam was done, as day/month/year
Place: the laboratory, clinic or hospital
Doctor: the doctor, if named

Results:
name | value | unit | reference range

Text:
the conclusions or comments, word for word, in the original language
End

Rules
- Always finish with the line "End", so that the app can tell that nothing is missing.
- Write one line under "Results:" for each measured value, with exactly three "|" in it. Include every value from every page, in the order of the document. Leave the unit or range empty if there is none.
- Name: the usual English name of the test, for example "Emoglobina" is Haemoglobin, "Leucociti" is White blood cells, "Glicemia" is Glucose. Keep what tells two tests apart, such as urine, free, total, IgA or %. If you aren't sure of the English name, copy the name as printed.
- Value, unit and range: copy them exactly as printed, with the same decimal comma or point, minus sign, "<" or ">", and marks such as *. Don't convert or round anything.
- Read each number again from the document before writing it, and check that it stands in the row and column you are copying. If a number can't be read, write ? as the value. Never guess.
- If a range has several parts, for example for men and women, write them on the same line, separated by "; ".
- Leave out results from earlier exams, and the patient's name, address and tax code.
- Bone densitometry: the type is Scan report. Use only the total lines, with these names: "Bone density, X", "T-score, X" and "Z-score, X", where X is "lumbar spine L1-L4", "femoral neck, right", "femoral neck, left", "total hip, right" or "total hip, left". Each is a line of its own under "Results:", so one row of the document gives three lines.
- Eye tests: the type is Eye test. Use names such as "Sphere, right eye", "Cylinder, left eye", "Axis, right eye".
- Leave a line empty if the document doesn't say. Don't add advice or explanations.`;

const LABELS = [["kind", /^(?:type|tipo)$/i], ["title", /^(?:title|titolo)$/i], ["date", /^(?:date|data)$/i], ["place", /^(?:place|lab|laboratory|luogo|laboratorio)$/i], ["person", /^(?:doctor|medico|dottore)$/i], ["results", /^(?:results?|risultat[oi])$/i], ["text", /^(?:text|testo|notes?|note)$/i]];
const TYPES = { lab: /^(?:blood tests?|lab(?:oratory)?(?: tests?| report)?|(?:esam[ei]|analisi) del sangue|analisi)$/i, measure: /^(?:measurements?|misur[ae]|misurazion[ei])$/i, eye: /^(?:eye tests?|esame (?:della vista|oculistico))$/i, scan: /^(?:scan(?: reports?)?|imaging|referto|radiologia)$/i, visit: /^(?:visits?|visita(?: medica)?)$/i, letter: /^(?:letters?|lettera)$/i, note: /^(?:notes?|nota)$/i, vaccination: /^(?:vaccinations?|vaccin[oi]|vaccinazion[ei])$/i };
const NOTHING = /^(?:[-–—?]|n\/?[ad]|none|empty|null|nessun[oa]?)$/i, MOST = 400000;
/** Bold, code marks and the backslashes some models put before signs. A single * is the lab's own mark. */
const plain = (s) => s.replace(/\*\*|__|`/g, "").replace(/\\(?=[<>*_|~#-])/g, "").trim();
const cell = (s) => { const t = plain(s).replace(/^[-−–]\s*(?=\d)/, "-"); return NOTHING.test(t) ? "" : t; };
const labelOf = (s) => { const m = plain(s.replace(/^\s*(?:#+|[-*•])\s+/, "")).match(/^([\p{L} ]{2,12}?)\s*:\s*(.*)$/u), key = m && LABELS.find(([, r]) => r.test(m[1]))?.[0]; return key && { key, value: m[2].trim() }; };

/** -> { fields: { kind, title, date, place, person, text }, rows: [{ name, raw, unit, range }], odd: lines not understood, cut: does the end seem to be missing? }. Throws a sentence for the user. */
export function readPasted(text, now = new Date()) {
  const all = String(text).slice(0, MOST).replace(/\r\n?/g, "\n");
  if (all.includes("exactly three \"|\" in it")) throw new Error("This is the prompt itself. Paste what the model answered.");
  const f = { kind: "", title: "", date: "", place: "", person: "", text: "" }, rows = [], odd = [], words = []; let at = "";
  const lines = all.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "\n").split("\n"), last = lines.findLastIndex((x) => /^\W*end\W*$/i.test(x)), cut = last < 0;
  for (const line of cut ? lines : lines.slice(0, last)) {
    if (/^\s*(?:```|~~~)/.test(line)) { if (at === "text") at = "end"; continue; }
    if (at === "end") continue;
    if (at === "text") { words.push(line.trimEnd()); continue; }
    const l = labelOf(line);
    if (l?.key === "text") { at = "text"; if (l.value) words.push(l.value); continue; }
    if (l?.key === "results") { at = "results"; if (l.value && !NOTHING.test(l.value)) odd.push(l.value); continue; }
    if (l) {
      at = "fields"; const v = NOTHING.test(l.value) ? "" : l.value, said = `${plain(line.replace(/^\s*(?:#+|[-*•])\s+/, ""))}`;
      if (!v) continue;
      if (l.key === "kind") { f.kind = Object.keys(TYPES).find((k) => TYPES[k].test(v)) || ""; if (!f.kind) odd.push(said); }
      else if (l.key === "date") { try { readDate(v, now); f.date = v; } catch { odd.push(said); } } else f[l.key] = v;
      continue;
    }
    if (!line.trim() || !at) { if (!line.trim() || !line.includes("|")) continue; }   // talk before the form
    const cells = line.trim().replace(/^[-*•]\s+/, "").replace(/\\\|/g, "/").replace(/^\||\|$/g, (x, i) => (line.trim().startsWith("|") ? "" : i ? "|" : x)).split("|");
    if (cells.length > 1 && cells.every((c) => /^[\s:-]*$/.test(c))) continue;   // the line under a table's heading
    if (cells.length > 1 && /^(?:test|name|esame|nome)$/i.test(plain(cells[0])) && /^(?:value|result|valore|risultato)s?$/i.test(plain(cells[1]))) continue;
    const name = plain(cells[0]);
    if (cells.length < 2 || cells.length > 4 || !name) { odd.push(plain(line)); continue; }
    rows.push({ name, raw: cell(cells[1]), unit: cell(cells[2] || ""), range: cell(cells[3] || "") });
  }
  f.text = words.map((w) => w.replace(/\*\*/g, "")).join("\n").trim(); if (NOTHING.test(f.text)) f.text = "";
  if (!rows.length && ![f.title, f.date, f.place, f.person, f.text].some(Boolean)) throw new Error("This isn't a record in the form the app can read. Give the model the prompt, and paste its whole answer.");
  f.kind ||= rows.length ? "lab" : "note";
  return { fields: f, rows, odd, cut };
}

/** "Glucose" in a blood test is the one in blood, as the prompt asks for "urine" to be written. Only where nothing in the answer is about urine. -> a test's ID, or undefined */
export function bloodTest({ kind }, rows, { options } = {}) {
  if (kind !== "lab" || !options || rows.some((x) => /urin|\bspot\b|24 ?h/i.test(`${x.name} ${x.unit}`))) return undefined;
  const blood = options.filter((t) => t.sample === "blood"); return blood.length === 1 ? blood[0].id : undefined;
}

// ------------------------------------------------------------------ against the document
const numbers = (t) => [...String(t).replace(/[−–]/g, "-").matchAll(/(-\s?)?(\d+(?:[.,]\d+)*)/g)].map(([, minus, n]) => ({ minus: !!minus, n }));
const forms = (n) => [n.replaceAll(",", "."), n.replace(/[.,]/g, "")];
/** The rows whose number isn't among the document's words. A minus missing there says nothing: scanners lose them. */
export function notInText(rows, text) {
  const there = numbers(text); if (!there.length) return [];
  const exact = new Map(); for (const x of there) { const k = forms(x.n)[0]; exact.set(k, [...(exact.get(k) || []), x.minus]); }
  const joined = new Set(there.filter((x) => /^\d{1,3}(?:[.,]\d{3})+$/.test(x.n)).map((x) => forms(x.n)[1]));   // "1.234" for 1234
  return rows.filter((x) => { const v = readValue(x.raw), [n] = numbers(x.raw); if (v.kind === "text" || !n) return false; const k = forms(n.n)[0], signs = exact.get(k); return !(signs ? n.minus || signs.includes(false) : joined.has(k)); });
}
