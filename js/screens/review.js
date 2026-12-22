// Documents waiting to be checked: adding them, reading them on this device, and starting the check.
import { el, p, action, sure, guard, count, say } from "../ui.js";
import { showDate } from "../values.js";
import { plainName } from "../catalogue.js";
import { extras, editable, entryById, resultsOf, localDay, setText } from "../entries.js";
import { addWaiting, waiting, waitingById, dismiss, join, setReading, combine, startDraft } from "../waiting.js";
import { readFile, StopError } from "../reading.js";
import { suggest } from "../suggest.js";
import { app, sections, records, visit, goTo, refresh, returnTo } from "./frame.js";
import { editEntry, unused } from "./edit.js";
import { newId } from "./draft.js";

const sending = new Set(); let joining = null, problems = [], missed = [];   // missed: the IDs files would have had
const nameOf = (w) => (w.files.length > 1 ? `${w.files[0].name} and ${w.files.length - 1} more` : w.files[0]?.name || "Document");
const STATES = { unread: "Not read yet", read: "Read, not checked", failed: "Couldn't be read" };
const redraw = () => { if (app.keeper.unlocked) refresh({ force: true }); };

// ------------------------------------------------------------------ adding
async function addFiles(files) {
  if (!app.keeper.unlocked) { missed.push(...files.map(() => newId())); return; }
  const { turn } = guard, jobs = files.map((f) => ({ id: newId(), name: f.name, file: f, done: 0 })), added = [];
  problems = []; for (const j of jobs) sending.add(j);
  goTo("review"); const { shown } = guard;
  for (const j of jobs) {
    try {
      let last = 0;
      const f = await app.keeper.attach({ name: j.name, bytes: new Uint8Array(await j.file.arrayBuffer()) }, (x) => { j.done = x; app.keeper.session.activity(); if (Date.now() - last > 500) { last = Date.now(); redraw(); } });
      if (turn !== guard.turn) return;
      await app.keeper.save((r) => { addWaiting(r, [f], { id: j.id }); });
      if (turn !== guard.turn) return;
      added.push(j.id);
    } catch (e) { if (turn !== guard.turn) return; problems.push(`${e.message}${/^“/.test(e.message) ? "" : ` “${j.name}” wasn't added.`}`); }
    sending.delete(j); redraw();
  }
  if (added.length === 1 && jobs.length === 1 && shown === guard.shown) openDoc(added[0]);
}
export function addButton() {
  const apple = app.device === "iPhone" || app.device === "iPad";
  const input = el("input", { type: "file", multiple: true, hidden: true, accept: `application/pdf,.pdf,image/jpeg,image/png${apple ? "" : ",image/heic,.heic"}`, onchange: () => { const all = [...input.files]; input.value = ""; if (all.length) addFiles(all); } });
  return [input, el("button", { type: "button", class: "main", onclick: () => input.click() }, "PDF or photo"), el("p", { class: "hint" }, "The app reads it on this device and suggests what to save. You check it first.")];
}
/** Said after unlocking, when locking cut something off. A file that got through after all isn't mentioned. */
export function missedText() {
  missed = missed.filter((id) => !records().items[id]); const n = missed.length;
  return n ? `${count(n, "document")} ${n === 1 ? "wasn't" : "weren't"} added, because the app locked first. Add ${n === 1 ? "it" : "them"} again.` : null;
}
export const missedSeen = () => { missed = []; redraw(); };

// ------------------------------------------------------------------ reading
/** Reads one attachment. -> Reading; the app stays open meanwhile. */
async function readOne(f, onProgress, alive) {
  const bytes = await app.keeper.openFile(f);
  if (!alive()) { bytes.fill(0); throw new StopError(); }
  return readFile(bytes, { kind: f.kind, alive, onProgress: (x) => { app.keeper.session.activity(); onProgress(x); } });
}
const turnsOf = (reading) => Object.fromEntries(reading.pages.filter((q) => q.turn).map((q) => [`${q.file}:${q.page}`, q.turn]));
/** Adds what the check needs. made: the form's rows for s.rows, in the same order. */
function reviewOf(d, s, reading, made) {
  const place = (at) => { const q = reading.pages[at.page - 1]; return { ...at, file: q.file, page: q.page }; }, texts = {};
  s.rows.forEach((x, n) => Object.assign(made[n], { why: x.why, clear: x.clear }));
  reading.pages.forEach((q, i) => { texts[q.file] = `${texts[q.file] ? `${texts[q.file]}\n\n` : ""}${s.texts[i]}`.slice(0, 20000); });
  d.review = { sure: reading.sure, picture: reading.pages.some((q) => q.picture), patient: s.patient, dated: !!s.date, texts, files: [...new Set(reading.pages.map((q) => q.file))], pages: reading.pages.map((q) => `${q.file}:${q.page}`), turns: turnsOf(reading), left: s.left.map((x, n) => { const at = place(x.at); return { id: `left-${at.file.slice(0, 8)}-${n}`, text: x.text, at }; }) };
  return d;
}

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
        const reading = combine(list), s = suggest(reading, extras(records()));
        return () => { const d = startDraft(records(), id, s, reading); editEntry(reviewOf(d, s, reading, [...d.results])); };
      } catch (e) {
        if (e instanceof StopError || !alive()) return;
        bar.hidden = true; status.textContent = e.message; status.className = "error";
        if (e.name === "ReadError" && !e.passing) await app.keeper.save((r) => setReading(r, id, readings, "failed")).catch(() => {});
      }
    };
    const go = action(w.state === "read" ? "Check it" : "Read it", check, "main"), byHand = () => { const reading = combine([]); editEntry({ ...startDraft(records(), id, { kind: "lab", date: "", dateIs: "sample", title: "", place: "", rows: [] }, reading), byHand: true }); };
    if (auto) { auto = false; if (w.state !== "failed") queueMicrotask(() => { if (status.isConnected) go.querySelector("button").click(); }); }
    return { title: nameOf(w), body: [p(`Added ${showDate(localDay(w.created))}. It isn't part of your records until you have checked it.`), status, bar, go, el("button", { type: "button", class: "second", onclick: byHand }, "Fill it in yourself"),
      sure("Delete", "This deletes the document on all your devices.", async () => { await app.keeper.save((r) => { dismiss(r, id); }); return () => returnTo({ drop: true }); })] };
  };
  draw.still = true;
  return draw;
};
export function openDoc(id) { visit(docPage(id, true)); }

