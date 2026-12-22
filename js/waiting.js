// Documents waiting to be checked. Until then they are in Review only: no record, no date, no results.
// { type: "waiting", id, files, state: "unread" | "read" | "failed", readings: [{ file, id, size }] }. Once checked, the same item becomes the record.
import { putItem, deleteItem, leftWaiting } from "./records.js";
import { items, saveEntry, setText } from "./entries.js";
import { showDate } from "./values.js";

export function addWaiting(r, files, { id, now = new Date() } = {}) { return putItem(r, { type: "waiting", ...(id && { id }), files, state: "unread", readings: [] }, now.toISOString()); }
export const waiting = (r) => items(r, "waiting").sort((a, b) => (a.created > b.created ? -1 : a.created < b.created ? 1 : a.id < b.id ? -1 : 1));
export const waitingById = (r, id) => { const w = r.items[id]; return w && !w.deleted && w.type === "waiting" ? w : null; };
export const dismiss = (r, id) => { if (waitingById(r, id)) deleteItem(r, id); };

export function setReading(r, id, readings, state) {
  const w = waitingById(r, id);
  if (w) putItem(r, { ...w, readings, state: state || (w.files.every((f) => readings.some((x) => x.file === f.id)) ? "read" : "unread") });
}
/** Photos of one report, in the order given. The first one stays. */
export function join(r, ids) {
  const all = ids.map((id) => waitingById(r, id)).filter(Boolean);
  if (all.length < 2) return;
  putItem(r, { ...all[0], files: all.flatMap((w) => w.files) });
  setReading(r, all[0].id, all.flatMap((w) => w.readings));
  for (const w of all.slice(1)) deleteItem(r, w.id);
}
/** Several readings as one, each page knowing its file. */
export const combine = (list) => ({ v: 1, reader: list.find((x) => !x.reading.sure)?.reading.reader || "pdf", sure: list.every((x) => x.reading.sure), pages: list.flatMap(({ file, reading }) => reading.pages.map((p, i) => ({ ...p, file, page: i + 1 }))) });

/** What the form starts from. Rows get the same IDs on every device, so approving twice doesn't add them twice. */
export function startDraft(r, id, s, reading) {
  const w = waitingById(r, id), place = (at) => { const p = reading.pages[at.page - 1]; return { ...at, file: p.file || w.files[0]?.id, page: p.page || at.page }; };
  return { form: "entry", from: "waiting", id, kind: s.kind, date: s.date ? showDate(s.date) : "", dateIs: s.dateIs, title: s.title, labels: [], place: s.place, person: "", text: "", files: w.files, had: w.files.map((f) => f.id), seen: { [id]: w.changed },
    results: s.rows.map((x, n) => ({ id: `${id}-r${n}`, name: x.name, raw: x.raw, unit: x.unit, range: x.range, note: "", origin: reading.reader, at: place(x.at), ...(x.test && { test: x.test }) })) };
}
/** The waiting item becomes the record. texts: file ID -> what was read in it, for searching. */
export function settle(r, draft, { text = "", texts = text && draft.files.length ? { [draft.files[0].id]: text } : {} } = {}) {
  const w = waitingById(r, draft.id), more = w && leftWaiting(w, new Set([...(draft.had || []), ...draft.files.map((f) => f.id)]));   // pages joined to it since: not checked yet
  saveEntry(r, draft, draft.seen);
  if (more && !r.items[more.id]) putItem(r, more);
  if (r.items[draft.id]?.type === "entry") for (const f of draft.files) if (f.id in texts) setText(r, f.id, draft.id, texts[f.id]);
}
