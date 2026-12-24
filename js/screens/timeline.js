// Everything by date, with filters, and the search over all of it.
import { el, p, field, choice } from "../ui.js";
import { KINDS, HEALTH, entries, labels } from "../entries.js";
import { timeline, search, years, places } from "../views.js";
import { sections, records, visit, goTo, markOpen } from "./frame.js";
import { entryRow, openTest } from "./rows.js";
import { healthPage } from "./health.js";
import { entryPage } from "./entry.js";
import { unscannedNote } from "./texts.js";

const TAGS = 6, blank = () => ({ text: "", kind: "", labels: [], year: "", place: "" });
let filter = blank(), more = false, wanted = "";

function pane() {
  const r = records(), list = el("div", {}), chips = el("div", { class: "filters" });
  const find = field("Search", { type: "search", value: filter.text, autocomplete: "off", enterkeyhint: "search", oninput: () => { filter.text = find.value; results(); } });
  const set = (f, keep) => { Object.assign(filter, f); draw(); [...chips.querySelectorAll("button, select")].find((x) => x.dataset.key === keep)?.focus(); results(); };
  const chip = (label, on, go) => el("button", { type: "button", class: "chip", "data-key": label, "aria-pressed": String(on), onclick: go }, label);
  const active = () => !!(filter.text || filter.kind || filter.labels.length || filter.year || filter.place);
  function draw() {
    const all = entries(r), used = Object.keys(KINDS).filter((k) => all.some((e) => e.kind === k)), tags = labels(r).map((l) => l.label), some = more ? tags : [...new Set([...filter.labels, ...tags])].slice(0, Math.max(TAGS, filter.labels.length));
    chips.replaceChildren(...[
      used.length > 1 && el("div", { class: "chips", role: "group", "aria-label": "Type" }, used.map((k) => chip(KINDS[k], filter.kind === k, () => set({ kind: filter.kind === k ? "" : k }, KINDS[k])))),
      tags.length > 0 && el("div", { class: "chips tagged", role: "group", "aria-label": "Tags" }, some.map((l) => chip(l, filter.labels.includes(l), () => set({ labels: filter.labels.includes(l) ? filter.labels.filter((x) => x !== l) : [...filter.labels, l] }, l)))),
      (more || filter.year || filter.place) && el("div", { class: "pair" }, [["Year", "year", years(r)], ["Place", "place", places(r)]].map(([label, key, values]) => { const c = choice(label, [["", "Any"], ...values.map((v) => [v, v])], filter[key], (v) => set({ [key]: v }, key)); c.input.dataset.key = key; return c.node; })),
      el("div", { class: "chips" }, el("button", { type: "button", class: "plain", "data-key": "more", "aria-expanded": String(more), onclick: () => { more = !more; set({}, "more"); } }, more ? "Fewer filters" : "More filters"),
        active() && el("button", { type: "button", class: "plain", onclick: () => { find.input.value = ""; set(blank(), "more"); } }, "Clear")),
    ].filter(Boolean));
  }
  let wasActive = active();
  function results() {
    if (active() !== wasActive) { wasActive = active(); draw(); }
    const found = timeline(r, filter);
    list.replaceChildren(...(found.length ? found.flatMap((y) => [el("h2", {}, y.year), el("ul", { class: "rows entries" }, y.entries.map(entryRow))])
      : [active() ? p("Nothing matches these filters.") : p("Nothing is recorded yet. Use Add to write the first record.")]), ...(filter.text.trim() ? [unscannedNote()].filter(Boolean) : [])); markOpen();
  }
  draw(); results();
  const newest = timeline(r, filter)[0]?.entries[0].entry.id;
  return { title: "Timeline", first: newest && (() => entryPage(newest)), body: [entries(r).length > 0 && [find.node, chips], list] };
}
sections.timeline = { label: "Timeline", pane, reset: () => { filter = blank(); more = false; } };
export function showKind(kind) { filter = { ...blank(), kind }; goTo("timeline"); }
export function showLabel(label) { filter = { ...blank(), labels: [label] }; goTo("timeline"); }

function searchPage() {
  const out = el("div", { "aria-live": "polite" });
  const find = field("Search", { type: "search", value: wanted, autocomplete: "off", autofocus: true, hint: "Titles, notes, tests, tags, and the words inside your documents.", oninput: () => { wanted = find.value; draw(); } });
  const part = (title, list, row, cls = "") => list.length > 0 && [el("h2", {}, title), el("ul", { class: `rows ${cls}` }, list.map(row))];
  const link = (title, hint, go) => el("li", {}, el("button", { type: "button", onclick: go }, el("span", { class: "title" }, title), hint && el("span", { class: "hint" }, hint)));
  function draw() {
    const s = search(records(), wanted), none = !s.tests.length && !s.entries.length && !s.health.length;
    out.replaceChildren(...[wanted.trim() && none && p("Nothing found."), part("Tests", s.tests, (t) => link(t.name, "", () => openTest(t.id))),
      part("Health lists", s.health, (i) => link(i.name, HEALTH[i.type], () => visit(() => healthPage(i.type)))), part("Records", s.entries, entryRow, "entries"), wanted.trim() && unscannedNote()].flat().filter(Boolean));
  }
  draw();
  return { title: "Search", at: "search", body: [find.node, out] };
}
sections.search = { label: "Search", pane: searchPage, reset: () => { wanted = ""; } };
