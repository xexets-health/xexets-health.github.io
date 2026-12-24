// Tidy up, in the Mac app: a list of what could be better, and one page per record with its document beside the values found in it.
import { el, p, action, choice, field, whileShown, guard, say, count } from "../ui.js";
import { KINDS, entryById, extras, titleOf, dateText, localDay, editable, items } from "../entries.js";
import { toTidy, dismissTidy, readFiles, rowState, saveTidy, samePerson } from "../tidy.js";
import { TESTS, matchTest, longName } from "../catalogue.js";
import { readDate, readValue } from "../values.js";
import { readFile } from "../reading.js";
import { combine } from "../waiting.js";
import { view } from "../viewer.js";
import { mac } from "../mac.js";
import { app, sections, records, visit, goTo, goBack, isWide } from "./frame.js";
import { applyReading, readOne } from "./read.js";
import { editEntry } from "./edit.js";
import { openEntry } from "./rows.js";
import { quickLook } from "./entry.js";

const GROUPS = [["values", "Values to fill in"], ["title", "No title or type"], ["type", "No title or type"], ["date", "No date"], ["failed", "Couldn't be scanned"]];
/** record -> what was found in its documents and what the user has made of it. Only in memory, until saved or locked. */
const work = new Map(), boxes = new Map();
let current = "", from = "";

/** One line per record, under its main reason. -> [{ name, ids }] */
export function tidyList() {
  const by = new Map(), out = new Map();
  for (const { entry, why } of toTidy(records())) by.set(entry, [...(by.get(entry) || []), why]);
  for (const [why, name] of GROUPS) for (const [id, whys] of by) if (whys.includes(why) && ![...out.values()].flat().includes(id)) out.set(name, [...(out.get(name) || []), id]);
  return [...out].map(([name, ids]) => ({ name, ids }));
}
const open = (id) => { current = id; from = ""; visit(() => tidyPage(id)); };
const next = (id) => { if (from === id) { from = ""; return goBack(); } const ids = tidyList().flatMap((g) => g.ids), i = ids.indexOf(id); current = ids.find((x, n) => n > i && x !== id) || ids.find((x) => x !== id) || ""; goTo("tidy"); if (current && !isWide()) visit(() => tidyPage(current)); };

function pane() {
  const groups = tidyList(), ids = groups.flatMap((g) => g.ids), at = ids.includes(current) ? current : ids[0], r = records();
  return { title: "Tidy up", first: at && (() => tidyPage(at)), body: [el("h2", {}, "Tidy up"),
    p(ids.length ? "Nothing here is urgent. Records work and can be found without it." : "Everything is tidy."),
    groups.map((g) => [el("h2", {}, `${g.name} (${g.ids.length})`), el("ul", { class: "rows entries" }, g.ids.map((id) => { const e = entryById(r, id); return el("li", {}, el("button", { type: "button", "aria-current": id === at ? "true" : null, onclick: () => open(id) }, el("span", { class: "title" }, titleOf(e)), el("span", { class: "hint" }, [dateText(e), e.files.length > 1 ? count(e.files.length, "file") : e.files[0].name].join(", ")))); }))])] };
}
sections.tidy = { label: "Tidy up", pane, reset: () => { work.clear(); current = from = ""; } };
export const openTidy = () => { current = from = ""; goTo("tidy"); };
/** From a record: afterwards, back to it. */
export const tidyOne = (id) => { from = id; visit(() => tidyPage(id)); };

// ------------------------------------------------------------------ reading what is in the documents
/** A scan's words and their places were kept when it was scanned; a PDF is quickly read again. */
async function readingOf(f, alive) {
  const t = records().items[`text:${f.id}`];
  if (t?.readings?.[0]) return app.keeper.openReading(t.readings[0]);
  if (t?.state !== "scanned") return readOne(f, () => {}, alive, false);
  return readFile(await app.keeper.openFile(f), { kind: f.kind, alive, scanner: mac?.scanner });
}
async function find(id, alive) {
  const r = records(), e = entryById(r, id), base = editable(r, id), d = structuredClone(base), list = [];
  for (const f of readFiles(r, e)) list.push({ file: f.id, reading: await readingOf(f, alive) });
  if (!alive()) return null;
  const s = list.length ? applyReading(d, combine(list)) : null, kind = d.kind === "note" && s && s.kind !== "note" ? s.kind : d.kind;
  return { base, fields: { title: d.title, kind, date: d.date, dateIs: d.dateIs || (kind === "lab" && d.date ? "sample" : ""), place: d.place }, rows: d.results.filter((x) => x.at && !(x.id in d.seen)), left: d.review?.left || [], names: d.review?.names || [], turns: d.review?.turns || {}, picture: !!d.review?.picture && list.some((x) => x.reading.sure), typed: base.results.length };
}

