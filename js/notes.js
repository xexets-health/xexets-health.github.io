// Plain notes. Plan 3 replaces these with proper record types.
import { putItem, deleteItem } from "./records.js";

export const listNotes = (r) => Object.values(r.items).filter((i) => !i.deleted && i.type === "note").sort((a, b) => (a.changed < b.changed ? 1 : -1));

/** note.changed is when the note was last changed as far as the editor knows. If it has changed since, keep both. */
export function saveNote(r, { id, changed, text }) {
  const now = id && r.items[id];
  if (now && !now.deleted && now.text === text) return now;   // saved already
  if (now && !now.deleted && now.changed !== changed) return putItem(r, { type: "note", text, conflictOf: id });
  return putItem(r, { ...(now && !now.deleted ? now : { type: "note", id }), text });
}
export function deleteNote(r, { id, changed }) {
  if (r.items[id] && r.items[id].changed !== changed) throw new Error("This note was changed on another device. Look at it again before deleting it.");
  deleteItem(r, id);
}

const plain = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
export const sameGroup = (typed, group) => plain(typed) === plain(group);
