// Reading the documents of a record on this device, and putting what was found into its form to be checked.
import { StopError, readFile } from "../reading.js";
import { suggest } from "../suggest.js";
import { combine } from "../waiting.js";
import { extras } from "../entries.js";
import { showDate } from "../values.js";
import { plainName } from "../catalogue.js";
import { app, records } from "./frame.js";

const TEXT_MAX = 20000;
/** Reads one attachment. -> Reading; the app stays open meanwhile. */
export async function readOne(f, onProgress, alive) {
  const bytes = await app.keeper.openFile(f);
  if (!alive()) { bytes.fill(0); throw new StopError(); }
  return readFile(bytes, { kind: f.kind, alive, onProgress: (x) => { app.keeper.session.activity(); onProgress(x); } });
}
export async function readAll(files, onProgress, alive) {
  const list = [];
  for (const [i, f] of files.entries()) list.push({ file: f.id, reading: await readOne(f, (x) => onProgress((i + x) / files.length), alive) });
  return combine(list);
}
/** An ID for a new row that no result has yet, here or in the records. */
export function unused(id, d) { while (records().items[id] || d.results.some((x) => x.id === id)) id += "x"; return id; }

const isBlank = (x) => ![x.name, x.raw, x.unit, x.range, x.note].some((v) => String(v ?? "").trim());
const sameResult = (x) => `${x.test || plainName(x.name)}|${String(x.raw).replace(/[\s*]/g, "")}`;
/** Adds what was read to a form: rows to check, and only the boxes still empty. Nothing typed is changed. -> the suggestion */
export function applyReading(d, reading) {
  const s = suggest(reading, extras(records())), before = d.review, texts = {}, place = (at) => { const q = reading.pages[at.page - 1]; return { ...at, file: q.file, page: q.page }; };
  d.results = d.results.filter((x) => !isBlank(x));
  const known = new Set(d.results.map(sameResult)), fresh = s.rows.map((x, n) => ({ ...x, n })).filter((x) => !known.has(sameResult(x)));
  for (const x of fresh) { const at = place(x.at); d.results.push({ id: unused(`${d.id}-${at.file.slice(0, 8)}-r${x.n}`, d), name: x.name, raw: x.raw, unit: x.unit, range: x.range, note: "", origin: reading.reader, at, ...(x.test && { test: x.test }), why: x.why, clear: x.clear }); }
  if (!String(d.date || "").trim() && s.date) { d.date = showDate(s.date); d.dateIs = s.dateIs; }
  if (!String(d.place || "").trim()) d.place = s.place;
  reading.pages.forEach((q, i) => { texts[q.file] = `${texts[q.file] ? `${texts[q.file]}\n\n` : ""}${s.texts[i]}`.slice(0, TEXT_MAX); });
  d.review = {
    sure: reading.sure && before?.sure !== false, picture: !!before?.picture || reading.pages.some((q) => q.picture), names: [...new Set([...(before?.names || []), ...(s.patient ? [s.patient] : [])])],
    there: (before?.there || 0) + s.rows.length - fresh.length, texts: { ...before?.texts, ...texts }, files: [...new Set([...(before?.files || []), ...reading.pages.map((q) => q.file)])],
    pages: [...(before?.pages || []), ...reading.pages.map((q) => `${q.file}:${q.page}`)], turns: { ...before?.turns, ...Object.fromEntries(reading.pages.filter((q) => q.turn).map((q) => [`${q.file}:${q.page}`, q.turn])) },
    left: [...(before?.left || []), ...s.left.map((x, n) => { const at = place(x.at); return { id: `left-${at.file.slice(0, 8)}-${n}`, text: x.text, at }; })],
  };
  return s;
}
/** A file taken out of the form takes along what was read in it and not checked yet. */
export function withoutFile(d, id) {
  d.files = d.files.filter((f) => f.id !== id);
  const v = d.review; if (!v?.files.includes(id)) return;
  d.results = d.results.filter((x) => x.at?.file !== id || x.checked || x.id in d.seen);
  v.files = v.files.filter((f) => f !== id); v.left = v.left.filter((x) => x.at.file !== id); v.pages = v.pages.filter((q) => !q.startsWith(`${id}:`)); delete v.texts[id];
  if (!v.files.length) delete d.review;
}
