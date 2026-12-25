// The kinds of record, what makes one valid, and every change to them. Values are kept exactly as typed; readings are worked out when shown.
import { putItem, deleteItem } from "./records.js";
import { readValue, readRange, flagOf, readDate, showDate } from "./values.js";
import { plainName, matchTest, testById, readUnit, convert, EYE_LINES } from "./catalogue.js";

/** In this order: of several types the first one leads, and decides what the form looks like. */
export const KINDS = { lab: "Blood test", measure: "Measurement", eye: "Eye test", scan: "Scan report", visit: "Visit", letter: "Letter", vaccination: "Vaccination", dental: "Dental", nutrition: "Nutrition/Diet", intolerance: "Allergy/Intolerances", note: "Note" };
/** The types that say what a record is about. They have no form of their own. */
export const TOPICS = ["dental", "nutrition", "intolerance"];
/** -> { kind, also }. Note stands for none of the others. also is left out for a single type, as in records from before. */
export function sortKinds(list) { const [kind = "note", ...also] = Object.keys(KINDS).filter((k) => k !== "note" && list.includes(k)); return { kind, also: also.length ? also : undefined }; }
export const kindsOf = (e) => { const { kind, also = [] } = sortKinds([e.kind, ...(e.also || [])]); return [kind, ...also]; };
export const HEALTH = { allergy: "Allergy", medication: "Medication", condition: "Condition" };
const FIELDS = ["kind", "also", "date", "dateIs", "title", "labels", "place", "person", "text", "files", "folder"], RESULT = ["entry", "order", "test", "name", "raw", "decimal", "unit", "range", "note", "origin", "at"];
const HEALTH_FIELDS = { allergy: ["name", "reaction", "text"], medication: ["name", "dose", "how", "since", "until", "text"], condition: ["name", "since", "until", "text"] };
const TEXT_MAX = 200000, LABEL_MAX = 40, TITLE_MAX = 60, FAR = 5;

export const items = (r, type) => Object.values(r.items).filter((i) => !i.deleted && i.type === type);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tidy = (s) => String(s ?? "").trim().replace(/[^\S\n]+/g, " ");

