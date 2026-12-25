// Rows that several pages share.
import { el, flag, icon, count } from "../ui.js";
import { KINDS, kindsOf, dateText } from "../entries.js";
import { FLAGS } from "../views.js";
import { spark } from "../chart.js";
import { visit } from "./frame.js";
import { entryPage } from "./entry.js";
import { testPage } from "./tests.js";

const ARROWS = { low: "▼ ", high: "▲ ", marked: "◆ " };
export const flagMark = (f) => f && flag(ARROWS[f] + FLAGS[f]);
export const openEntry = (id) => visit(() => entryPage(id));
export const openTest = (id) => visit(testPage(id));
export const units = (u) => u && el("small", {}, ` ${u}`);

/** x: a result as read by views.js. */
export const resultRow = ({ name, sub, x, points, go, of = null }) => el("li", {}, el("button", { type: "button", class: "result-row", "data-of": of, onclick: go },
  el("span", { class: "what" }, el("span", { class: "title" }, name), sub && el("span", { class: "hint" }, sub), x.rangeText && el("span", { class: "hint" }, `Range ${x.rangeText}`)),
  points?.length > 0 && spark(points), el("span", { class: "value" }, x.raw, units(x.unit), " ", flagMark(x.flag))));
/** row: one test, from overview(). */
export const testRow = (row) => resultRow({ of: row.test.id, name: row.test.name, x: row.latest, points: row.points, go: () => openTest(row.test.id), sub: [dateText(row.latest), row.years > 0 && [", ", el("b", {}, `${count(row.years, "year")} old`)]] });
/** One record in a list, from timeline(). */
export const entryRow = ({ entry: e, results, flagged, scan, found }) => el("li", {}, el("button", { type: "button", "data-of": e.id, onclick: () => openEntry(e.id) },
  e.conflictOf && flag("Second version, changed on two devices"), el("span", { class: "title" }, e.title),
  el("span", { class: "hint" }, [dateText(e), ...kindsOf(e).map((k) => KINDS[k]).filter((k) => !e.title.startsWith(k)), results ? count(results, "result") : null, flagged ? `${flagged} flagged` : null, e.files?.length ? count(e.files.length, "file") : null].filter(Boolean).join(", ")),
  found && el("span", { class: "found" }, found.from && `${found.from}: `, found.before, el("mark", {}, found.hit), found.after),
  e.labels.length > 0 && el("span", { class: "tags" }, e.labels.map((l) => el("span", { class: "tag" }, l))), scan && flag("Needs scanning")));
export const card = (title, text, go) => el("button", { type: "button", class: "card", onclick: go }, el("span", {}, el("span", { class: "title" }, title), el("span", { class: "hint" }, text)), icon("next"));
