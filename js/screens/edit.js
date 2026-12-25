// Typing records in. Nothing is guessed: whatever could be read two ways is asked, and what looks wrong is said before saving.
import { el, p, field, form, action, choice, sure, say, guard, whileShown } from "../ui.js";
import { readValue, readDate, showDate } from "../values.js";
import { TESTS, testById, matchTest, plainName, longName, readUnit, isUnit, likelyUnit } from "../catalogue.js";
import { KINDS, TOPICS, HEALTH, entries, items, resultsOf, extras, labels, cleanLabels, saveEntry, saveHealth, deleteHealth, checkResult, localDay, entryById, textStates, FOLDER_TAG } from "../entries.js";
import { putItem } from "../records.js";
import { read, places, FLAGS } from "../views.js";
import { app, records, sections, formPage, returnTo, back, visit, roomy } from "./frame.js";
import { begin, touch, forget, finish, isDirty, isOpen, newId } from "./draft.js";
import { openEntry } from "./rows.js";
import { size } from "./entry.js";
import { eyesField, fitsEyes } from "./eyes.js";
import { healthPage, PLURAL } from "./health.js";
import { readAll, applyReading, withoutFile, unused, rowOfLine } from "./read.js";
import { StopError } from "../reading.js";
import { original } from "./original.js";
import { settle } from "../waiting.js";
import { samePerson, rememberPatients } from "../tidy.js";
import { findText, isComputer, scansItself } from "./texts.js";
import { mac } from "../mac.js";
import { typesField } from "./types.js";
import { pasteRecord, pastedNotice, comparePasted, showOriginals } from "./paste.js";

const PLACE = { lab: "Lab", eye: "Optician or clinic", measure: null, note: null }, PERSON = { visit: "Doctor", eye: "Doctor", scan: "Doctor", letter: "From", vaccination: "Given by", dental: "Dentist", nutrition: "Doctor", intolerance: "Doctor" }, SUGGESTED_TAGS = 8;
const HINTS = { lab: "Values from a lab report", measure: "Blood pressure, weight, temperature", eye: "Glasses, vision, eye pressure", scan: "X-ray, ultrasound, MRI", visit: "What was said and decided", letter: "From a doctor or hospital", note: "Anything else", vaccination: "Vaccine and date", dental: "Teeth, gums, dentist", nutrition: "Diets, dietitian", intolerance: "Tests and visits about allergies" };
const today = () => showDate(localDay(new Date()));
const emptyRow = () => ({ id: newId(), name: "", raw: "", unit: "", range: "", note: "" });
const isBlank = (x) => ![x.name, x.raw, x.unit, x.range, x.note].some((v) => String(v ?? "").trim());

// ------------------------------------------------------------------ Add
export const fresh = (kind, more = {}) => ({ form: "entry", id: newId(), kind, date: "", dateIs: kind === "lab" ? "sample" : "", title: "", labels: [], place: "", person: "", text: "", files: [], results: [], seen: {}, ...more });
/** The short way: the file first, then a title. how: "camera" | "files". The picker must open within the tap itself. */
const quick = (how) => editEntry(fresh("note", { quick: true }), null, { pick: how });
sections.add = { label: "Add", pane: () => ({ title: "Add a record", body: [
  !isComputer() && el("button", { type: "button", class: "main", onclick: () => quick("camera") }, "Take a picture"),
  el("button", { type: "button", class: isComputer() ? "main" : "second", onclick: () => quick("files") }, "Attach PDFs or photos"),
  el("button", { type: "button", class: "second", onclick: pasteRecord }, "Paste a record"),
  el("h2", {}, "Or type it in"),
  el("ul", { class: "rows" }, Object.entries(KINDS).map(([kind, name]) => el("li", {}, el("button", { type: "button", onclick: () => editEntry(fresh(kind, { date: kind === "note" || kind === "measure" ? today() : "" })) }, el("span", { class: "title" }, name), el("span", { class: "hint" }, HINTS[kind]))))),
  el("h2", {}, "Health summary"),
  el("ul", { class: "rows" }, Object.entries(HEALTH).map(([type, name]) => el("li", {}, el("button", { type: "button", onclick: () => editHealth({ form: "health", type, id: newId(), seen: {} }) }, el("span", { class: "title" }, name)))))] }) };

// ------------------------------------------------------------------ pieces
/** Does this row come from the document being checked now? Rows saved before were checked then. */
const toCheck = (d, x) => !!d.review && !!x.at && !(x.id in d.seen) && !isBlank(x);
const bind = (d, key, label, props = {}) => { const f = field(label, { autocomplete: "off", autocapitalize: "sentences", ...props, oninput: () => { d[key] = f.value; touch(); props.oninput?.(); } }); f.input.value = d[key] ?? ""; return f; };
const datalist = (id, values) => el("datalist", { id }, [...new Set(values)].map((v) => el("option", { value: v })));