// ------------------------------------------------------------------ reading
export const localDay = (iso) => { const d = new Date(iso), two = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** Notes from before there were other kinds count as entries, dated when they were written. */
const asEntry = (i) => (i.type === "note" ? { labels: [], files: [], title: "", place: "", person: "", kind: "note", date: localDay(i.created), ...i, type: "entry" } : i);
export const entries = (r) => [...items(r, "entry"), ...items(r, "note")].map(asEntry);
export const entryById = (r, id) => { const i = r.items[id]; return i && !i.deleted && (i.type === "entry" || i.type === "note") ? asEntry(i) : null; };
export const resultsOf = (r, id) => items(r, "result").filter((x) => x.entry === id).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
/** Results whose report is gone, for example deleted on one device while they were added on another. */
export const lostResults = (r) => items(r, "result").filter((x) => !entryById(r, x.entry));

/** The date a record belongs to, saying so when it is only the day it was added. */
export const dateText = (e) => `${showDate(e.date)}${e.dateIs === "added" ? " (date added)" : ""}`;

/** A file's name says more than "Note", unless a camera made it up. */
const fileTitle = (files) => { const n = (files?.[0]?.name || "").replace(/\.\w+$/, "").trim(); return /^(image|picture|photo|foto|img|scan|dsc)[\s_.-]*\d*$/i.test(n) ? "" : n.slice(0, TITLE_MAX); };

export function titleOf(e) {
  if (e.title) return e.title;
  if (e.kind === "note" || !KINDS[e.kind]) { const line = (e.text || "").trim().split("\n")[0]; return !line ? fileTitle(e.files) || KINDS.note : line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX).trimEnd()}…` : line; }
  const who = e.kind === "visit" ? e.person || e.place : e.place || e.person;
  return who ? `${KINDS[e.kind]}, ${who}` : KINDS[e.kind];
}

/** What the user has added to the built-in list: { tests, names: { plainName: testId }, pins }, and whose ranges count: sex, "M" unless set otherwise. */
export function extras(r) {
  const names = {}, pins = new Set();
  for (const s of items(r, "setting")) if (s.id.startsWith("name:")) { if (s.value) names[s.id.slice(5)] = s.value; } else if (s.id.startsWith("pin:") && s.value) pins.add(s.id.slice(4));
  return { tests: items(r, "test"), names, pins, sex: r.items.sex && !r.items.sex.deleted ? r.items.sex.value : "M" };
}

// ------------------------------------------------------------------ the text inside documents, for searching
/** state: none for a PDF's own text, "scanned" when it was read from a picture, "scan" when (part of) it still has to be, "failed" when the file can't be opened. */
/** readings: where the lines and their places are kept, as [{ file, id, size }]. */
export const setText = (r, file, entry, text, state = "", readings = null) => putItem(r, { type: "text", id: `text:${file}`, entry, ...(state && { state }), ...(readings && { readings }), text: String(text).normalize("NFKC").replaceAll("\u00ad", "").slice(0, TEXT_MAX) });
/** file ID -> "text" | "scanned" | "scan" | "failed" */
export const textStates = (r) => new Map(items(r, "text").map((t) => [t.id.slice(5), t.state || "text"]));
/** A picture nobody has scanned, or a PDF known to hold one. */
export const needsScan = (f, states) => (states.has(f.id) ? states.get(f.id) === "scan" : f.kind !== "pdf");
export const docText = (r) => new Map(items(r, "text").map((t) => [t.id.slice(5), t.text]));
/** Once no record mentions a file, its text goes too. */
function dropTexts(r, files) {
  const used = new Set(Object.values(r.items).flatMap((i) => (i.files || []).map((f) => f.id)));
  for (const f of files || []) if (!used.has(f.id) && r.items[`text:${f.id}`] && !r.items[`text:${f.id}`].deleted) deleteItem(r, `text:${f.id}`);
}

// ------------------------------------------------------------------ settings and tags
export const setSetting = (r, id, value, when) => { if (r.items[id]?.value !== value) putItem(r, { ...(r.items[id]?.deleted ? {} : r.items[id]), type: "setting", id, value }, when); };
export const remember = (r, name, testId, when) => setSetting(r, `name:${plainName(name)}`, testId, when);
export const pin = (r, testId, on, when) => setSetting(r, `pin:${testId}`, !!on, when);

const labelKey = (s) => tidy(s).toLocaleLowerCase();
/** Every tag in use, most used first: [{ label, count }]. */
export function labels(r) {
  const all = new Map();
  for (const e of [...entries(r)].sort((a, b) => (a.created < b.created ? -1 : 1))) for (const l of e.labels) { const k = labelKey(l), x = all.get(k) || { label: l, count: 0 }; x.count++; all.set(k, x); }
  return [...all.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
/** One spelling per tag: the one already in use, otherwise the first one typed. */
export function cleanLabels(list, known = []) {
  const spelling = new Map(known.map((l) => [labelKey(l), l])), out = new Map();
  for (const l of list) {
    const t = tidy(l).replace(/\n/g, " "), k = labelKey(t);
    if (!t) continue;
    if (t.length > LABEL_MAX) throw new Error(`A tag can have up to ${LABEL_MAX} characters.`);
    if (!out.has(k)) out.set(k, spelling.get(k) || t);
  }
  return [...out.values()];
}
function relabel(r, from, change) {
  for (const e of entries(r)) if (e.labels.some((l) => labelKey(l) === labelKey(from))) putItem(r, { ...r.items[e.id], labels: cleanLabels(e.labels.flatMap((l) => (labelKey(l) === labelKey(from) ? change : [l]))) });
}
/** Renaming to a tag that exists joins the two. */
export function renameLabel(r, from, to) {
  const [name] = cleanLabels([to], labels(r).map((x) => x.label).filter((l) => labelKey(l) !== labelKey(from)));
  if (!name) throw new Error("Give the tag a name.");
  relabel(r, from, [name]);
}
/** One tag on several records at once. */
export function addLabel(r, ids, label) {
  const known = labels(r).map((x) => x.label), [name] = cleanLabels([label], known), wanted = new Set(ids); if (!name) throw new Error("Give the tag a name.");
  for (const e of entries(r)) if (wanted.has(e.id) && !e.labels.some((l) => labelKey(l) === labelKey(name))) putItem(r, { ...r.items[e.id], labels: cleanLabels([...e.labels, name], known) });
}
/** One more type for several records. */
export function addKind(r, ids, kind) {
  if (!KINDS[kind]) throw new Error("Choose what kind of record this is.");
  for (const id of ids) { const e = entryById(r, id); if (e && !kindsOf(e).includes(kind)) { const { also, ...was } = r.items[id], next = sortKinds([...kindsOf(e), kind]); putItem(r, { ...(was.type === "note" ? e : was), kind: next.kind, ...(next.also && { also: next.also }) }); } }
}
export const removeLabel = (r, label) => relabel(r, label, []);

// ------------------------------------------------------------------ saving
/**
 * seen: when each item was last changed, as far as the form knows. If one has changed since, both versions are kept.
 * An item that is the same as before is left alone, so saving twice does nothing.
 */
function put(r, item, fields, seen) {
  const was = r.items[item.id], now = was && !was.deleted ? asEntry(was) : null, next = pick(item, fields);
  if (now && was.type === item.type && same(pick(now, fields), next)) return was;
  if (now && was.type !== "waiting" && now.changed !== seen[item.id]) return putItem(r, { type: item.type, ...next, conflictOf: item.id });
  return putItem(r, { ...(now ? { created: now.created, ...pick(now, ["conflictOf"]) } : {}), type: item.type, id: item.id, ...next });
}
function removeAll(r, list, seen) {
  if (list.some((i) => i.changed !== seen[i.id])) throw new Error("This was changed on another device. Look at it again before deleting it.");
  for (const i of list) deleteItem(r, i.id);
}

/** A second version ("conflictOf") waits until the user picks one. Using it puts its content in the first one's place. */
export function useVersion(r, id) {
  const { conflictOf, ...mine } = r.items[id], first = r.items[conflictOf];
  if (!first || first.deleted) return void putItem(r, mine);
  // The files of both stay: one of them may be the only copy.
  const files = [...(mine.files || []), ...(first.files || []).filter((f) => !(mine.files || []).some((x) => x.id === f.id))];
  putItem(r, { ...mine, ...(files.length && { files }), id: conflictOf, created: first.created });
  for (const x of items(r, "result")) if (x.entry === id) putItem(r, { ...x, entry: conflictOf });
  deleteItem(r, id);
}
export const dropVersion = (r, id) => deleteItem(r, id);
export const versionsOf = (r, id) => Object.values(r.items).filter((i) => !i.deleted && i.conflictOf === id);

const optionalDate = (text, now, future) => (tidy(text) ? readDate(text, now, { future }) : "");
const blank = (x) => ![x.name, x.raw, x.unit, x.range, x.note].some((v) => tidy(v));

/** Checks one typed row and finds its test. Throws a sentence for the user. */
function readRow(x, extra) {
  const name = tidy(x.name), raw = tidy(x.raw);
  if (!name) throw new Error(`Add the name of the test for “${raw || tidy(x.unit) || tidy(x.range)}”.`);
  if (!raw) throw new Error(`${name} needs a value. Clear the row if you don't want it.`);
  const found = matchTest(name, x.unit, extra).test, id = x.own ? null : x.test && testById(x.test, extra) ? x.test : found?.id, v = readValue(raw, { ...x, test: id });
  if (v.kind === "ask") throw new Error(`${name}: is “${raw}” ${v.options.join(" or ")}?`);
  if (!id && !x.own) throw new Error(`${name}: choose which test this is.`);
  const { parts, ...at } = x.at || {};   // the columns are only for the picture
  return { ...pick(x, ["id", "decimal"]), ...(x.at && { at }), name, raw, unit: tidy(x.unit), range: tidy(x.range), note: tidy(x.note), origin: x.origin || "typed", test: id, own: !id, learn: !!id && found?.id !== id };
}

