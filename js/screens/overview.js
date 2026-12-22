// Where things stand now: health summary, latest blood test, what is flagged, what is pinned, and the rest.
import { el, p, when } from "../ui.js";
import { showDate } from "../values.js";
import { titleOf } from "../entries.js";
import { overview, lostResults } from "../views.js";
import { app, sections, records, visit, goTo } from "./frame.js";
import { testRow, card, openEntry } from "./rows.js";
import { healthPage, describe } from "./health.js";
import { lostPage, entryPage } from "./entry.js";
import { showKind } from "./timeline.js";

const unfolded = new Set();
const rows = (list) => el("ul", { class: "rows results" }, list.map(testRow));

function pane() {
  const r = records(), o = overview(r), h = o.health, lost = lostResults(r).length, empty = !Object.values(r.items).some((i) => !i.deleted && i.type !== "setting");
  const line = (label, list, go) => el("button", { type: "button", onclick: go }, el("span", { class: "hint" }, label), el("span", { class: label === "Allergies" && list.length ? "strong" : "" }, list.length ? list.join("; ") : "None recorded"));
  const last = o.latest && `${showDate(o.latest.entry.date)}${o.latest.entry.place ? `, ${o.latest.entry.place}` : ""}. ${o.latest.results} ${o.latest.results === 1 ? "result" : "results"}, ${o.latest.flagged} flagged`;
  return { title: "Overview", first: o.latest && (() => entryPage(o.latest.entry.id)), body: [app.notices(),
    empty && [p("Nothing is recorded yet. Add a blood test, a visit or a note, and it will show up here."), el("button", { type: "button", class: "main", onclick: () => goTo("add") }, "Add the first one")],
    el("div", { class: "health" }, line("Allergies", h.allergies.map((i) => i.name), () => visit(() => healthPage("allergy"))), line("Medications", h.medications.map(describe), () => visit(() => healthPage("medication"))),
      line("Conditions", h.conditions.map((i) => i.name), () => visit(() => healthPage("condition"))), line("Vaccinations", h.vaccinations.map((e) => `${titleOf(e)}, ${showDate(e.date)}`), () => showKind("vaccination"))),
    o.latest && card("Latest blood test", last, () => openEntry(o.latest.entry.id)),
    lost > 0 && card(`${lost} ${lost === 1 ? "result has" : "results have"} no report`, "Their report was deleted. Nothing is lost.", () => visit(lostPage)),
    o.flagged.length > 0 && [el("h2", {}, "Outside the lab's range"), rows(o.flagged)],
    o.pinned.length > 0 && [el("h2", {}, "Pinned"), rows(o.pinned)],
    o.groups.length > 0 && [el("h2", {}, o.flagged.length || o.pinned.length ? "All other tests" : "Tests"), o.groups.map((g, i) => {
      const d = el("details", { open: unfolded.has(g.name) || (i === 0 && !unfolded.has(`-${g.name}`)), ontoggle: () => { unfolded.delete(d.open ? `-${g.name}` : g.name); unfolded.add(d.open ? g.name : `-${g.name}`); } }, el("summary", {}, g.name, " ", el("span", { class: "hint" }, String(g.tests.length))), rows(g.tests));
      return d;
    })],
    !empty && !app.keeper.unsent && app.keeper.source === "onedrive" && el("p", { class: "hint last" }, `Saved in OneDrive. Last change ${when(Object.values(r.items).reduce((a, i) => (i.changed > a ? i.changed : a), ""))}.`)] };
}
sections.overview = { label: "Overview", pane, reset: () => unfolded.clear() };
