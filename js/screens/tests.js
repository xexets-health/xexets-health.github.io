// All tests, and one test over time.
import { el, p, action, choice, count } from "../ui.js";
import { testById, readUnit } from "../catalogue.js";
import { extras, pin, dateText } from "../entries.js";
import { overview, trends } from "../views.js";
import { chart } from "../chart.js";
import { sections, records, change, returnTo } from "./frame.js";
import { ownTests } from "../mytests.js";
import { myTests, editTest } from "./mytests.js";
import { testRow, card, flagMark, units, openEntry } from "./rows.js";

/** What a wide window shows beside the list until something is chosen. */
let first = null;
function pane() {
  const o = overview(records()), all = [...o.flagged, ...o.pinned, ...o.groups.flatMap((g) => g.tests)], groups = new Map();
  for (const row of all) { const g = row.test.group || "Other"; groups.set(g, [...(groups.get(g) || []), row]); }
  const sorted = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => [name, list.sort((a, b) => a.test.name.localeCompare(b.test.name))]), id = sorted[0]?.[1][0].test.id;
  if (id && first?.id !== id) first = { id, draw: testPage(id) };   // kept, with the unit chosen there
  const known = ownTests(records()).filter((o) => o.known).length;
  return { title: "Tests", first: id && first.draw, body: groups.size ? [known > 0 && card(`${count(known, "own test")} can join the list`, "The app knows these now, in English and Italian.", () => myTests()), sorted.map(([name, list]) => [el("h2", {}, name), el("ul", { class: "rows results" }, list.map(testRow))])]
    : p("No results yet. Add a blood test, and each test in it gets its own page here.") };
}
sections.tests = { label: "Tests", pane, reset: () => { first = null; } };

/** Newest first. A converted value always stands beside what the report said. */
function table(points, unit) {
  return el("table", { class: "values" }, el("thead", {}, el("tr", {}, ["Date", "Value", "Lab's range"].map((t) => el("th", { scope: "col" }, t)))),
    el("tbody", {}, [...points].reverse().map((x) => el("tr", {}, el("td", {}, el("button", { type: "button", class: "plain", onclick: () => openEntry(x.entry) }, dateText(x))),
      el("td", {}, x.converted ? [el("b", {}, x.shown), units(unit), el("span", { class: "hint" }, `Report: ${x.raw} ${x.from}`)] : [el("b", {}, x.raw), units(x.from ?? x.unit)], x.note && el("span", { class: "hint" }, x.note), " ", flagMark(x.flag)),
      el("td", {}, x.rangeText || "None", x.converted && x.rangeText && units(x.from))))));
}

/** The chosen unit lasts as long as the page is open. */
export function testPage(id) {
  let unit;
  const draw = () => {
    const r = records(), extra = extras(r), test = testById(id, extra), all = trends(r, id, unit);
    if (!all.length) return { title: test?.name || "Test", body: p("There are no results for this test any more.") };
    const [main, ...apart] = all, pinned = extra.pins.has(id), other = main.other, chosen = main.unit;
    const names = new Map([...main.units, ...Object.keys(test?.units || {}).filter((u) => test.units[u] !== null)].filter(Boolean).map((u) => [readUnit(u), u])), part = el("div", {});
    if (!names.has(readUnit(chosen)) && chosen) names.set(readUnit(chosen), chosen);
    const inner = (s) => [s.points.length > 0 && el("div", { class: "chart-box" }, chart(s.points, Math.min(innerWidth - 40, 640))), s.points.length > 0 && table(s.points, s.unit)];
    part.append(...inner(main).filter(Boolean));
    const pick = names.size > 1 && main.points.length > 0 && choice("Unit", [...names], readUnit(chosen), (u) => { unit = names.get(u); const s = trends(records(), id, unit)[0]; part.replaceChildren(...inner(s).filter(Boolean)); });
    if (pick) pick.input.value = readUnit(chosen);
    return { title: test?.name || main.points.at(-1)?.name || other[0]?.name, of: id, body: [
      el("div", { class: "bar" }, pick?.node, action(pinned ? "Unpin" : "Pin to Overview", () => change((x) => { pin(x, id, !pinned); }), "second small"), test?.id.startsWith("test:") && el("button", { type: "button", class: "second small", onclick: () => editTest(id, returnTo) }, "Edit this test")), part,
      other.length > 0 && [el("h2", {}, main.points.length ? "Results without a number" : count(other.length, "result")), table(other, "")],
      apart.map((s) => [el("h2", {}, s.unit ? `In ${s.unit}` : "Without a unit"), p("These can't be converted, so they are shown apart."), inner(s)])] };
  };
  return draw;
}