/** Why this row can't be saved as it is, or "". */
export const rowProblem = (x, extra) => { try { readRow(x, extra); return ""; } catch (e) { return e.message; } };

/** draft: the form's fields, with results as rows. Nothing is changed unless everything is valid. */
export function saveEntry(r, draft, seen = {}, { now = new Date() } = {}) {
  if (!KINDS[draft.kind]) throw new Error("Choose what kind of record this is.");
  const was = r.items[draft.id], undated = !tidy(draft.date), date = undated ? localDay(was && !was.deleted ? was.created : now) : readDate(draft.date, now), extra = extras(r), rows = ("results" in draft ? draft.results : []).filter((x) => !blank(x)).map((x) => readRow(x, extra));
  if (new Set(rows.map((x) => x.id)).size < rows.length) throw new Error("The app took two results for the same row. Remove the last one you added and type it again.");
  const entry = { type: "entry", id: draft.id, ...sortKinds([draft.kind, ...(draft.also || [])]), date, dateIs: undated ? "added" : draft.dateIs === "added" ? "" : draft.dateIs || "", labels: cleanLabels(draft.labels || [], labels(r).map((l) => l.label)), place: tidy(draft.place), person: tidy(draft.person), text: String(draft.text ?? "").trim(), files: draft.files || [] };
  const folder = cleanFolder(draft.folder); if (folder) entry.folder = folder;
  entry.title = tidy(draft.title).replace(/\n/g, " ") || titleOf(entry);
  const kept = new Set(rows.map((x) => x.id)), gone = resultsOf(r, draft.id).filter((x) => x.id in seen && !kept.has(x.id) && x.changed === seen[x.id]);
  put(r, entry, FIELDS, seen); dropTexts(r, was?.files);
  for (const x of gone) deleteItem(r, x.id);
  rows.forEach((x, order) => {
    if (x.own) { x.test = `test:${plainName(x.name)}`; if (!testById(x.test, extras(r))) putItem(r, { type: "test", id: x.test, name: x.name, group: "Other" }); }
    if (x.learn) remember(r, x.name, x.test);
    put(r, { ...x, type: "result", entry: draft.id, order }, RESULT, seen);
  });
}

