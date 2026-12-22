// The form being filled in. Kept encrypted on this device until it is saved or discarded.
import { randomBytes } from "../crypto.js";
import { app } from "./frame.js";

let current = null, dirty = false, soon = null, onTouch = null;
export const newId = () => [...randomBytes(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const isOpen = (d) => (d ? current === d : !!current);
/** What the keeper saves when the app locks, or null. */
export const unfinished = () => (current && dirty ? structuredClone(current) : null);
export const isDirty = () => dirty;
export function begin(draft, { changed = false, touched = null } = {}) { clearTimeout(soon); current = draft; dirty = changed; onTouch = touched; return draft; }
export function touch() { dirty = true; onTouch?.(); clearTimeout(soon); soon = setTimeout(() => app.keeper.saveDraft().catch(() => {}), 1000); }
export function forget() { clearTimeout(soon); current = null; dirty = false; onTouch = null; }
export async function finish() { forget(); await app.keeper.dropDraft(); }
