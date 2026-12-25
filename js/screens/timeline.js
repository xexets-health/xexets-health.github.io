// Everything by date, with filters, and the search over all of it.
import { el, p, field, choice } from "../ui.js";
import { KINDS, kindsOf, HEALTH, entries, labels } from "../entries.js";
import { timeline, search, years, places } from "../views.js";
import { sections, records, visit, goTo, markOpen } from "./frame.js";
import { entryRow, openTest } from "./rows.js";
import { healthPage } from "./health.js";
import { entryPage } from "./entry.js";
import { unscannedNote } from "./texts.js";

const blank = () => ({ text: "", kind: "", labels: [], year: "", place: "" });
let filter = blank(), open = false, wanted = "";

function pane() {
  const r = records(), list = el("div", {}), chips = el("div", { class: "filters" });
  const find = field("Search", { type: "search", value: filter.text, autocomplete: "off", enterkeyhint: "search", oninput: () => { filter.text = find.value; results(); } });
  const set = (f, keep) => { Object.assign(filter, f); draw(); [...chips.querySelectorAll("button, select")].find((x) => x.dataset.key === keep)?.focus(); results(); };
  const chip = (label, on, go) => el("button", { type: "button", class: "chip", "data-key": label, "aria-pressed": String(on), onclick: go }, label);
  const active = () => !!(filter.text || filter.kind || filter.labels.length || filter.year || filter.place);
  function draw() {
    const all = entries(r), used = Object.keys(KINDS).filter((k) => all.some((e) => kindsOf(e).includes(k))), tags = labels(r).map((l) => l.label);
    const on = [...(filter.kind ? [[KINDS[filter.kind], { kind: "" }]] : []), ...filter.labels.map((l) => [l, { labels: filter.labels.filter((x) => x !== l) }]), ...["year", "place"].filter((k) => filter[k]).map((k) => [filter[k], { [k]: "" }])];
    chips.replaceChildren(...[
      el("div", { class: "chips" }, el("button", { type: "button", class: "chip menu", "data-key": "menu", "aria-expanded": String(open), onclick: () => { open = !open; set({}, "menu"); } }, "Filters"),
        !open && on.map(([label, off]) => el("button", { type: "button", class: "chip", "aria-pressed": "true", "aria-label": `Remove filter ${label}`, onclick: () => set(off, "menu") }, label, " ✕")),
        active() && el("button", { type: "button", class: "plain", onclick: () => { find.input.value = ""; set(blank(), "menu"); } }, "Clear")),
      open && el("div", { class: "menu-box", onkeydown: (e) => { if (e.key === "Escape") { open = false; set({}, "menu"); } } },
        used.length > 1 && el("div", { class: "chips", role: "group", "aria-label": "Type" }, used.map((k) => chip(KINDS[k], filter.kind === k, () => set({ kind: filter.kind === k ? "" : k }, KINDS[k])))),
        tags.length > 0 && el("div", { class: "chips tagged", role: "group", "aria-label": "Tags" }, tags.map((l) => chip(l, filter.labels.includes(l), () => set({ labels: filter.labels.includes(l) ? filter.labels.filter((x) => x !== l) : [...filter.labels, l] }, l)))),
        el("div", { class: "pair" }, [["Year", "year", years(r)], ["Place", "place", places(r)]].map(([label, key, values]) => { const c = choice(label, [["", "Any"], ...values.map((v) => [v, v])], filter[key], (v) => set({ [key]: v }, key)); c.input.dataset.key = key; return c.node; }))),
    ].filter(Boolean));
  }
  let wasActive = active();
  function results() {
    if (active() !== wasActive) { wasActive = active(); draw(); }
    const found = timeline(r, filter);
    list.replaceChildren(...(found.length ? found.flatMap((y) => [el("h2", {}, y.year), el("ul", { class: "rows entries" }, y.entries.map(entryRow))])
      : [active() ? p("Nothing matches these filters.") : p("Nothing is recorded yet. Use Add to write the first record.")]), ...(filter.text.trim() ? [unscannedNote()].filter(Boolean) : [])); markOpen();
  }
  list.addEventListener("click", () => { open = false; }, true);   // a record was picked: the menu has done its work
  draw(); results();
  const newest = timeline(r, filter)[0]?.entries[0].entry.id;
  return { title: "Timeline", first: newest && (() => entryPage(newest)), body: [entries(r).length > 0 && [find.node, chips], list] };
}
sections.timeline = { label: "Timeline", pane, reset: () => { filter = blank(); open = false; } };
export function showKind(kind) { filter = { ...blank(), kind }; open = false; goTo("timeline"); }
export function showLabel(label) { filter = { ...blank(), labels: [label] }; open = false; goTo("timeline"); }

/** The search over everything, as a box and what it finds. rest: what stands there while nothing is typed. */
export function finder(get, set, rest = [], props = {}) {
  const out = el("div", { "aria-live": "polite" }), other = el("div", {}, rest);
  const find = field("Search", { type: "search", value: get(), autocomplete: "off", enterkeyhint: "search", ...props, oninput: () => { set(find.value); draw(); } });
  const part = (title, list, row, cls = "") => list.length > 0 && [el("h2", {}, title), el("ul", { class: `rows ${cls}` }, list.map(row))];
  const link = (of, title, hint, go) => el("li", {}, el("button", { type: "button", "data-of": of, onclick: go }, el("span", { class: "title" }, title), hint && el("span", { class: "hint" }, hint)));
  function draw() {
    const text = get().trim(), s = search(records(), text), none = !s.tests.length && !s.entries.length && !s.health.length; other.hidden = !!text;
    out.replaceChildren(...[text && none && p("Nothing found."), part("Tests", s.tests, (t) => link(t.id, t.name, "", () => openTest(t.id))),
      part("Health lists", s.health, (i) => link(null, i.name, HEALTH[i.type], () => visit(() => healthPage(i.type)))), part("Records", s.entries, entryRow, "entries"), text && unscannedNote()].flat().filter(Boolean)); markOpen();
  }
  draw(); return { find, out, rest: other };
}
function searchPage() {
  const f = finder(() => wanted, (v) => { wanted = v; }, [], { autofocus: true, hint: "Titles, notes, tests, tags, and the words inside your documents." });
  return { title: "Search", at: "search", body: [f.find.node, f.out] };
}
sections.search = { label: "Search", pane: searchPage, reset: () => { wanted = ""; } };