/** Large scans can stay where they are, in a folder on the Mac. The record keeps only the path, and this tag. */
export const FOLDER_TAG = "Folder on Mac";
export const isPath = (s) => /^(\/|~\/)/.test(s ?? "");
/** A path as it is copied from Finder, the Terminal or a link. Anything else stays as typed. */
export function cleanFolder(s) {
  let t = String(s ?? "").trim().replace(/\s*\n\s*/g, " ").replace(/^(["'])(.*)\1$/, "$2").trim();
  if (/^file:\/\//i.test(t)) { t = t.replace(/^file:\/\/[^/]*/i, ""); try { t = decodeURIComponent(t); } catch { /* as it is */ } }
  else if (isPath(t)) t = t.replace(/\\(.)/g, "$1");
  return isPath(t) && t.length > 1 ? t.replace(/(.)\/+$/, "$1") : t;
}

/** An entry as the form needs it, with what it was based on. */
export function editable(r, id) {
  const e = entryById(r, id), results = resultsOf(r, id);
  return { id, ...structuredClone(pick(e, FIELDS)), title: e.title === titleOf({ ...e, title: "" }) ? "" : e.title, date: e.dateIs === "added" ? "" : showDate(e.date), dateIs: e.dateIs === "added" ? "" : e.dateIs, results: results.map((x) => pick(x, ["id", ...RESULT])), seen: Object.fromEntries([e, ...results].map((i) => [i.id, i.changed])) };
}
export function deleteEntry(r, id, seen) { const files = r.items[id]?.files; removeAll(r, [r.items[id], ...resultsOf(r, id)].filter((i) => i && !i.deleted), seen); dropTexts(r, files); }

export function saveHealth(r, draft, seen = {}, { now = new Date() } = {}) {
  const fields = HEALTH_FIELDS[draft.type], item = { type: draft.type, id: draft.id };
  for (const f of fields) item[f] = f === "since" || f === "until" ? optionalDate(draft[f], now, f === "until") : f === "text" ? String(draft.text ?? "").trim() : tidy(draft[f]);
  if (!item.name) throw new Error(`Give the ${HEALTH[draft.type].toLowerCase()} a name.`);
  if (item.since && item.until) { const n = Math.min(item.since.length, item.until.length); if (item.until.slice(0, n) < item.since.slice(0, n)) throw new Error("The end date is before the start date."); }
  put(r, item, fields, seen);
}
export const editableHealth = (r, id) => { const i = r.items[id]; return { ...pick(i, ["id", "type", ...HEALTH_FIELDS[i.type]]), since: i.since ? showDate(i.since) : "", until: i.until ? showDate(i.until) : "", seen: { [id]: i.changed } }; };
export const deleteHealth = (r, id, seen) => removeAll(r, [r.items[id]].filter((i) => i && !i.deleted), seen);

// ------------------------------------------------------------------ worth a second look
/** result: a row with its date and entry. -> [{ code, text, info }]; info needs no confirming. */
export function checkResult(r, result) {
  const out = [], add = (code, text, info = false) => out.push({ code, text, info }), extra = extras(r), t = testById(result.test, extra), unit = readUnit(result.unit), value = readValue(result.raw, result), range = readRange(result.range, { decimal: result.decimal, sex: extra.sex });
  if (t?.units && unit && !(unit in t.units)) add("unit", `The app doesn't know “${tidy(result.unit)}” for ${t.name}. It will be kept, but shown apart from other units.`);
  if (t?.units && !unit && value.kind === "number" && !("" in t.units)) add("no-unit", "There's no unit, so this can't be compared with other results.");
  if (tidy(result.range) && !range && tidy(result.range).toLowerCase() !== tidy(result.raw).toLowerCase()) add("no-range", "The app can't read this range, so it won't flag the value itself.", true);
  if (items(r, "result").some((x) => x.entry === result.entry && x.test === result.test && x.id !== result.id && !x.conflictOf)) add("twice", "This test is in the report more than once. Check that each is the right test, for example blood or urine.");
  if (value.kind === "text" && (range || result.test === "urine-volume") && /\d/.test(result.raw)) add("text", "This can't be read as a number, so it won't be flagged or shown in the trend. Units go in their own box.");
  if (value.kind !== "number") return out;
  if (/^urine-(red|white)-cells$/.test(result.test) && unit === "/µL" && value.number >= 1e5) add("blood", "This many cells is usual in blood, not in urine. Check which test this is.");
  const eye = result.test === "eye-pd" ? { least: 35, most: 85 } : EYE_LINES.find((l) => result.test === `${l.id}-r` || result.test === `${l.id}-l`);
  if (eye) { if (value.number < eye.least || value.number > eye.most) add("eye", `${value.number} isn't possible here. Is a comma missing?`); return out; }
  if (range && ((range.high > 0 && value.number > FAR * range.high) || (range.low > 0 && value.number < range.low / FAR))) add("range", "This is very far from the lab's range. Check the decimal comma.");
  if (flagOf({ value, range }).disagrees) add("mark", "The lab's mark and its range don't agree. The mark will be shown.");
  const others = items(r, "result").filter((x) => x.test === result.test && x.entry !== result.entry && !x.conflictOf).map((x) => ({ date: entryById(r, x.entry)?.date || "", v: readValue(x.raw, x), unit: x.unit })).filter((x) => x.v.kind === "number");
  const near = others.map((x) => ({ ...x, n: convert(result.test, x.v.number, x.unit, unit) })).filter((x) => x.n !== null);
  if (near.some((x) => x.date === result.date && Math.abs(x.n - value.number) <= Math.abs(value.number) * 1e-6)) add("again", "The same value is already recorded for this date.");
  const last = near.filter((x) => x.date <= result.date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (last && last.n > 0 && value.number > 0 && Math.max(last.n / value.number, value.number / last.n) > FAR) add("last", `This is more than ${FAR} times different from the last one, on ${showDate(last.date)}.`);
  return out;
}

// ------------------------------------------------------------------ unfinished forms
/** Drafts from before there were forms were plain notes: { id, changed, text }. */
export const openDraft = (d) => (d.form ? d : { form: "entry", id: d.id, kind: "note", date: showDate(localDay(new Date())), title: "", labels: [], place: "", person: "", text: d.text, files: [], results: [], seen: d.changed ? { [d.id]: d.changed } : {} });
/** Did this draft reach the records after all, before the app closed? */
export function isSaved(r, d) {
  const copy = structuredClone(r);
  try { if (d.form === "health") saveHealth(copy, d, d.seen); else saveEntry(copy, d, d.seen); } catch { return false; }
  return !!copy.items[d.id] && same(copy.items, r.items);
}
/** For a draft that can't be opened because another one is: a note holding everything typed. */
export function draftAsNote(value) {
  const d = openDraft(value), rows = (d.results || []).filter((x) => !blank(x)).map((x) => [x.name, x.raw, x.unit, x.range && `(${x.range})`, x.note].filter(Boolean).join(" "));
  const lines = [d.name, d.dose, d.how, d.reaction, d.since, d.until, d.date, d.place, d.person, d.text, ...rows].filter(Boolean);
  return { type: "entry", kind: "note", date: localDay(new Date()), dateIs: "added", title: `Unfinished: ${d.title || HEALTH[d.type] || KINDS[d.kind] || KINDS.note}`, labels: d.labels || [], place: "", person: "", text: lines.join("\n"), files: d.files || [] };
}