// ------------------------------------------------------------------ the document, with the chosen row marked
const BACK = { 90: (x, y, w, h) => [y, 1 - x - w, h, w], 180: (x, y, w, h) => [1 - x - w, 1 - y - h, w, h], 270: (x, y, w, h) => [1 - y - h, x, h, w] };
function documents(e, alive) {
  const mark = el("div", { class: "mark", hidden: true }), node = el("div", { class: "beside", tabindex: "0", role: "region", "aria-label": "The document" }, p("Opening…")), views = new Map(); let at = null, turns = {};
  const place = (scroll) => {
    const sheet = at && views.get(at.file)?.node.querySelectorAll("canvas, img")[at.page - 1];
    mark.hidden = !sheet; if (!sheet) return;
    const [x, y, w, h] = (BACK[turns[`${at.file}:${at.page}`]] || ((...a) => a))(at.x, at.y, at.w, at.h), W = sheet.clientWidth, H = sheet.clientHeight, pad = 5;
    Object.assign(mark.style, { left: `${sheet.offsetLeft + x * W - pad}px`, top: `${sheet.offsetTop + y * H - pad}px`, width: `${w * W + 2 * pad}px`, height: `${h * H + 2 * pad}px` });
    if (scroll) { const top = sheet.offsetTop + y * H; if (top < node.scrollTop + 60 || top + h * H > node.scrollTop + node.clientHeight - 60) node.scrollTop = top - node.clientHeight / 3; }
  };
  const size = new ResizeObserver(() => place()); size.observe(node);
  const load = async () => {
    try {
      const parts = [];
      for (const f of e.files) {
        const v = await view(await app.keeper.openFile(f), f, alive); if (!alive()) return void v.close();
        views.set(f.id, v); for (const i of v.node.querySelectorAll("img")) i.addEventListener("load", () => place(true));
        if (mac) { v.node.classList.add("opens"); v.node.title = "Open in Quick Look"; v.node.addEventListener("click", () => quickLook(f)); }
        parts.push(e.files.length > 1 && el("p", { class: "hint" }, f.name), v.node);
      }
      node.replaceChildren(...parts.filter(Boolean), mark); place(true);
    } catch (x) { if (alive()) node.replaceChildren(el("p", { class: "error", role: "alert" }, x.message), el("button", { type: "button", class: "second", onclick: load }, "Try again")); }
  };
  let top = 0; node.addEventListener("scroll", () => { top = node.scrollTop; }, { passive: true });
  load();
  return { node, keep: () => { const was = top; requestAnimationFrame(() => { node.scrollTop = was; }); }, look: (to, t) => { at = to; turns = t || turns; place(true); }, close: () => { size.disconnect(); for (const v of views.values()) v.close(); } };
}