/** For a record that already has the file: adds only what is missing. */
export function readAttached(id, f) {
  const status = el("span", { role: "status", class: "hint" }), { turn } = guard;
  return el("div", {}, action("Read the text", async () => {
    const reading = combine([{ file: f.id, reading: await readOne(f, (x) => { status.textContent = `Reading, ${Math.round(x * 100)}%`; }, () => turn === guard.turn && status.isConnected) }]);
    if (!entryById(records(), id)) return;
    const s = suggest(reading, extras(records())), have = resultsOf(records(), id), key = (x) => `${x.test || plainName(x.name)}|${x.raw.replace(/[\s*]/g, "")}`, known = new Set(have.map(key)), fresh = s.rows.filter((x) => !known.has(key(x))), there = s.rows.length - fresh.length;
    if (!fresh.length && !s.left.length) { await app.keeper.save((r) => { setText(r, f.id, id, s.text); }); return () => { returnTo(); say(there ? "Every result in it is already recorded. Its text can now be searched." : "Its text can now be searched."); }; }
    const d = editable(records(), id), place = (at) => ({ ...at, file: f.id });
    const made = fresh.map((x, n) => ({ id: unused(`${id}-${f.id.slice(0, 8)}-r${n}`, d), name: x.name, raw: x.raw, unit: x.unit, range: x.range, note: "", origin: reading.reader, at: place(x.at), ...(x.test && { test: x.test }) }));
    d.results.push(...made); reviewOf(d, { ...s, rows: fresh }, reading, made); d.review.there = there; d.review.dated = true;
    return () => editEntry(d);
  }, "second"), status);
}

function pane() {
  const list = waiting(records()), many = list.length > 1;
  if (joining) joining = joining.filter((id) => list.some((w) => w.id === id));
  const tap = (w) => { if (!joining) return openDoc(w.id); joining = joining.includes(w.id) ? joining.filter((x) => x !== w.id) : [...joining, w.id]; redraw(); };
  return { title: "Review", body: [
    problems.map((t) => el("p", { class: "error" }, t)),
    !list.length && !sending.size && p("Nothing is waiting. Add a PDF or a photo of a report, and check it here before it becomes a record."),
    joining && p("Tap the photos of one report in the order of its pages."),
    el("ul", { class: "rows" }, [...sending].map((j) => el("li", { class: "file" }, el("span", {}, el("span", { class: "title" }, j.name), el("span", { class: "hint" }, j.done ? `Sending, ${Math.floor(j.done * 100)}%` : "Waiting to send")))),
      list.map((w) => el("li", {}, el("button", { type: "button", "aria-pressed": joining ? String(joining.includes(w.id)) : null, onclick: () => tap(w) }, el("span", { class: "title" }, joining?.includes(w.id) ? `${joining.indexOf(w.id) + 1}. ` : "", nameOf(w)), el("span", { class: "hint" }, `${STATES[w.state]}. Added ${showDate(localDay(w.created))}`))))),
    joining ? el("div", { class: "pair" }, joining.length > 1 ? action(`Join ${joining.length} as one document`, async () => { const ids = joining; await app.keeper.save((r) => { join(r, ids); }); joining = null; return () => redraw(); }, "main") : el("span"), el("button", { type: "button", class: "second", onclick: () => { joining = null; redraw(); } }, "Cancel"))
      : [addButton(), many && el("button", { type: "button", class: "plain", onclick: () => { joining = []; redraw(); } }, "Join photos of one report")]] };
}
sections.review = { get label() { const n = app.keeper?.unlocked ? waiting(records()).length : 0; return n ? `Review (${n})` : "Review"; }, pane, reset: () => { missed.push(...[...sending].map((j) => j.id)); sending.clear(); joining = null; problems = []; } };