function tagsField(d) {
  const known = labels(records()).map((l) => l.label), chosen = el("div", { class: "tags" }), more = el("div", { class: "chips tagged" });
  const add = field("Add a tag", { autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "done", hint: "Return or a comma adds it.", oninput: () => { d.tagText = add.value; touch(); }, onkeydown: (e) => {
    if (e.key === "Enter" && !add.value.trim()) return;   // moves on, like every other box
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); e.stopPropagation(); try { commit(); } catch (x) { say(x.message); } }
  } });
  add.input.value = d.tagText ?? "";
  const set = (list) => { d.labels = cleanLabels(list, known); draw(); touch(); };
  function commit() { if (add.value.trim()) { set([...d.labels, ...add.value.split(",")]); } add.input.value = ""; d.tagText = ""; }
  function draw() {
    chosen.replaceChildren(...d.labels.map((l) => el("button", { type: "button", class: "tag", "aria-label": `Remove ${l}`, onclick: () => { set(d.labels.filter((x) => x !== l)); add.input.focus(); } }, l, el("span", {}, " ✕"))));
    more.replaceChildren(...known.filter((l) => !d.labels.includes(l)).slice(0, SUGGESTED_TAGS).map((l) => el("button", { type: "button", class: "chip", onclick: () => { set([...d.labels, l]); add.input.focus(); } }, l)));
  }
  draw();
  return { node: el("fieldset", {}, el("legend", {}, "Tags"), chosen, add.node, more), commit, set };
}
/** For scans too large to attach. The tag comes and goes with the path; removed by hand, it stays away. */
function folderField(d, tags) {
  if (!mac && !d.folder) return null;
  let had = !!d.folder?.trim();
  const box = bind(d, "folder", "Folder on the Mac", { autocapitalize: "none", spellcheck: "false", hint: "For large scans that stay where they are, such as an MRI on a CD. The record keeps the path, not the files.", oninput: () => {
    const has = !!d.folder.trim(); if (has === had) return; had = has;
    tags.set(has ? [...d.labels, FOLDER_TAG] : d.labels.filter((l) => l !== FOLDER_TAG));
  } });
  const pick = async () => { try { const path = await mac.chooseFolder(d.folder || ""); if (path && isOpen(d)) { box.input.value = path; box.input.dispatchEvent(new Event("input", { bubbles: true })); } } catch { say("The folder couldn't be chosen."); } };
  return el("div", {}, box.node, mac && el("button", { type: "button", class: "second", onclick: pick }, "Choose a folder"));
}

