// One record: exactly what was typed, its results and its files.
import { el, p, action, flag, sure, say, whileShown, guard, count } from "../ui.js";
import { showDate } from "../values.js";
import { KINDS, textStates, needsScan, dateText, localDay, entryById, resultsOf, titleOf, extras, editable, deleteEntry, useVersion, dropVersion, versionsOf } from "../entries.js";
import { read, lostResults } from "../views.js";
import { testById } from "../catalogue.js";
import { view, NEAR } from "../viewer.js";
import { app, records, change, returnTo } from "./frame.js";
import { resultRow, openEntry, openTest } from "./rows.js";
import { editEntry } from "./edit.js";
import { eyesTable, fitsEyes } from "./eyes.js";
import { mac } from "../mac.js";
import { showLabel } from "./timeline.js";
import { scanBox, isComputer, scansItself } from "./texts.js";
import { tidyOne } from "./tidy.js";
import { readFiles } from "../tidy.js";

export const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1)} MB`);

/** On the Mac, a click opens the document in Quick Look. */
export async function quickLook(f) {
  const { turn } = guard;
  try { const bytes = await app.keeper.openFile(f); if (turn !== guard.turn) return void bytes.fill(0); await mac.showDocument(bytes, f); } catch (e) { if (turn === guard.turn) say(e.message); }
}
/** file id -> its box, while it is on the page: an update from another device must not start it again. */
const open = new Map();
/** The document itself. It is fetched once it is nearly in view. */
function inline(f) {
  if (open.has(f.id)) return open.get(f.id);
  const { turn } = guard, box = el("div", { class: "viewer soon" }, p("Opening…")); let v = null, gone = false;
  const alive = () => !gone && turn === guard.turn;
  const back = () => { if (alive()) load(); };   // the connection is back after a failure
  async function load() {
    removeEventListener("online", back);
    box.classList.add("soon"); box.replaceChildren(p("Opening…"));
    try {
      const bytes = await app.keeper.openFile(f); if (!alive()) return void bytes.fill(0);
      const x = await view(bytes, f, alive); if (!alive()) return void x.close();
      v = x; if (mac) { x.node.classList.add("opens"); x.node.title = "Open in Quick Look"; x.node.addEventListener("click", () => quickLook(f)); }
      box.replaceChildren(x.node);
    } catch (e) { if (alive()) { addEventListener("online", back); box.replaceChildren(el("p", { class: "error", role: "alert" }, e.message), el("button", { type: "button", class: "second", onclick: load }, "Try again")); } }
    finally { box.classList.remove("soon"); }
  }
  const watch = new IntersectionObserver((seen) => { if (seen.some((x) => x.isIntersecting)) { watch.disconnect(); load(); } }, NEAR);
  watch.observe(box); open.set(f.id, box);
  whileShown(box, () => { gone = true; removeEventListener("online", back); watch.disconnect(); open.delete(f.id); v?.close(); });
  return box;
}

/** A PDF with real text whose values aren't here yet, in a kind of record that may have values. */
const canFill = (r, e, states) => isComputer() && ["lab", "measure", "note"].includes(e.kind) && e.files.some((f) => f.kind === "pdf" && states.get(f.id) === "text" && !resultsOf(r, e.id).some((x) => x.at?.file === f.id));

export function entryPage(id) {
  const r = records(), e = entryById(r, id);
  if (!e) return { title: "This record is gone", body: p("It was deleted, perhaps on another device.") };
  const states = textStates(r), scans = (e.files || []).filter((f) => needsScan(f, states)), said = (f) => (needsScan(f, states) ? ". Needs scanning" : states.get(f.id) === "failed" ? ". It couldn't be read, so its words can't be searched" : ""), extra = extras(r), list = resultsOf(r, id).map((x) => read(x, extra)), { seen } = editable(r, id), second = versionsOf(r, id), row = (label, v) => v && el("div", {}, el("dt", {}, label), el("dd", {}, v));
  const settle = (i) => el("div", { class: "pair" }, action("Use this version", () => change((x) => useVersion(x, i.id)), "second"), action("Delete this version", () => change((x) => dropVersion(x, i.id)), "second"));
  return { title: titleOf(e), of: e.id, body: [
    e.conflictOf && el("div", { class: "notice" }, p("Second version. This record was changed on two devices at once, and both were kept."), entryById(r, e.conflictOf) && el("button", { type: "button", class: "second", onclick: () => openEntry(e.conflictOf) }, "See the other version"),
      action("Use this version", async () => { const first = entryById(records(), e.conflictOf) ? e.conflictOf : e.id; await app.keeper.save((x) => useVersion(x, e.id)); return () => { returnTo({ drop: true }); openEntry(first); }; }, "second"), action("Delete this version", async () => { await app.keeper.save((x) => dropVersion(x, e.id)); return () => returnTo({ drop: true }); }, "second")),
    second.length > 0 && el("div", { class: "notice" }, p("There's a second version of this record, changed on another device."), second.map((s) => el("button", { type: "button", class: "second", onclick: () => openEntry(s.id) }, "Look at it"))),
    el("dl", { class: "facts" }, row("Date", `${dateText(e)}${e.kind === "lab" && e.dateIs === "report" ? " (date of the report)" : ""}`), e.dateIs !== "added" && row("Added", showDate(localDay(e.created))), row("Type", KINDS[e.kind] || KINDS.note), row(e.kind === "lab" ? "Lab" : "Place", e.place), row(e.kind === "vaccination" ? "Given by" : "Doctor", e.person),
      e.labels.length > 0 && row("Tags", el("span", { class: "tags" }, e.labels.map((l) => el("button", { type: "button", class: "tag", onclick: () => showLabel(l) }, l))))),
    e.text && el("p", { class: "text" }, e.text),
    list.length > 0 && [el("h2", {}, count(list.length, "result")), e.kind === "eye" && fitsEyes(list) ? eyesTable(list) : el("ul", { class: "rows results" }, list.map((x) => { const t = testById(x.test, extra), li = resultRow({ name: x.name, sub: [t && t.name.toLowerCase() !== x.name.toLowerCase() ? t.name : null, x.note].filter(Boolean).join(". "), x, go: () => openTest(x.test) }); if (x.conflictOf) li.prepend(flag("Second version")), li.append(settle(x)); return li; }))],
    el("div", { class: "ends pair" }, el("button", { type: "button", class: "main", onclick: () => editEntry(editable(records(), id)) }, "Edit"),
      sure("Delete", `This deletes the record${list.length ? ` and its ${count(list.length, "result")}` : ""} on all your devices.`, async () => { await app.keeper.save((x) => { deleteEntry(x, id, seen); }); return () => returnTo({ drop: true }); })),
    e.files?.length > 0 && [scanBox(scans.map((file) => ({ file, entry: id }))),
      scansItself() ? readFiles(r, e).length > 0 && ["lab", "measure", "note"].includes(e.kind) && el("button", { type: "button", class: "second", onclick: () => tidyOne(id) }, list.length ? "Compare values with the document" : "Fill in values") : canFill(r, e, states) && el("button", { type: "button", class: "second", onclick: () => editEntry(editable(records(), id), null, { read: true }) }, "Fill in values from the PDF"),
      e.files.map((f) => el("section", { class: "doc" }, el("div", { class: "doc-name" }, el("div", {}, el("h2", {}, f.name), el("span", { class: "hint" }, `${size(f.size)}${said(f)}`)), mac && el("button", { type: "button", class: "plain", "aria-label": `Quick Look ${f.name}`, onclick: () => quickLook(f) }, "Quick Look")), inline(f)))]] };
}

/** Results left over when their report was deleted on another device. */
export function lostPage() {
  const groups = new Map();
  for (const x of lostResults(records())) groups.set(x.entry, [...(groups.get(x.entry) || []), x]);
  return { title: "Results without a report", body: groups.size ? [p("Their report was deleted on one device while they were changed on another. They don't appear in any trend until they have a report again."), [...groups].map(([entry, list]) => { list.sort((a, b) => a.order - b.order); return [
    el("ul", { class: "rows results" }, list.map((x) => resultRow({ name: x.name, x: read(x, extras(records())), go: () => openTest(x.test) }))),
    el("button", { type: "button", class: "main", onclick: () => editEntry({ form: "entry", id: entry, kind: "lab", date: "", dateIs: "sample", title: "", labels: [], place: "", person: "", text: "", files: [], results: list.map((x) => ({ ...x, own: undefined })), seen: Object.fromEntries(list.map((x) => [x.id, x.changed])) }) }, "Make a report for them"),
    sure("Delete them", `This deletes ${count(list.length, "result")} on all your devices.`, () => change((r) => { for (const x of list) if (r.items[x.id]?.changed === x.changed) dropVersion(r, x.id); }))]; })] : p("There are none left.") };
}