// ------------------------------------------------------------------ the values
const CELLS = [["name", "Test"], ["raw", "Value"], ["unit", "Unit"], ["range", "Range"]];
function table(id, w, { look, changed }) {
  const box = el("div", { class: "found-rows" }), extra = extras(records()), names = el("datalist", { id: "tidy-names" }, [...new Set([...items(records(), "result").map((x) => x.name), ...[...TESTS, ...extra.tests].flatMap((t) => [t.name, ...(t.names || [])])])].map((v) => el("option", { value: v }))), rows = [];
  const day = () => { try { return w.fields.date.trim() ? readDate(w.fields.date, new Date()) : localDay(records().items[id].created); } catch { return ""; } };
  const states = () => { const date = day(); return w.rows.map((x) => rowState(records(), x, { entry: id, date, all: w.rows })); };
  const move = (i, key) => rows[i]?.node.querySelector(`[data-key="${key}"]`)?.focus();

  function row(x) {
    const tick = el("input", { type: "checkbox", "data-key": "use", onchange: () => { x.accepted = tick.checked; draw(); } }), notes = el("div", { class: "row-notes" }), id0 = `n${x.id}`; let drawn = "";
    const cells = CELLS.map(([key, label]) => { const c = el("input", { type: "text", "data-key": key, "aria-label": label, "aria-describedby": id0, autocapitalize: "none", autocorrect: "off", autocomplete: "off", spellcheck: "false", ...(key === "name" && { list: "tidy-names" }), oninput: () => { x[key] = c.value; edited(key); } }); c.value = x[key]; return c; });
    /** Changed by the user: the doubts about how it was read are gone, and an earlier yes was for something else. */
    const edited = (key) => { x.edited = true; delete x.accepted; if (key === "name") { delete x.test; delete x.own; delete x.choosing; } if (key === "raw") delete x.decimal; draw(); };
    const node = el("div", { class: "found-row" }, tick, cells, notes); notes.id = id0;
    node.addEventListener("focusin", () => { for (const o of rows) o.node.classList.toggle("on", o.node === node); if (x.at) look(x.at); });
    node.addEventListener("keydown", (e) => {
      const i = w.rows.indexOf(x), key = e.target.dataset.key;
      if (!key) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(i + (e.key === "ArrowDown" ? 1 : -1), key); }
      if (e.key === "Enter") { e.preventDefault(); if (!tick.checked) { x.accepted = true; draw(); } if (tick.checked) move(i + 1, key); }
    });
    const update = (s) => {
      tick.checked = s.use; tick.setAttribute("aria-label", `Save ${x.name || "this row"}`); node.classList.toggle("out", !s.use);
      const now = JSON.stringify([s.why, s.problem, s.unit, s.test?.id, s.use, x.accepted, x.own, x.choosing]); if (now === drawn) return; drawn = now;
      const out = [], v = readValue(x.raw, { ...x, test: s.test?.id }), chip = (label, go) => el("button", { type: "button", class: "chip", onclick: go }, label), set = (key, value) => { x[key] = value; cells[CELLS.findIndex((c) => c[0] === key)].value = value; edited(key); };
      const again = () => el("button", { type: "button", class: "plain", onclick: () => { delete x.own; delete x.test; x.choosing = true; x.edited = true; draw(); notes.querySelector("select")?.focus(); } }, "Change");
      if (s.unit) out.push(el("div", { class: "chips" }, `“${x.unit}” is unusual here.`, chip(`Use ${s.unit}`, () => set("unit", s.unit))));
      if (v.kind === "ask") out.push(el("div", { class: "chips" }, `How should “${x.raw}” be read?`, v.options.map((o) => chip(String(o), () => { x.decimal = [".", ","].find((c) => readValue(x.raw, { decimal: c }).number === o); x.edited = true; draw(); }))));
      if (!s.test && !x.own && x.name.trim()) {
        const f = matchTest(x.name, x.unit, extra), first = f.options || (f.test ? [f.test] : []), rest = [...TESTS, ...extra.tests].filter((t) => !first.includes(t)).sort((a, b) => a.name.localeCompare(b.name));
        out.push(choice("Which test is this?", [["", "Choose…"], ...first.map((t) => [t.id, t.name]), ["own", `Keep “${x.name.trim()}” as my own test`], ...rest.map((t) => [t.id, longName(t)])], "", (t) => { if (!t) return; delete x.choosing; delete x.accepted; delete x.test; if (t === "own") x.own = true; else if (t) x.test = t; x.edited = true; draw(); }).node);
      } else if (x.own) out.push(el("p", { class: "hint" }, "Kept as your own test. ", again()));
      else if (s.test && matchTest(x.name, x.unit, { tests: extra.tests }).test?.id !== s.test.id) out.push(el("p", { class: "hint" }, `Counts as ${s.test.name}. `, again()));   // chosen, not what the name says by itself
      const said = s.why.filter((t) => !/^(Choose which|“.*two ways|The app doesn't know)/.test(t) || (!s.unit && /unit/.test(t)));
      if (!s.use || x.accepted) for (const t of said) out.push(p(t));
      if (s.problem && v.kind !== "ask" && s.test) out.push(p(s.problem));
      notes.replaceChildren(...out);
    };
    return { x, node, update };
  }
  function draw() { states().forEach((s, i) => rows[i].update(s)); changed(); }
  const left = el("div", {}), drawLeft = () => left.replaceChildren(...(w.left.length ? [el("details", {}, el("summary", {}, `${count(w.left.length, "line")} the app couldn't make out`), el("ul", { class: "lines" }, w.left.map((l) => el("li", {}, el("span", { onmouseenter: () => look(l.at) }, l.text), el("button", { type: "button", class: "plain", onclick: () => { const x = { id: `${id}-${l.id}`, name: "", raw: l.text, unit: "", range: "", note: "", origin: "typed", at: l.at, why: [], edited: true, accepted: false }; w.left = w.left.filter((y) => y !== l); w.rows.push(x); add(x); drawLeft(); draw(); move(w.rows.length - 1, "name"); } }, "Add as a row")))))] : []));
  const add = (x) => { const o = row(x); rows.push(o); box.append(o.node); };
  w.rows.forEach(add); drawLeft();
  return { node: el("div", { class: "values-found" }, names, w.rows.length > 0 && el("div", { class: "found-row found-head", "aria-hidden": "true" }, el("span"), CELLS.map(([, l]) => el("span", {}, l))), box, left), draw, used: () => { const s = states(); return w.rows.map((x, i) => ({ ...x, ...(s[i].test && { test: s[i].test.id }), use: s[i].use })).filter((x) => x.use); } };
}

// ------------------------------------------------------------------ one record
function build(id) {
  const e = entryById(records(), id), { turn } = guard; let gone = false;
  const alive = () => !gone && turn === guard.turn, docs = documents(e, alive), side = el("div", { class: "right" }, p("Looking for values…")), node = el("div", { class: "tidy" }, docs.node, side);
  const keys = (x) => { if ((x.metaKey || x.ctrlKey) && x.key === "s") { x.preventDefault(); side.querySelector(".save button")?.click(); } };
  addEventListener("keydown", keys);
  whileShown(node, () => { gone = true; boxes.delete(id); removeEventListener("keydown", keys); docs.close(); });
  const other = (label, go, cls = "second") => el("button", { type: "button", class: cls, onclick: go }, label);
  const ends = () => el("div", { class: "ends pair" }, action("Not useful", async () => { await app.keeper.save((r) => dismissTidy(r, id)); work.delete(id); return () => next(id); }, "second"), other("Later", () => next(id)));

  function fill(w) {
    const f = w.fields, box = (key, label, more = {}) => { const x = field(label, { autocomplete: "off", ...more, oninput: () => { f[key] = x.value; if (key === "date") rows.draw(); } }); x.input.value = f[key]; return x.node; }, failed = toTidy(records()).some((x) => x.entry === id && x.why === "failed"), before = records().items.patients?.value || [], strange = before.length > 0 && w.names.filter((n) => !before.some((x) => samePerson(x, n)));
    const main = el("div", { class: "save" }), said = el("p", { class: "hint" }), rows = table(id, w, { look: (at) => docs.look(at, w.turns), changed: () => { const n = rows?.used().length ?? 0, out = w.rows.length - n; main.querySelector("button").textContent = n ? `Save ${count(n, "value")}` : "Save"; said.textContent = out ? `${count(out, "row")} left out. Tick a row to keep it, or correct it.` : ""; } });
    main.append(...action("Save", async () => {
      const list = rows.used(); await app.keeper.save((r) => saveTidy(r, w.base, f, list, w.names)); work.delete(id); say(list.length ? `${count(list.length, "value")} saved.` : "Saved."); return () => next(id);
    }, "main").childNodes);
    side.replaceChildren(...[main,
      strange?.length > 0 && el("p", { class: "warn" }, `Name on the document: ${strange.join(", ")}. This isn't the name on earlier reports. Is it someone else's?`),
      failed && el("p", { class: "warn" }, "A document here couldn't be scanned, so its words can't be searched. You can type what matters into the record."),
      el("div", { class: "tidy-fields" }, box("title", "Title", { placeholder: titleOf({ ...entryById(records(), id), ...f, title: "" }) }), choice("Type", Object.entries(KINDS), f.kind, (v) => { f.kind = v; }).node, box("date", "Date"), box("place", f.kind === "lab" ? "Lab" : "Place")),
      w.typed > 0 && p(`${count(w.typed, "result")} already in this record. They stay as they are.`),
      w.rows.length > 0 ? said : readFiles(records(), e).length > 0 && p("No new values were found in the document."), rows.node,
      w.picture && el("p", { class: "hint" }, "Part of the document is a picture. Check that no value is missing."),
      ends(), el("div", { class: "pair" }, other("Open the record", () => openEntry(id), "plain"), other("Type in more", () => editEntry(editable(records(), id)), "plain"))].filter(Boolean));
    rows.draw();
  }
  async function load() {
    try {
      let w = work.get(id);
      if (!w) { w = await find(id, alive); if (!alive() || !w) return; work.set(id, w); }
      fill(w);
    } catch (x) { if (alive()) side.replaceChildren(el("p", { class: "error", role: "alert" }, x.message), other("Try again", load), ends()); }
  }
  load();
  return { node, keep: docs.keep };
}
function tidyPage(id) {
  const e = entryById(records(), id);
  if (!e?.files?.length) return { title: "This record is gone", body: p("It was deleted or changed, perhaps on another device.") };
  if (boxes.has(id)) boxes.get(id).keep(); else boxes.set(id, build(id));   // drawn again: it stays as it was
  return { title: titleOf(e), body: boxes.get(id).node };
}