/** What is being sent for each open form. It outlives the page, so leaving a form and coming back doesn't lose sight of a file. */
const uploads = new WeakMap();
function filesField(d) {
  const list = el("ul", { class: "rows" }), problems = el("div", { role: "alert" });
  if (!uploads.has(d)) {
    const lost = [...(d.pending || []).map((n) => `“${n}” wasn't added, because the app locked while it was being sent. Attach it again.`), ...(d.picking && !d.pending?.length ? ["The app locked while you were choosing files. Choose them again."] : [])];
    d.pending = []; d.picking = false; uploads.set(d, { sending: new Set(), problems: lost, draw: () => {}, reading: null });
  }
  const state = uploads.get(d), { sending } = state, reader = el("div", {}), bar = el("progress", { max: 1, value: state.bar?.value || 0, "aria-label": "Reading" }), had = new Set(d.results.map((x) => x.at?.file)), states = textStates(records()), unread = () => (scansItself() && ["lab", "measure", "note"].includes(d.kind) ? d.files.filter((f) => f.kind === "pdf" && [undefined, "text"].includes(states.get(f.id)) && !had.has(f.id) && !d.review?.files.includes(f.id)) : []);
  state.bar = bar;
  const apple = app.device === "iPhone" || app.device === "iPad";   // without HEIC in the list, iPhone hands over JPEG, which every browser can show
  const input = el("input", { type: "file", multiple: true, hidden: true, accept: `application/pdf,.pdf,image/jpeg,image/png${apple ? "" : ",image/heic,.heic"}`, oncancel: () => { d.picking = false; }, onchange: () => { const all = [...input.files]; input.value = ""; d.picking = false; if (isOpen(d)) send(all); } });
  // Straight to the camera. One picture at a time is all it gives, so they are numbered here.
  const camera = el("input", { type: "file", hidden: true, accept: "image/*", capture: "environment", oncancel: () => { d.picking = false; }, onchange: () => { const all = [...camera.files]; camera.value = ""; d.picking = false; if (isOpen(d)) send(all, (i) => `Picture ${d.files.length + sending.size + i + 1}.jpg`); } });
  const pick = (how) => { d.picking = true; touch(); (how === "camera" ? camera : input).click(); };
  const row = (name, text, more) => el("li", { class: "file" }, el("span", {}, el("span", { class: "title" }, name), el("span", { class: "hint" }, text)), more);
  state.draw = () => {
    list.replaceChildren(...d.files.map((f) => row(f.name, size(f.size), el("button", { type: "button", class: "plain", onclick: () => { const read = d.review?.files.includes(f.id); withoutFile(d, f.id); touch(); if (read) editEntry(d); else state.draw(); } }, "Remove", el("span", { class: "unseen" }, ` ${f.name}`)))), ...[...sending].map((s) => row(s.name, s.done ? `Sending, ${Math.floor(s.done * 100)}%` : "Waiting to send")));
    problems.replaceChildren(...state.problems.map((t) => el("p", { class: "error" }, t)));
    const n = unread().length;
    reader.replaceChildren(...(state.reading ? [el("p", { role: "status" }, "Reading the PDF…"), bar, el("button", { type: "button", class: "second", onclick: () => { state.reading.stop = true; state.reading = null; state.draw(); } }, "Stop")]
      : n && !sending.size ? [el("button", { type: "button", class: "second", onclick: read }, `Fill in values from the ${n > 1 ? "PDFs" : "PDF"}`), el("p", { class: "hint" }, "Optional. You check each value before it's saved. The PDF's words can be searched either way.")] : []));
  };
  /** Reads the values in every PDF not read yet. The form can be filled in meanwhile. */
  async function read() {
    const job = state.reading = { stop: false }, { turn } = guard, alive = () => !job.stop && turn === guard.turn && isOpen(d), files = unread();
    state.problems = []; bar.value = 0; state.draw();
    try {
      const reading = await readAll(files, (x) => { state.bar.value = x; }, alive);
      if (!alive()) return;
      state.reading = null;
      reading.pages = reading.pages.filter((q) => d.files.some((f) => f.id === q.file));   // one may have been taken out meanwhile
      if (reading.pages.length) { applyReading(d, reading); touch(); }
      app.keeper.saveDraft().catch(() => {});
      if (state.node.isConnected) editEntry(d); else state.draw();
    } catch (e) { if (e instanceof StopError || !alive()) return; state.reading = null; state.problems.push(e.message); state.draw(); }
  }
  async function send(files, called) {
    const jobs = files.map((f, i) => ({ name: called?.(i) || f.name, file: f, done: 0 })), waiting = () => { d.pending = [...sending].map((j) => j.name); };
    state.problems = []; for (const j of jobs) sending.add(j);
    waiting(); touch(); state.draw();
    for (const j of jobs) {   // one at a time: a phone has little memory
      try {
        const f = await app.keeper.attach({ name: j.name, bytes: new Uint8Array(await j.file.arrayBuffer()) }, (x) => { j.done = x; app.keeper.session.activity(); state.draw(); });
        if (!isOpen(d)) return;
        d.files = [...d.files, f]; sending.delete(j); waiting(); touch(); app.keeper.saveDraft().catch(() => {});
      } catch (e) { if (!isOpen(d)) return; state.problems.push(`${e.message}${/^“/.test(e.message) ? "" : ` “${j.name}” wasn't added.`}`); sending.delete(j); waiting(); touch(); }
      state.draw();
    }
    if (d.pasted && d.files.length && isOpen(d)) { if (state.node.isConnected) editEntry(d); comparePasted(d, () => document.querySelector(".notice")?.redraw?.()); }   // the original beside it
  }
  latest = { d, send };
  state.draw();
  return { sending, pick, busy: () => !!state.reading, node: state.node = el("fieldset", {}, el("legend", {}, "Files"), list, reader, problems, input, !isComputer() && camera, !isComputer() && el("button", { type: "button", class: "second", onclick: () => pick("camera") }, "Take a picture"), el("button", { type: "button", class: "second", onclick: () => pick("files") }, "Attach PDFs or photos"), el("p", { class: "hint" }, "Up to 100 MB each. They are encrypted before they leave this device.")) };
}

/** The files box on screen, for files dropped on the window. */
let latest = null;
export function dropFiles(files) {
  if (!files.length || document.querySelector("#app form [aria-busy]")) return;
  if (!isOpen()) editEntry(fresh("note", { quick: true }));
  if (latest && isOpen(latest.d)) latest.send(files);
}

/** Runs f now, or once the mouse button is up: redrawing under a click would swallow it. */
let pressed = false;
const whenReleased = (f) => (pressed ? addEventListener("click", f, { once: true, capture: false }) : f());
if (globalThis.document) { addEventListener("pointerdown", () => { pressed = true; }, true); for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { setTimeout(() => { pressed = false; }); }, true); }

/** The unit last used for this test at this lab. */
function usualUnit(testId, place) {
  const r = records(), at = plainName(place || ""), of = new Map(entries(r).filter((e) => e.kind === "lab" && plainName(e.place) === at).map((e) => [e.id, e.date]));
  return items(r, "result").filter((x) => x.test === testId && x.unit && of.has(x.entry)).sort((a, b) => (of.get(a.entry) < of.get(b.entry) ? 1 : -1))[0]?.unit || extras(r).tests.find((t) => t.id === testId)?.unit || "";
}

function resultsField(d) {
  const box = el("div", {}), extra = extras(records()), typed = items(records(), "result").map((x) => x.name);
  const names = datalist("test-names", [...typed, ...TESTS.flatMap((t) => [t.name, ...(t.names || [])]), ...extra.tests.flatMap((t) => [t.name, ...(t.names || [])])]);
  const again = el("div", {});
  if (!d.results.length || !isBlank(d.results.at(-1))) d.results.push(emptyRow());

  function row(x) {
    const status = el("div", { class: "status", "aria-live": "polite" }), n = () => d.results.indexOf(x) + 1;
    const input = (key, label, props = {}) => { const f = bind(x, key, label, { autocapitalize: "none", ...props, oninput: () => { changed(key); } }); f.input.addEventListener("change", () => whenReleased(() => check(true))); return f; };
    const name = input("name", "Test", { list: "test-names", autocapitalize: "sentences" }), value = input("raw", "Value", { inputmode: "decimal" }), unit = input("unit", "Unit"), range = input("range", "Range"), note = input("note", "Note");
    note.node.hidden = !x.note;
    // From a document: its picture, why it needs a look, and the user's tick.
    const tick = toCheck(d, x) && el("button", { type: "button", class: "second tick", onclick: () => { x.checked = !x.checked; mark(); touch(); } });
    const mark = () => { if (tick) { tick.setAttribute("aria-pressed", String(!!x.checked)); tick.textContent = x.checked ? "✓ Checked" : "Matches the original"; } progress(); };
    // The number keyboard has no letters or "<".
    const letters = el("button", { type: "button", class: "show touch-only", "aria-label": "Use letters for this value", onclick: () => { const on = value.input.inputMode === "decimal"; value.input.inputMode = on ? "text" : "decimal"; letters.textContent = on ? "123" : "abc"; value.input.focus(); } }, "abc");
    value.node.querySelector(".box").append(letters);

    const found = () => (x.name.trim() ? matchTest(x.name, x.unit, extra) : {});
    const test = () => (x.own ? null : (x.test && testById(x.test, extra)) || found().test || null);
    function changed(key) {
      if (key === "name") { delete x.test; delete x.own; delete x.choosing; }
      if (key === "raw") delete x.decimal;
      if (key === "unit") x.suggested = false;
      if (tick && key !== "note" && !x.checked) { x.checked = true; mark(); }   // typed by the user, so looked at
      const t = key === "name" && test();
      if (key === "name" && (!x.unit || x.suggested)) { const u = t ? usualUnit(t.id, d.place) : ""; if (u !== x.unit) { x.unit = unit.input.value = u; } x.suggested = !!u; }
      if (d.results.at(-1) === x && !isBlank(x)) { d.results.push(emptyRow()); box.append(row(d.results.at(-1))); numbers(); }
      node.querySelector(".row-ends").hidden = isBlank(x);
      check(false);
    }
    /** A test chosen or remembered for one unit may be wrong for another: "Neutrofili" in % and in 10^9/L are two tests. */
    function refit() {
      const t = x.test && testById(x.test, extra), f = t && found();
      if (t && x.unit.trim() && t.units && !(readUnit(x.unit) in t.units) && (f.options || (f.test && f.test.id !== t.id))) delete x.test;
    }
    let drawn = "";
    function check(full) {
      if (full) refit();
      const out = [], t = x.choosing ? null : test(), v = x.raw.trim() ? readValue(x.raw, { ...x, test: t?.id }) : null;
      if (x.name.trim() && !t) {
        const f = found(), options = f.options || (x.choosing && f.test ? [f.test] : []), rest = [...TESTS, ...extra.tests].filter((o) => !options.includes(o)).sort((a, b) => a.name.localeCompare(b.name));
        const c = choice("Which test is this?", [["", "Choose…"], ...options.map((o) => [o.id, `${o.name}${o.id === f.usual ? " (as last time)" : ""}`]), ["own", `Keep “${x.name.trim()}” as my own test`], ...(f.options && !x.choosing ? [] : rest.map((o) => [o.id, longName(o)]))], x.own ? "own" : "", (id) => { delete x.own; delete x.test; delete x.choosing; if (id === "own") x.own = true; else if (id) x.test = id; touch(); if (id && id !== "own" && !x.unit) { x.unit = unit.input.value = usualUnit(id, d.place); x.suggested = !!x.unit; } check(true); value.input.focus(); });
        if (x.own) out.push(el("p", { class: "hint" }, `Kept as your own test, “${x.name.trim()}”. `, el("button", { type: "button", class: "plain", onclick: () => { delete x.own; touch(); check(true); } }, "Change"))); else out.push(c.node);
      } else if (t) {
        const chosen = matchTest(x.name, x.unit, { tests: extra.tests }).test?.id !== t.id;   // not what the name says by itself
        if (chosen || plainName(t.name) !== plainName(x.name)) out.push(el("p", { class: "hint" }, t.name, chosen && [". ", el("button", { type: "button", class: "plain", onclick: () => { x.choosing = true; touch(); check(true); status.querySelector("select").focus(); } }, "Change")]));
      }
      if (d.review && x.at && x.unit.trim() && !isUnit(x.unit)) {
        const better = likelyUnit(x.unit);
        if (better) out.push(el("div", { class: "ask" }, p(`“${x.unit.trim()}” isn't a unit the app knows. Does the original say this?`), el("div", { class: "chips" }, el("button", { type: "button", class: "chip", onclick: () => { x.unit = unit.input.value = better; x.suggested = false; touch(); check(true); value.input.focus(); } }, better))));
        else if (!t) out.push(el("p", { class: "warn" }, `The app doesn't know the unit “${x.unit.trim()}”.`));
      }
      if (v?.kind === "ask") out.push(el("div", { class: "ask" }, el("p", {}, `How should “${x.raw.trim()}” be read?`), el("div", { class: "chips" }, v.options.map((o) => el("button", { type: "button", class: "chip", onclick: () => { x.decimal = [".", ","].find((s) => readValue(x.raw, { decimal: s }).number === o); touch(); check(true); unit.input.focus(); } }, String(o))))));
      else if (v?.kind === "number") { const y = read({ ...x, entry: "", test: t?.id || "" }, extra), sure = y.range && !y.value.sign; out.push(el("p", { class: "hint" }, `Read as ${y.value.sign}${y.value.number}${x.unit.trim() ? ` ${x.unit.trim()}` : ""}${y.flag ? `, ${FLAGS[y.flag].toLowerCase()}` : sure ? ", in range" : ""}`)); }
      else if (v) out.push(el("p", { class: "hint" }, "Kept as text."));
      if (full && v && v.kind !== "ask" && (t || x.own)) for (const w of warningsFor(x, t)) out.push(el("p", { class: w.info ? "hint" : "warn" }, w.text));
      const next = JSON.stringify([x.name, x.raw, x.unit, x.range, x.decimal, x.test, x.own, x.choosing, status.childElementCount && out.length, out.map((n) => n.textContent)]);
      if (next === drawn) return;   // the same again: leave the buttons where they are
      drawn = next; status.replaceChildren(...out);
    }
    const warningsFor = (x, t) => { let date = ""; try { date = d.date.trim() ? readDate(d.date, new Date()) : localDay(records().items[d.id]?.created || new Date()); } catch { /* said when saving */ } return checkResult(records(), { ...x, test: t?.id || `test:${plainName(x.name)}`, entry: d.id, date }); };
    const extraNote = el("button", { type: "button", class: "plain", onclick: () => { note.node.hidden = false; extraNote.hidden = true; note.input.focus(); } }, "Add a note");
    extraNote.hidden = !!x.note;
    const live = test() ? warningsFor(x, test()).map((w) => w.text) : [], said = tick ? (x.why || []).filter((w) => !live.includes(w) && !/^(Choose which|“.*two ways|The app doesn't know)/.test(w)) : [];
    const node = el("fieldset", { class: "result" }, el("legend", { class: "unseen" }), tick && el("div", { class: "strip", "data-row": x.id }), el("div", { class: "cells" }, name.node, value.node, unit.node, range.node), note.node, status, said.length > 0 && el("div", { class: "warn why" }, said.map((w) => p(w))), tick,
      el("div", { class: "row-ends" }, extraNote, el("button", { type: "button", class: "plain", onclick: () => { const i = d.results.indexOf(x); d.results.splice(i, 1); node.remove(); if (!d.results.length || !isBlank(d.results.at(-1))) { d.results.push(emptyRow()); box.append(row(d.results.at(-1))); } numbers(); progress(); touch(); (box.children[Math.min(i, box.children.length - 1)].querySelector("input")).focus(); } }, "Remove", el("span", { class: "unseen" }))));
    node.recheck = () => check(true); node.number = () => { node.querySelector("legend").textContent = `Result ${n()}`; node.querySelector(".row-ends > :last-child .unseen").textContent = ` result ${n()}`; };
    const ends = node.querySelector(".row-ends"); ends.hidden = isBlank(x);
    check(!isBlank(x)); if (tick) { mark(); node.addEventListener("focusin", () => d.review.look?.(x.at)); }
    node.mark = mark; node.sureOf = () => !!tick && !x.checked && x.clear && !!test() && !warningsFor(x, test()).some((w) => !w.info); node.row = x;
    return node;
  }
  const bulk = el("div", { class: "bulk" });
  /** How many rows are still to be checked; real text lets the clear ones be approved together. */
  function progress() {
    if (!d.review || !box.children.length) return;
    const nodes = [...box.children].filter((c) => c.sureOf), todo = d.results.filter((x) => toCheck(d, x) && !x.checked).length, easy = d.review.sure ? nodes.filter((c) => c.sureOf()) : [];
    bulk.replaceChildren(p(todo ? `${todo} of ${d.results.filter((x) => toCheck(d, x)).length} still to compare with the original.` : "Every row is checked."), easy.length > 0 && el("button", { type: "button", class: "second", onclick: () => { for (const c of easy) { c.row.checked = true; c.mark(); } touch(); } }, `Approve ${easy.length} clear ${easy.length === 1 ? "row" : "rows"}`) || "");
  }
  const left = el("div", {});
  function take(list) {
    const at = d.results.length - 1;
    for (const l of list) {
      const x = { ...emptyRow(), ...rowOfLine(l), id: unused(`${d.id}-${l.id}`, d), origin: d.review.sure ? "pdf" : "tesseract" }, picture = left.querySelector(`[data-row="${l.id}"]`)?.firstChild;
      d.results.splice(-1, 0, x); box.insertBefore(row(x), box.lastChild); if (picture) box.querySelector(`[data-row="${x.id}"]`).append(picture);
    }
    d.review.left = d.review.left.filter((l) => !list.includes(l)); numbers(); drawLeft(); progress(); touch(); box.children[at].querySelector("input").focus();
  }
  function drawLeft() {
    const all = d.review?.left || [], likely = all.filter((l) => l.parts), button = (label, go, cls = "plain") => el("button", { type: "button", class: cls, onclick: go }, label), drop = (list) => { d.review.left = d.review.left.filter((l) => !list.includes(l)); drawLeft(); touch(); };
    left.replaceChildren(...(all.length ? [el("h2", {}, "Not understood"), all.length > 1 && el("div", { class: "pair" }, likely.length > 1 && button(`Add all ${likely.length} that may be results`, () => take(likely), "second"), button("None of these are results", () => drop(all))),
      ...[...likely, ...all.filter((l) => !l.parts)].map((l) => el("div", { class: "result" }, el("div", { class: "strip", "data-row": l.id }), p(l.text), el("div", { class: "row-ends" }, button("Add as a row", () => take([l])), button("Not a result", () => drop([l])))))].filter(Boolean) : []));
  }
  const numbers = () => { for (const c of box.children) c.number(); again.hidden = d.results.some((x) => !isBlank(x)); };
  const last = entries(records()).filter((e) => e.kind === d.kind && e.id !== d.id && !e.conflictOf && resultsOf(records(), e.id).length).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (last.length) again.append(el("button", { type: "button", class: "second", onclick: () => {
    const from = last.find((e) => d.place && plainName(e.place) === plainName(d.place)) || last[0], own = (x) => x.test.startsWith("test:");
    d.results = [...resultsOf(records(), from.id).filter((x) => !x.conflictOf).map((x) => ({ ...emptyRow(), name: x.name, unit: x.unit, test: x.test, ...(own(x) && !testById(x.test, extra) ? { own: true } : {}) })), emptyRow()];
    box.replaceChildren(...d.results.map(row)); numbers(); touch(); box.querySelectorAll(".result input")[1].focus();
  } }, "Same tests as last time"));
  box.replaceChildren(...d.results.map(row)); numbers(); drawLeft(); progress();
  return { node: el("fieldset", {}, el("legend", {}, "Results"), names, bulk, again, box, left, el("p", { class: "hint" }, "Type everything as it is on the report. Return moves to the next box.")), recheck: () => { for (const c of box.children) c.recheck(); } };
}

/** Return moves to the next box, and from the last one to Save. */
function moveOnReturn(f) {
  f.addEventListener("keydown", (e) => {
    if (e.repeat && e.key === "Enter" && e.target.tagName === "INPUT") return e.preventDefault();
    if (e.key !== "Enter" || e.target.tagName !== "INPUT" || e.isComposing) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) return f.requestSubmit();
    const all = [...f.querySelectorAll("input:not([type=file]):not([hidden]), textarea")].filter((x) => x.offsetParent), i = all.indexOf(e.target), results = [...f.querySelectorAll(".result")].at(-1);
    if (results && e.target === results.querySelector("input") && !e.target.value) return f.querySelector(".main").focus();   // an empty last row: done
    (all[i + 1] || f.querySelector(".main")).focus();
  });
  return f;
}

function leave(draw) {
  const go = async () => { await finish(); return returnTo; };
  if (!isDirty()) { forget(); return returnTo(); }
  formPage("Leave without saving?", [p("What you typed isn't saved yet."), el("button", { type: "button", class: "main", onclick: () => draw("Not saved yet.") }, "Keep writing"), action("Discard changes", go, "danger")]);
}

/** Saves, then shows next(). Nothing can be typed meanwhile, and a save that ends after locking leaves the draft alone. */
async function save(d, fields, work, next) {
  const sheet = fields.closest(".sheet"), at = document.activeElement;
  sheet.inert = true;
  const versions = () => Object.values(records()?.items || {}).filter((i) => i.conflictOf).length, before = versions();
  try {
    await app.keeper.save(work);
    if (!isOpen(d)) return;
    const more = versions() > before;
    await finish(); findText();
    say(more ? "This was changed on another device too, so both versions were kept." : app.keeper.unsent ? "Saved on this device. It will be sent when OneDrive can be reached." : "Saved.");
    return next;
  } finally { sheet.inert = false; if (sheet.isConnected) at?.focus?.({ preventScroll: true }); }
}

// ------------------------------------------------------------------ a record
export function editEntry(d, message, { pick = "", changed = false, typed = false } = {}) {
  if (!app.keeper.unlocked) return;
  const exists = !!entryById(records(), d.id), again = changed || (isOpen(d) && isDirty()), kind = KINDS[d.kind] ? d.kind : "note", known = places(records()), warnings = el("div", { class: "warnings", role: "alert" });
  d.form = "entry";
  let accepted = "", since = 0, f = null, said = null;
  const button = () => f.querySelector(":scope > .main");
  begin(d, { changed: !!message || again, touched: () => { said?.redraw(); if (accepted) { accepted = ""; warnings.replaceChildren(); button().textContent = "Save"; } } });
  const hasResults = d.values || (!d.quick && ["lab", "measure", "eye"].includes(kind)) || d.results.some((x) => !isBlank(x)), results = hasResults && (kind === "eye" && fitsEyes(d.results) ? eyesField(d, touch) : resultsField(d)), tags = tagsField(d), folder = folderField(d, tags), files = filesField(d), first = d.quick || ["lab", "eye", "scan", "letter", "visit", ...TOPICS].includes(kind);   // a document usually comes first there
  const date = bind(d, "date", "Date", { hint: "Day first: 3/2/2024. A month (2/2024) or a year is fine too. Without one, the day you add it is used.", placeholder: "", autocapitalize: "none" });
  date.input.addEventListener("change", () => results?.recheck?.());
  const place = PLACE[kind] === null && !d.place ? null : bind(d, "place", PLACE[kind] || "Place", { list: "places" }), person = PERSON[kind] || d.person ? bind(d, "person", PERSON[kind] || "Doctor") : null;
  const text = bind(d, "text", kind === "note" && !d.quick ? "Note" : "Notes", { type: "textarea", rows: kind === "note" && !d.quick ? "8" : "3", autocorrect: "on", spellcheck: "true", ...(kind === "note" && !d.quick && !exists ? { autofocus: true } : {}) });
  const title = bind(d, "title", kind === "vaccination" ? "Vaccine" : "Title", { hint: kind === "vaccination" ? null : "Optional. Without one, the app makes one from what you type." });
  const type = typesField(d, (main, k) => { touch(); if (main) { editEntry(d, null, { typed: true }); document.querySelector(`.types [data-key="${k}"]`)?.focus(); } }, { unfolded: typed }), beside = d.pasted && !d.review && d.files.length > 0, wide = (d.review || beside) && roomy(), whole = (d.review || beside) && el("div", {});
  if (d.pasted) said = pastedNotice(d);
  const fields = el("div", {}, datalist("places", known), said, d.review && reviewNotice(d), d.review && !wide && el("details", { ontoggle: (e) => { if (e.target.open) pages.show(); } }, el("summary", {}, "Show the whole document"), whole), !d.quick && type, first && [files.node, folder], kind === "note" && !d.quick ? [title.node, text.node, date.node] : [title.node, date.node,
    kind === "lab" && choice("This is the date of", [["sample", "The sample"], ["report", "The report"]], d.dateIs || "sample", (v) => { d.dateIs = v; touch(); }).node], d.quick && type, place?.node, person?.node, results?.node || ((d.quick || exists || TOPICS.includes(kind)) && el("button", { type: "button", class: "second", onclick: () => { d.values = true; touch(); editEntry(d); document.querySelector(".result input, .eyes input")?.focus(); } }, "Type in values")), (kind !== "note" || d.quick) && text.node, !first && [files.node, folder], tags.node);
  f = moveOnReturn(form("Save", async () => {
    tags.commit(); results?.recheck?.();
    if (files.sending.size) throw new Error("A file is still being sent. Wait until it's done.");
    if (files.busy()) throw new Error("The document is still being read. Wait until it's done, or stop reading.");
    const unchecked = d.results.filter((x) => toCheck(d, x) && !x.checked);
    if (unchecked.length) { f.querySelector(`.strip[data-row="${unchecked[0].id}"]`)?.scrollIntoView({ block: "center" }); throw new Error(`Check every row against the original first. ${unchecked.length} to go.`); }
    if (kind === "note" && !d.text.trim() && !d.title.trim() && !d.files.length && !d.folder?.trim()) throw new Error("Write something first.");
    if (kind === "vaccination" && !d.title.trim()) throw new Error("Which vaccine was it?");
    const now = records(), trial = structuredClone(now), draft = { ...d, results: d.results.filter((x) => !isBlank(x)) };
    if ((kind === "lab" || kind === "eye") && !draft.results.length && !d.files.length && !d.folder?.trim() && !d.text.trim()) throw new Error("Add at least one result, a file or a note.");
    saveEntry(trial, draft, d.seen);
    const e = trial.items[d.id], odd = resultsOf(trial, d.id).filter((x) => x.changed !== now.items[x.id]?.changed && !x.conflictOf).flatMap((x) => checkResult(now, { ...x, date: e.date }).filter((w) => !w.info).map((w) => `${x.name}, ${x.raw}${x.unit ? ` ${x.unit}` : ""}: ${w.text}`)), key = JSON.stringify(odd);
    if (odd.length && accepted === key && Date.now() - since < 700) return;   // too soon to have been read
    if (odd.length && accepted !== key) {
      accepted = key; since = Date.now(); warnings.replaceChildren(p("Compare with the report before saving:"), el("ul", {}, odd.map((t) => el("li", {}, t)))); button().textContent = "Save anyway"; return;
    }
    return save(d, fields, (r) => { saveChecked(r, draft); }, () => { returnTo({ drop: !!d.from }); if (!exists || !document.querySelector(".facts")) openEntry(d.id); });
  }, fields, warnings));
  formPage(!exists && d.quick ? "New record" : `${exists ? "Edit" : "New"} ${KINDS[kind].toLowerCase()}${TOPICS.includes(kind) ? " record" : ""}`, [message && p(message), f, back("Cancel", () => leave((m) => editEntry(d, m)))], wide ? whole : null);
  if (pick) files.pick(pick);
  if (beside && wide) { const closing = showOriginals(d, whole); whileShown(whole, () => closing.then((close) => close?.())); }
  if (!d.review) return;
  const pages = original(d, f, whole);
  Object.defineProperty(d.review, "look", { configurable: true, enumerable: false, value: (at) => { const side = wide && whole.closest(".side"), n = whole.querySelectorAll("canvas, img")[d.review.pages.indexOf(`${at.file}:${at.page}`)]; if (side && n && !d.review.turns[`${at.file}:${at.page}`]) side.scrollTop = n.offsetTop + at.y * n.clientHeight - side.clientHeight / 3; } });
  if (wide) pages.show();
}

/** What was found out about the document as a whole. */
function reviewNotice(d) {
  const v = d.review, names = v.names || [], before = records().items.patients?.value || [], strange = names.some((n) => !before.some((x) => samePerson(x, n)));
  return el("div", { class: "notice" }, p(v.sure ? "Read from the PDF's own text. Compare it with the original before saving." : "Read from a picture, so a digit can be wrong even where it looks right. Compare each row with its picture, and check the date and the lab too."),
    names.length ? p(`Name on the document: ${names.join(", ")}.`, before.length > 0 && strange ? el("strong", {}, " This isn't the name on earlier reports. Is it someone else's?") : before.length > 1 && el("strong", {}, ` Reports with different names are saved here (${before.join(", ")}). Check that this one belongs here.`)) : p("No name was found on it. Check whose report this is."),
    v.picture && p("Part of the document is a picture, and the app didn't read that part. Check that no result is missing."),
    !d.date.trim() && p("No certain date was found. Type it, or leave it empty to use the day the record was added."), v.there > 0 && p(`${v.there} ${v.there === 1 ? "result is" : "results are"} already in this record and left out here.`));
}
function saveChecked(r, draft) {
  const v = draft.review;
  if (draft.from) settle(r, draft); else saveEntry(r, draft, draft.seen);
  rememberPatients(r, v?.names);
}

// ------------------------------------------------------------------ allergies, medications, conditions
export function editHealth(d, message) {
  if (!app.keeper.unlocked) return;
  const exists = d.id in d.seen, one = HEALTH[d.type].toLowerCase(), more = { allergy: [["reaction", "Reaction"]], medication: [["dose", "Dose"], ["how", "How it's taken"], ["since", "Since"], ["until", "Until"]], condition: [["since", "Since"], ["until", "Until"]] }[d.type];
  d.form = "health"; begin(d, { changed: !!message });
  const hint = { since: "A year is enough: 2010.", until: "Leave it empty if it's still going on.", dose: "For example 1000 IU" };
  const fields = el("div", {}, bind(d, "name", "Name", { autofocus: !exists }).node, more.map(([k, l]) => bind(d, k, l, { hint: hint[k] }).node), bind(d, "text", "Notes", { type: "textarea", rows: "3", autocorrect: "on", spellcheck: "true" }).node);
  const list = () => { returnTo(); if (document.querySelector("h1").textContent !== PLURAL[d.type]) visit(() => healthPage(d.type)); };
  const f = moveOnReturn(form("Save", () => save(d, fields, (r) => { saveHealth(r, d, d.seen); }, list), fields));
  formPage(exists ? `Edit ${one}` : `New ${one}`, [message && p(message), f, back("Cancel", () => leave((m) => editHealth(d, m))),
    exists && sure("Delete", `This deletes it on all your devices.${d.type === "allergy" ? "" : " If it has ended, fill in “Until” instead: it then moves to the past list."}`, () => save(d, fields, (r) => { deleteHealth(r, d.id, d.seen); }, list))]);
}
