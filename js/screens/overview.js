// Where things stand now. The list only leads to pages: the summary, eyesight, the latest blood test and what is out of range.
import { el, p, when, choice, say, count } from "../ui.js";
import { titleOf, dateText, resultsOf, extras, setSetting } from "../entries.js";
import { overview, timeline, lostResults, toScan, eyesight, bloodType, read } from "../views.js";
import { app, sections, records, visit, goTo, isWide } from "./frame.js";
import { testRow, card, openEntry, entryRow, resultRow, openTest } from "./rows.js";
import { healthPage, describe } from "./health.js";
import { lostPage, entryPage } from "./entry.js";
import { finder, showKind } from "./timeline.js";
import { eyesTable, fitsEyes } from "./eyes.js";
import { ownTests } from "../mytests.js";
import { myTests } from "./mytests.js";
import { waiting } from "../waiting.js";
import { waitingPage } from "./review.js";
import { openTidy, tidyList } from "./tidy.js";
import { scanBox, scanLine, scansItself } from "./texts.js";

const rows = (list) => el("ul", { class: "rows results" }, list.map(testRow));
const scanPage = () => { const todo = toScan(records()), l = timeline(records()).flatMap((y) => y.entries).filter((x) => x.scan); return { title: "Needs scanning", body: [p(l.length ? "These records have pictures or scanned pages. Their words can't be searched yet." : "Everything has been scanned."), scanBox(todo), el("ul", { class: "rows entries" }, l.map(entryRow))] }; };

const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], shownBlood = (t) => t.replace("-", "\u2212");
function bloodPage() {
  const r = records(), b = bloodType(r), set = b?.set || "";
  return { title: "Blood type", of: "overview", body: [b?.from && p("On your report: ", el("button", { type: "button", class: "plain", onclick: () => openEntry(b.from.id) }, `${b.report}, ${dateText(b.from)}`)),
    choice("Blood type", [["", "Not set"], ...BLOOD.map((t) => [t, shownBlood(t)])], set, async (v) => { try { await app.keeper.save((x) => setSetting(x, "blood", v)); say("Saved."); } catch (e) { say(e.message); } }).node] };
}

/** The summary: what a doctor asks first, then anything that needs attention. */
function summary() {
  const r = records(), o = overview(r), h = o.health, lost = lostResults(r).length, wait = waiting(r).length, scans = new Set(toScan(r).map((x) => x.entry)).size, tidy = scansItself() ? tidyList().flatMap((g) => g.ids).length : 0, empty = !Object.values(r.items).some((i) => !i.deleted && i.type !== "setting"), blood = bloodType(r), known = ownTests(r).filter((t) => t.known).length;
  const line = (label, list, go) => el("button", { type: "button", onclick: go }, el("span", { class: "hint" }, label), el("span", { class: label === "Allergies" && list.length ? "strong" : "" }, list.length ? list.join("; ") : "None recorded"));
  return [app.notices(), scanLine(),
    empty && [p("Nothing is recorded yet. Add a blood test, a visit or a note, and it will show up here."), el("button", { type: "button", class: "main", onclick: () => goTo("add") }, "Add the first one")],
    el("div", { class: "health" }, line("Allergies", h.allergies.map((i) => i.name), () => visit(() => healthPage("allergy"))), line("Conditions", h.conditions.map((i) => i.name), () => visit(() => healthPage("condition"))), line("Medications", h.medications.map(describe), () => visit(() => healthPage("medication"))),
      line("Vaccinations", h.vaccinations.map((e) => `${titleOf(e)}, ${dateText(e)}`), () => showKind("vaccination")), line("Blood type", blood ? [blood.set ? shownBlood(blood.text) : blood.text] : [], () => visit(bloodPage))),
    lost > 0 && card(`${lost} ${lost === 1 ? "result has" : "results have"} no report`, "Their report was deleted. Nothing is lost.", () => visit(lostPage)),
    wait > 0 && card(`${wait} ${wait === 1 ? "document" : "documents"} waiting`, "Added on their own. Make each one a record.", () => visit(waitingPage)),
    scans > 0 && !scansItself() && card(`${scans} ${scans === 1 ? "record needs" : "records need"} scanning`, "Open the Mac app to scan them.", () => visit(scanPage)),
    tidy > 0 && card("Tidy up", `${tidy} ${tidy === 1 ? "record" : "records"} could be more complete. Nothing is urgent.`, openTidy),
    known > 0 && card(`${count(known, "own test")} can join the list`, "The app knows these now, in English and Italian.", () => myTests()),
    o.pinned.length > 0 && [el("h2", {}, "Pinned"), rows(o.pinned)],
    !empty && !app.keeper.unsent && app.keeper.source === "onedrive" && el("p", { class: "hint last" }, `Saved in OneDrive. Last change ${when(Object.values(r.items).reduce((a, i) => (i.changed > a ? i.changed : a), ""))}.`)];
}
const summaryPage = () => ({ title: "Overview", of: "overview", body: summary() });

function eyesPage() {
  const r = records(), { measured, others } = eyesight(r), e = measured?.entry, extra = extras(r), list = e ? resultsOf(r, e.id).map((x) => read(x, extra)) : [];
  return { title: "Eyesight", of: "eyes", body: [
    !e && !others.length && p("Nothing about your eyes is recorded yet. Add an eye test, or a visit to an ophthalmologist or optometrist."),
    e && [el("h2", {}, "Latest eye test"), el("ul", { class: "rows entries" }, entryRow(measured)), list.length > 0 && (fitsEyes(list) ? eyesTable(list) : el("ul", { class: "rows results" }, list.map((x) => resultRow({ name: x.name, x, go: () => openTest(x.test) }))))],
    others.length > 0 && [el("h2", {}, "Ophthalmologist and optometrist"), el("ul", { class: "rows entries" }, others.map(entryRow))]] };
}
function rangePage() {
  const { flagged } = overview(records());
  return { title: "Out of range values", of: "range", body: [p(flagged.length ? "The latest value of each test, where it is outside the lab's range or marked by the lab." : "No test's latest value is outside the lab's range."), flagged.length > 0 && rows(flagged)] };
}

let wanted = "";
function pane() {
  const o = overview(records()), last = o.latest?.entry, wide = isWide();
  const place = (of, title, hint, go) => el("li", {}, el("button", { type: "button", "data-of": of, onclick: go }, el("span", { class: "title" }, title), hint && el("span", { class: "hint" }, hint)));
  const nav = el("nav", { class: "places", "aria-label": "Overview" }, el("ul", { class: "rows" },
    wide && place("overview", "Overview", "", () => visit(summaryPage)), place("eyes", "Eyesight", "", () => visit(eyesPage)),
    last && place(last.id, "Latest blood test", [dateText(last), last.place].filter(Boolean).join(", "), () => openEntry(last.id)),
    place("range", "Out of range values", o.flagged.length ? count(o.flagged.length, "test") : "None", () => visit(rangePage))));
  const f = finder(() => wanted, (v) => { wanted = v; }, [nav, !wide && summary()]);
  return { title: "Overview", first: summaryPage, body: [f.find.node, f.out, f.rest] };
}
sections.overview = { label: "Overview", pane, reset: () => { wanted = ""; } };
