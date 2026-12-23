// Documents added on their own, before files were attached to records. Each can still become one.
import { el, p, action, sure } from "../ui.js";
import { showDate } from "../values.js";
import { localDay } from "../entries.js";
import { waiting, waitingById, dismiss, join, combine, startDraft } from "../waiting.js";
import { app, sections, records, visit, refresh, returnTo } from "./frame.js";
import { editEntry } from "./edit.js";

let joining = null;
const nameOf = (w) => (w.files.length > 1 ? `${w.files[0].name} and ${w.files.length - 1} more` : w.files[0]?.name || "Document");
const redraw = () => { if (app.keeper.unlocked) refresh({ force: true }); };
const blank = (id) => startDraft(records(), id, { kind: "note", date: "", dateIs: "", title: "", place: "", rows: [] }, combine([]));

const docPage = (id) => () => {
  const w = waitingById(records(), id);
  if (!w) return { title: "This document is no longer waiting", body: p("It became a record or was deleted, perhaps on another device.") };
  return { title: nameOf(w), body: [p(`Added ${showDate(localDay(w.created))}. It isn't part of your records yet.`), el("button", { type: "button", class: "main", onclick: () => editEntry(blank(id)) }, "Make it a record"),
    sure("Delete", "This deletes the document on all your devices.", async () => { await app.keeper.save((r) => { dismiss(r, id); }); return () => returnTo({ drop: true }); })] };
};
function openDoc(id) { visit(docPage(id)); }

export function waitingPage() {
  const list = waiting(records()), many = list.length > 1;
  if (joining) joining = joining.filter((id) => list.some((w) => w.id === id));
  const tap = (w) => { if (!joining) return openDoc(w.id); joining = joining.includes(w.id) ? joining.filter((x) => x !== w.id) : [...joining, w.id]; redraw(); };
  return { title: "Waiting documents", body: [
    !list.length && p("Nothing is waiting."),
    joining && p("Tap the photos of one report in the order of its pages."),
    el("ul", { class: "rows" }, 
      list.map((w) => el("li", {}, el("button", { type: "button", "aria-pressed": joining ? String(joining.includes(w.id)) : null, onclick: () => tap(w) }, el("span", { class: "title" }, joining?.includes(w.id) ? `${joining.indexOf(w.id) + 1}. ` : "", nameOf(w)), el("span", { class: "hint" }, `Added ${showDate(localDay(w.created))}`))))),
    joining ? el("div", { class: "pair" }, joining.length > 1 ? action(`Join ${joining.length} as one document`, async () => { const ids = joining; await app.keeper.save((r) => { join(r, ids); }); joining = null; return () => redraw(); }, "main") : el("span"), el("button", { type: "button", class: "second", onclick: () => { joining = null; redraw(); } }, "Cancel"))
      : many && el("button", { type: "button", class: "plain", onclick: () => { joining = []; redraw(); } }, "Join photos of one report")] };
}
/** After locking, nothing may stay here. */
sections.review = { label: "", pane: waitingPage, reset: () => { joining = null; } };
