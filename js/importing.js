// Notes from elsewhere as records. Each leaves a mark, so it isn't imported twice and a whole batch can be taken back.
import { deleteItem } from "./records.js";
import { items, entryById, resultsOf, saveEntry, deleteEntry, setSetting, localDay } from "./entries.js";
import { readDate, showDate } from "./values.js";
import { kindOfText } from "./suggest.js";

const MARK = "import:", TAG = 40, LAB = /\besam[ei]\b|\banalisi\b|emocromo|\bprelievo\b|blood (test|work|count)|lab(oratory)? (test|result)s?|urine test/i;
/** The same note always gets the same key. Its ID in the other app isn't kept. */
export async function keyOf(id) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)))].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join(""); }

// From the most to the least exact. Two different dates of one sort don't say which is meant.
const DATES = [/(?<![\d/.-])(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2}))(?![\d/-]|\.\d)|(?<!\d)\d{1,2}\s+[a-zà-ù]+\.?\s+\d{4}\b/gi, /(?<![\d/.-])\d{1,2}[/.-]\d{4}\b|(?<![a-zà-ù])[a-z]{3,}\.?\s+\d{4}\b/gi, /(?<![\d])(?:19|20)\d{2}(?!\d)/g];
/** The day a note belongs to: the date in its title, else the day it was written. */
export function dayOf(title, created, now = new Date()) {
  const written = created && !Number.isNaN(Date.parse(created)) && new Date(created) <= now ? localDay(created) : "";
  for (const re of DATES) {
    const found = new Set();
    for (const [t] of String(title).matchAll(re)) try { found.add(readDate(t, now)); } catch { /* only looks like one */ }
    if (found.size > 1) return written;
    const [d] = found;
    if (d) return written.startsWith(d) ? written : d;
  }
  return written;
}
/** What the title says it is. The text isn't asked: a word in passing would mislead. */
export const kindOfTitle = (title) => (kindOfText(title) !== "eye" && LAB.test(title) ? "lab" : kindOfText(title));

export const imported = (r, key) => { const m = r.items[MARK + key]; return !!(m && !m.deleted && entryById(r, m.value.entry)); };

/** note: { key, batch, source, title, created, text, files, labels }. Does nothing when it is already here. */
export function addNote(r, { key, batch, source, title, created, text, files, labels }, now = new Date()) {
  if (imported(r, key)) return;
  const id = `import-${key}`, day = dayOf(title, created, now);
  saveEntry(r, { id, kind: kindOfTitle(title), date: day && showDate(day), dateIs: "", title, labels: labels.map((l) => l.trim().slice(0, TAG)), place: "", person: "", text, files, results: [] }, {}, { now });
  setSetting(r, MARK + key, { batch, source, entry: id, made: r.items[id].changed, at: now.toISOString() });
}

const marks = (r) => items(r, "setting").filter((s) => s.id.startsWith(MARK));
/** What can be taken back, newest first: [{ id, source, at, entries }]. */
export function batches(r) {
  const all = new Map();
  for (const { value: m } of marks(r)) if (m.batch && entryById(r, m.entry)) { const b = all.get(m.batch) || { id: m.batch, source: m.source, at: m.at, entries: [] }; b.entries.push(m.entry); if (m.at < b.at) b.at = m.at; all.set(m.batch, b); }
  return [...all.values()].sort((a, b) => (a.at < b.at ? 1 : -1));
}
/** Removes the records of a batch, except those with something of the user's in them since. */
export function undoImport(r, batch) {
  let removed = 0, kept = 0;
  for (const s of marks(r).filter((x) => x.value.batch === batch)) {
    const { entry, made } = s.value, e = entryById(r, entry);
    if (e && (e.changed !== made || resultsOf(r, entry).length)) { kept++; setSetting(r, s.id, { ...s.value, batch: "" }); continue; }
    if (e) { deleteEntry(r, entry, { [entry]: e.changed }); removed++; }
    deleteItem(r, s.id);
  }
  return { removed, kept };
}
