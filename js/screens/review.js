// Documents added on their own, before reading moved into the records. Each can still be checked and becomes a record then.
import { el, p, action, sure, guard } from "../ui.js";
import { showDate } from "../values.js";
import { localDay } from "../entries.js";
import { waiting, waitingById, dismiss, join, setReading, combine, startDraft } from "../waiting.js";
import { StopError } from "../reading.js";
import { app, sections, records, visit, refresh, returnTo } from "./frame.js";
import { editEntry } from "./edit.js";
import { readOne, applyReading } from "./read.js";

let joining = null;
const nameOf = (w) => (w.files.length > 1 ? `${w.files[0].name} and ${w.files.length - 1} more` : w.files[0]?.name || "Document");
const STATES = { unread: "Not read yet", read: "Read, not checked", failed: "Couldn't be read" };
const redraw = () => { if (app.keeper.unlocked) refresh({ force: true }); };
const blank = (id) => startDraft(records(), id, { kind: "lab", date: "", dateIs: "sample", title: "", place: "", rows: [] }, combine([]));

const docPage = (id, auto) => {
  const draw = () => {
    const w = waitingById(records(), id);
    if (!w) return { title: "This document is no longer waiting", body: p("It was checked or deleted, perhaps on another device.") };
    const status = el("p", { role: "status" }, w.state === "failed" ? "This document couldn't be read. You can still fill it in yourself." : STATES[w.state]), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": "Reading" }), { turn } = guard;
    const alive = () => turn === guard.turn && status.isConnected;
    const check = async () => {
      const now = waitingById(records(), id), list = []; let readings = now.readings.filter((x) => now.files.some((f) => f.id === x.file)), added = 0;
      try {
        for (const [i, f] of now.files.entries()) {
          const have = readings.find((x) => x.file === f.id);
          if (have) { try { list.push({ file: f.id, reading: await app.keeper.openReading(have) }); continue; } catch { readings = readings.filter((x) => x !== have); } }   // read it again
          bar.hidden = false; status.textContent = `Reading ${now.files.length > 1 ? `page ${i + 1} of ${now.files.length}` : "the document"} on this device…`;
          const reading = await readOne(f, (x) => { bar.value = (i + x) / now.files.length; }, alive);
          list.push({ file: f.id, reading }); readings.push({ file: f.id, ...await app.keeper.saveReading(reading) }); added++;
        }
        if (!alive()) return;
        if (added || readings.length !== now.readings.length || now.state !== "read") await app.keeper.save((r) => setReading(r, id, readings));
        if (!alive()) return;
        const reading = combine(list);
        return () => { const d = blank(id); d.kind = applyReading(d, reading).kind; editEntry(d); };
      } catch (e) {
        if (e instanceof StopError || !alive()) return;
        bar.hidden = true; status.textContent = e.message; status.className = "error";
        if (e.name === "ReadError" && !e.passing) await app.keeper.save((r) => setReading(r, id, readings, "failed")).catch(() => {});
      }
    };
    const go = action(w.state === "read" ? "Check it" : "Read it", check, "main"), byHand = () => editEntry(blank(id));
    if (auto) { auto = false; if (w.state !== "failed") queueMicrotask(() => { if (status.isConnected) go.querySelector("button").click(); }); }
    return { title: nameOf(w), body: [p(`Added ${showDate(localDay(w.created))}. It isn't part of your records until you have checked it.`), status, bar, go, el("button", { type: "button", class: "second", onclick: byHand }, "Fill it in yourself"),
      sure("Delete", "This deletes the document on all your devices.", async () => { await app.keeper.save((r) => { dismiss(r, id); }); return () => returnTo({ drop: true }); })] };
  };
  draw.still = true;
  return draw;
};
function openDoc(id) { visit(docPage(id, true)); }

export function waitingPage() {
  const list = waiting(records()), many = list.length > 1;
  if (joining) joining = joining.filter((id) => list.some((w) => w.id === id));
  const tap = (w) => { if (!joining) return openDoc(w.id); joining = joining.includes(w.id) ? joining.filter((x) => x !== w.id) : [...joining, w.id]; redraw(); };
  return { title: "Waiting to be checked", body: [
    !list.length && p("Nothing is waiting."),
    joining && p("Tap the photos of one report in the order of its pages."),
    el("ul", { class: "rows" }, 
      list.map((w) => el("li", {}, el("button", { type: "button", "aria-pressed": joining ? String(joining.includes(w.id)) : null, onclick: () => tap(w) }, el("span", { class: "title" }, joining?.includes(w.id) ? `${joining.indexOf(w.id) + 1}. ` : "", nameOf(w)), el("span", { class: "hint" }, `${STATES[w.state]}. Added ${showDate(localDay(w.created))}`))))),
    joining ? el("div", { class: "pair" }, joining.length > 1 ? action(`Join ${joining.length} as one document`, async () => { const ids = joining; await app.keeper.save((r) => { join(r, ids); }); joining = null; return () => redraw(); }, "main") : el("span"), el("button", { type: "button", class: "second", onclick: () => { joining = null; redraw(); } }, "Cancel"))
      : many && el("button", { type: "button", class: "plain", onclick: () => { joining = []; redraw(); } }, "Join photos of one report")] };
}
/** After locking, nothing may stay here. */
sections.review = { label: "", pane: waitingPage, reset: () => { joining = null; } };
