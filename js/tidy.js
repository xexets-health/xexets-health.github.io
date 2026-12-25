// Tidy up: what in the records could be better, and saving what was found in a document. Nothing here is urgent, and nothing typed is ever replaced.
import { putItem } from "./records.js";
import { KINDS, TOPICS, entries, entryById, resultsOf, items, extras, titleOf, textStates, docText, setSetting, saveEntry, editable, checkResult, rowProblem } from "./entries.js";
import { matchTest, testById, plainName, likelyUnit } from "./catalogue.js";
import { kindOfText } from "./suggest.js";

const READ = ["text", "scanned"];
/** Lines with a known test and a number after it. The names may have numbers of their own, so this only says whether it is worth a look. */
const LINE = /^(\p{L}[^\d<>≤≥]*?)[\s:*↑↓]+[<>≤≥]?\s*\d+(?:[.,]\d+)?(?!\S*[/.-]\d)/u;
const looked = new WeakMap();
/** What kind of document this seems to be, from its words, and how many results it seems to have. Kept per item: texts are long. */
function look(r, item, extra) {
  const was = looked.get(item);
  if (was) return was;
  const found = item.text.split("\n").map((l) => { const m = l.trim().match(LINE); return m ? matchTest(m[1].trim(), "", extra) : {}; }).filter((f) => f.test || f.options), values = found.length, x = { values, kind: values < 2 ? kindOfText(item.text) : found.every((f) => f.test?.id.startsWith("eye-")) ? "eye" : "lab" };
  looked.set(item, x);
  return x;
}
const key = (why, id) => `tidy:${why}:${id}`;
const skipped = (r, why, id) => !!r.items[key(why, id)]?.value;
const textItem = (r, f) => r.items[`text:${f.id}`];

/** Every reason for one record, with what a "no thanks" is about: [{ entry, why, of }]. */
function reasons(r, e, states, extra) {
  const files = e.files || [], out = [], add = (why, ...of) => { const left = of.filter((id) => !skipped(r, why, id)); if (left.length) out.push({ entry: e.id, why, of: left }); };
  if (e.conflictOf || !files.length) return out;
  const read = files.filter((f) => READ.includes(states.get(f.id)) && textItem(r, f).text), seen = read.map((f) => ({ f, ...look(r, textItem(r, f), extra) })), results = resultsOf(r, e.id), kind = seen.find((x) => x.kind !== "note")?.kind || "note";
  // Values typed by hand, or saved from this document before, are enough.
  if (["lab", "measure", "note", ...TOPICS].includes(e.kind) && !results.some((x) => !x.at)) add("values", ...seen.filter((x) => x.values > (e.kind === "lab" ? 0 : 1) && !results.some((y) => y.at.file === x.f.id)).map((x) => x.f.id));
  if (read.length) {
    if (e.title === KINDS[e.kind] || !e.title) add("title", e.id);
    if (e.kind === "note" && kind !== "note") add("type", e.id);
    if (e.dateIs === "added") add("date", e.id);
  }
  add("failed", ...files.filter((f) => states.get(f.id) === "failed").map((f) => f.id));
  return out;
}
/** Newest record first. -> [{ entry, why: "values" | "title" | "type" | "date" | "failed" }] */
export function toTidy(r) {
  const states = textStates(r), extra = extras(r);
  return entries(r).sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : a.created > b.created ? -1 : 1)).flatMap((e) => reasons(r, e, states, extra).map(({ entry, why }) => ({ entry, why })));
}
const dismiss = (r, list) => { for (const { why, of } of list) for (const id of of) setSetting(r, key(why, id), true); };
/** For good, on every device. A document added later counts again. */
export function dismissTidy(r, id) { const e = entryById(r, id); if (e) dismiss(r, reasons(r, e, textStates(r), extras(r))); }
/** The files whose words are known, so something can be suggested from them. */
export const readFiles = (r, e) => { const states = textStates(r); return (e.files || []).filter((f) => READ.includes(states.get(f.id))); };
export const hasText = (r, e) => { const texts = docText(r); return (e.files || []).some((f) => texts.get(f.id)); };

/**
 * A row as it stands: may it be saved, and what speaks against it?
 * x: a row, with what the app doubted (why). edited: changed by the user, so looked at. accepted: the user's own yes or no.
 * all: the rows of the same document. -> { use, test, why, problem, unit }; unit: what it probably says instead
 */
export function rowState(r, x, { entry, date, all = [] }) {
  const extra = extras(r), test = x.own || x.choosing ? null : (x.test && testById(x.test, extra)) || matchTest(x.name, x.unit, extra).test || null, id = test?.id || `test:${plainName(x.name)}`, problem = rowProblem(x, extra), unit = likelyUnit(x.unit), live = checkResult(r, { ...x, test: id, entry, date }).filter((w) => !w.info).map((w) => w.text);
  const twin = all.some((y) => y !== x && y.accepted !== false && (y.test || matchTest(y.name, y.unit, extra).test?.id || `test:${plainName(y.name)}`) === id);
  const why = [...new Set([...(x.edited ? [] : x.why || []), ...(x.choosing ? ["Choose which test this is."] : live), ...(twin && !x.choosing ? ["This test is there more than once. Check which one is right."] : [])])];
  return { use: !problem && !x.choosing && (x.accepted ?? !why.length), test, why, problem, unit };
}

const plainWords = (s) => s.split(/\s+/).map(plainName).filter(Boolean).sort().join(" ");
export const samePerson = (a, b) => plainWords(a) === plainWords(b);
/** The names seen on documents, to notice someone else's. */
export function rememberPatients(r, names = []) {
  const known = r.items.patients?.value || [], fresh = names.filter((n) => !known.some((x) => samePerson(x, n)));
  if (fresh.length) putItem(r, { type: "setting", id: "patients", value: [...known, ...fresh] });
}

export const sameResult = (x) => `${x.test || plainName(x.name)}|${String(x.raw).replace(/[\s*]/g, "")}`;
const same = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
/**
 * Puts the fields and the rows into the record as it is now. base: the record when the page was opened; whatever has changed since stays.
 * Afterwards the record leaves the list, except for values that weren't saved.
 */
export function saveTidy(r, base, fields, rows, names = []) {
  if (!entryById(r, base.id)) throw new Error("This record was deleted on another device.");
  const now = editable(r, base.id), { seen } = now, extra = extras(r), idOf = (x) => sameResult({ ...x, test: x.test || matchTest(x.name, x.unit, extra).test?.id });
  for (const group of [["title"], ["kind", "also"], ["date", "dateIs"], ["place"]]) if (group.every((k) => same(now[k], base[k]))) for (const k of group) now[k] = fields[k];
  const there = new Set(now.results.map(idOf)), free = (id) => { while (r.items[id]) id += "x"; return id; };
  for (const x of rows) if (!there.has(idOf(x))) now.results.push({ ...x, id: free(x.id) });
  saveEntry(r, now, seen);
  rememberPatients(r, names);
  dismiss(r, reasons(r, entryById(r, base.id), textStates(r), extra).filter((x) => x.why !== "values"));
}
