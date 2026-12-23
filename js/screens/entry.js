// One record: exactly what was typed, its results and its files.
import { el, p, action, flag, sure, say, onLeave, guard, count } from "../ui.js";
import { showDate } from "../values.js";
import { KINDS, textStates, needsScan, dateText, localDay, entryById, resultsOf, titleOf, extras, editable, deleteEntry, useVersion, dropVersion, versionsOf } from "../entries.js";
import { read, lostResults } from "../views.js";
import { testById } from "../catalogue.js";
import { view } from "../viewer.js";
import { app, records, visit, change, returnTo } from "./frame.js";
import { resultRow, openEntry, openTest } from "./rows.js";
import { editEntry } from "./edit.js";
import { mac } from "../mac.js";
import { showLabel } from "./timeline.js";
import { scanBox, isComputer } from "./texts.js";

export const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1)} MB`);

function filePage(f) {
  const draw = () => {
    const box = el("div", { class: "viewer" }, p("Opening…")), { turn } = guard;
    (async () => {
      let bytes;
      try { bytes = await app.keeper.openFile(f); if (turn !== guard.turn || !box.isConnected) return void bytes.fill(0); const v = await view(bytes, f, () => turn === guard.turn && box.isConnected); if (turn !== guard.turn || !box.isConnected) return void v.close(); box.replaceChildren(v.node); onLeave(v.close); }
      catch (e) { if (turn === guard.turn && box.isConnected) box.replaceChildren(el("p", { class: "error", role: "alert" }, e.message)); }
    })();
    return { title: f.name, body: box };
  };
  draw.still = true;   // an update from another device must not close it
  return draw;
}

/** On the Mac, documents open in Apple's viewer beside the record. */
async function openBeside(f) {
  const { turn } = guard;
  try { const bytes = await app.keeper.openFile(f); if (turn !== guard.turn) return void bytes.fill(0); await mac.showDocument(bytes, f); } catch (e) { if (turn === guard.turn) say(e.message); }
}
const openFile = (f) => (mac ? openBeside(f) : visit(filePage(f)));

/** A PDF with real text whose values aren't here yet, in a kind of record that may have values. */
const canFill = (r, e, states) => isComputer() && ["lab", "measure", "note"].includes(e.kind) && e.files.some((f) => f.kind === "pdf" && states.get(f.id) === "text" && !resultsOf(r, e.id).some((x) => x.at?.file === f.id));

export function entryPage(id) {
  const r = records(), e = entryById(r, id);
  if (!e) return { title: "This record is gone", body: p("It was deleted, perhaps on another device.") };
  const states = textStates(r), scans = (e.files || []).filter((f) => needsScan(f, states)), said = (f) => (needsScan(f, states) ? ". Needs scanning" : states.get(f.id) === "failed" ? ". It couldn't be read, so its words can't be searched" : ""), extra = extras(r), list = resultsOf(r, id).map(read), { seen } = editable(r, id), second = versionsOf(r, id), row = (label, v) => v && el("div", {}, el("dt", {}, label), el("dd", {}, v));
  const settle = (i) => el("div", { class: "pair" }, action("Use this version", () => change((x) => useVersion(x, i.id)), "second"), action("Delete this version", () => change((x) => dropVersion(x, i.id)), "second"));
  return { title: titleOf(e), body: [
    e.conflictOf && el("div", { class: "notice" }, p("Second version. This record was changed on two devices at once, and both were kept."), entryById(r, e.conflictOf) && el("button", { type: "button", class: "second", onclick: () => openEntry(e.conflictOf) }, "See the other version"),
      action("Use this version", async () => { const first = entryById(records(), e.conflictOf) ? e.conflictOf : e.id; await app.keeper.save((x) => useVersion(x, e.id)); return () => { returnTo({ drop: true }); openEntry(first); }; }, "second"), action("Delete this version", async () => { await app.keeper.save((x) => dropVersion(x, e.id)); return () => returnTo({ drop: true }); }, "second")),
    second.length > 0 && el("div", { class: "notice" }, p("There's a second version of this record, changed on another device."), second.map((s) => el("button", { type: "button", class: "second", onclick: () => openEntry(s.id) }, "Look at it"))),
    el("dl", { class: "facts" }, row("Date", `${dateText(e)}${e.kind === "lab" && e.dateIs === "report" ? " (date of the report)" : ""}`), e.dateIs !== "added" && row("Added", showDate(localDay(e.created))), row("Type", KINDS[e.kind] || KINDS.note), row(e.kind === "lab" ? "Lab" : "Place", e.place), row(e.kind === "vaccination" ? "Given by" : "Doctor", e.person),
      e.labels.length > 0 && row("Tags", el("span", { class: "tags" }, e.labels.map((l) => el("button", { type: "button", class: "tag", onclick: () => showLabel(l) }, l))))),
    e.text && el("p", { class: "text" }, e.text),
    list.length > 0 && [el("h2", {}, count(list.length, "result")), el("ul", { class: "rows results" }, list.map((x) => { const t = testById(x.test, extra), li = resultRow({ name: x.name, sub: [t && t.name.toLowerCase() !== x.name.toLowerCase() ? t.name : null, x.note].filter(Boolean).join(". "), x, go: () => openTest(x.test) }); if (x.conflictOf) li.prepend(flag("Second version")), li.append(settle(x)); return li; }))],
    e.files?.length > 0 && [el("h2", {}, count(e.files.length, "file")), el("ul", { class: "rows" }, e.files.map((f) => el("li", {}, el("button", { type: "button", onclick: () => openFile(f) }, el("span", { class: "title" }, f.name), el("span", { class: "hint" }, `${size(f.size)}${said(f)}`))))), scanBox(scans.map((file) => ({ file, entry: id }))),
      canFill(r, e, states) && el("button", { type: "button", class: "second", onclick: () => editEntry(editable(records(), id), null, { read: true }) }, "Fill in values from the PDF")],
    el("div", { class: "ends" }, el("button", { type: "button", class: "main", onclick: () => editEntry(editable(records(), id)) }, "Edit"),
      sure("Delete", `This deletes the record${list.length ? ` and its ${count(list.length, "result")}` : ""} on all your devices.`, async () => { await app.keeper.save((x) => { deleteEntry(x, id, seen); }); return () => returnTo({ drop: true }); }))] };
}

/** Results left over when their report was deleted on another device. */
export function lostPage() {
  const groups = new Map();
  for (const x of lostResults(records())) groups.set(x.entry, [...(groups.get(x.entry) || []), x]);
  return { title: "Results without a report", body: groups.size ? [p("Their report was deleted on one device while they were changed on another. They don't appear in any trend until they have a report again."), [...groups].map(([entry, list]) => { list.sort((a, b) => a.order - b.order); return [
    el("ul", { class: "rows results" }, list.map((x) => resultRow({ name: x.name, x: read(x), go: () => openTest(x.test) }))),
    el("button", { type: "button", class: "main", onclick: () => editEntry({ form: "entry", id: entry, kind: "lab", date: "", dateIs: "sample", title: "", labels: [], place: "", person: "", text: "", files: [], results: list.map((x) => ({ ...x, own: undefined })), seen: Object.fromEntries(list.map((x) => [x.id, x.changed])) }) }, "Make a report for them"),
    sure("Delete them", `This deletes ${count(list.length, "result")} on all your devices.`, () => change((r) => { for (const x of list) if (r.items[x.id]?.changed === x.changed) dropVersion(r, x.id); }))]; })] : p("There are none left.") };
}
