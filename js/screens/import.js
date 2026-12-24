// Settings, in the Mac app: bringing in notes from OneNote. Choose sections, look through the notes, import, and take a batch back.
import { el, p, field, action, sure, say, count, guard } from "../ui.js";
import { showDate } from "../values.js";
import { labels, localDay } from "../entries.js";
import { fileKind } from "../files.js";
import { oneNote, NotesError } from "../onenote.js";
import { keyOf, dayOf, addNote, imported, batches, undoImport } from "../importing.js";
import { app, records, page, back, sections } from "./frame.js";
import { findText } from "./texts.js";

const FIRST = 10, ENDINGS = { pdf: "pdf", "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic" };
let mac = null, books = null, book = null, chosen = new Set(), tags = new Map(), run = null, fields = 0;
export const startImport = (m) => { mac = m; };
export const canImport = () => !!mac;
/** After locking, nothing about the notes may stay here. */
const forget = () => { books = book = null; chosen = new Set(); tags = new Map(); run = null; };
sections.imports = { label: "", pane: () => ({ title: "Import notes", body: [] }), reset: forget };
const show = (title, body) => page(title, body, "settings");
const tick = (label, hint, on, change) => { const id = `t${++fields}`; return el("li", {}, el("input", { type: "checkbox", id, checked: on, onchange: (e) => change(e.target.checked) }), el("label", { for: id }, el("span", { class: "title" }, label), hint && el("span", { class: "hint" }, hint))); };
/** Sentences for the user; a lost sign-in leads back to the start. */
const told = (e) => { if (e.code === "signin") mac.notes.forget(); return e; };
const reader = (more) => oneNote({ halt: () => !app.keeper.unlocked, ...more });

// ------------------------------------------------------------------ the start
export async function importPage() {
  if (run) return run.busy ? progress() : result();
  const { shown } = guard, ready = await mac.notes.ready();
  if (shown !== guard.shown || !app.keeper.unlocked) return;
  const past = batches(records());
  show("Import notes", [p("Copies notes from OneNote into your records, with their pictures and PDFs. Nothing in OneNote is changed."),
    ready ? action("Choose a notebook", async () => { await load(); return booksPage; }, "main")
      : [action("Sign in to OneNote", async () => { await mac.notes.signIn(); await load(); return booksPage; }, "main"), el("p", { class: "hint" }, "Microsoft will ask you to let the app read your notebooks. It's used only for importing, and the app forgets it when you finish or quit.")],
    ready && action("Finish", finish, "second"),
    past.length > 0 && [el("h2", {}, "Earlier imports"), el("ul", { class: "rows" }, past.map((b) => el("li", {}, el("button", { type: "button", onclick: () => batchPage(b) }, el("span", { class: "title" }, `${b.source}, ${showDate(localDay(b.at))}`), el("span", { class: "hint" }, count(b.entries.length, "note"))))))],
    back("Back", () => app.settings())]);
}
async function load() { try { books ??= await reader().notebooks(); } catch (e) { throw told(e); } }
async function finish() { await mac.notes.forget(); forget(); return () => app.settings(); }

function batchPage(b) {
  show(`${b.source}, ${showDate(localDay(b.at))}`, [p(`${count(b.entries.length, "note")} from this import ${b.entries.length === 1 ? "is" : "are"} in your records.`),
    sure("Undo this import", "This removes them from your records on all your devices, except the ones you've changed or added values to. The notes stay in OneNote.", async () => {
      let r; await app.keeper.save((x) => { r = undoImport(x, b.id); });
      say(`${count(r.removed, "record")} removed.${r.kept ? ` ${r.kept} stayed, because you had changed ${r.kept === 1 ? "it" : "them"}.` : ""}`); return importPage; }), back("Back", importPage)]);
}

// ------------------------------------------------------------------ choosing
function booksPage() {
  show("Choose a notebook", [books.length ? p("Only the one you choose is looked at.") : p("There are no notebooks in this OneNote account."),
    books.map((b) => action(b.name, async () => { try { b.sections ??= await reader().sections(b.id); } catch (e) { throw told(e); } if (book !== b) chosen = new Set(); return () => { book = b; sectionsPage(); }; }, "second")), back("Back", importPage)]);
}
function sectionsPage() {
  const any = book.sections.length > 0;
  show(book.name, [any ? p("Tick the sections with medical notes. Only those are looked at.") : p("There are no sections in this notebook."),
    el("ul", { class: "ticks" }, book.sections.map((s) => tick(s.name, s.group, chosen.has(s.id), (on) => { chosen[on ? "add" : "delete"](s.id); }))),
    any && action("Show the notes", async () => { if (!chosen.size) throw new Error("Tick at least one section."); const found = await find(); return () => notesPage(found); }, "main"), back("Back", booksPage)]);
}
/** The notes in the chosen sections, newest first. */
async function find() {
  const from = book.sections.filter((s) => chosen.has(s.id)), list = [], shut = []; let here = 0;
  for (const s of from) {
    let pages;
    try { pages = await reader().pages(s.id); } catch (e) { if (e.status === 403 || e.code === "missing") { shut.push(s.name); continue; } throw told(e); }
    if (!pages.length) { shut.push(s.name); continue; }   // a locked one may look empty
    for (const x of pages) { const key = await keyOf(x.id); if (!app.keeper.unlocked) throw new NotesError("stopped"); if (imported(records(), key)) here++; else list.push({ ...x, key, section: s.id, day: dayOf(x.title, x.created) }); }
    if (!tags.has(s.id)) tags.set(s.id, s.name.slice(0, 40));
  }
  list.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  // The first time, only a few, to see how they turn out.
  const few = list.length > FIRST && !batches(records()).length; list.forEach((n, i) => { n.on = !few || i < FIRST; });
  return { list, here, shut, few, from };
}
function notesPage({ list, here, shut, few, from }) {
  const go = el("button", { type: "button", class: "main", onclick: () => begin(list.filter((n) => n.on)) }), draw = () => { const n = list.filter((x) => x.on).length; go.textContent = `Import ${count(n, "note")}`; go.disabled = !n; };
  const all = (on) => { for (const n of list) n.on = on; for (const b of rows.querySelectorAll("input")) b.checked = on; draw(); };
  const rows = el("ul", { class: "ticks" }, list.map((n) => tick(n.title || "Untitled", [showDate(n.day), from.length > 1 && from.find((s) => s.id === n.section).name].filter(Boolean).join(", "), n.on, (on) => { n.on = on; draw(); }))); draw();
  show("Choose notes", [few && p(`The ${FIRST} newest are ticked, so you can see how they turn out before importing the rest.`), here > 0 && p(`${here} ${here === 1 ? "is" : "are"} already here and not listed.`), shut.length > 0 && el("div", { class: "notice" }, p(`No notes could be read in: ${shut.join(", ")}.`), p("OneNote doesn't let other apps read a section that has a password. To import it, open OneNote on the Mac, unlock the section, Control-click its tab and choose Password Protection, Remove Password. Give OneNote a few minutes to sync, then try again. You can set the password again after importing."),
      action("Try again", async () => { const found = await find(); return () => notesPage(found); }, "second")),
    list.length ? [from.map((s) => { if (!list.some((n) => n.section === s.id)) return null; const f = field(from.length > 1 ? `Tag for the notes from “${s.name}”` : "Tag for these notes", { hint: "Leave it empty for no tag.", maxlength: 40, oninput: () => tags.set(s.id, f.value) }); f.input.value = tags.get(s.id); return f.node; }),
      el("div", { class: "pair" }, el("button", { type: "button", class: "plain", onclick: () => all(true) }, "Tick all"), el("button", { type: "button", class: "plain", onclick: () => all(false) }, "Untick all")), rows, go] : !shut.length && p("There's nothing left to import here."), back("Back", sectionsPage)]);
}

// ------------------------------------------------------------------ importing
const hex = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
function begin(list) { run = { batch: hex(), list, at: 0, done: 0, failed: [], left: [], ink: [], busy: false, why: "" }; work(run); }
async function work(me) {
  const alive = () => run === me && app.keeper.unlocked, notes = reader({ halt: () => !alive() || me.stop, onWait: (on) => { me.waiting = on; me.draw?.(); } });
  Object.assign(me, { busy: true, stop: false, why: "" }); progress();
  while (alive() && !me.stop && me.at < me.list.length) {
    me.draw?.(); app.keeper.session.activity();
    const n = me.list[me.at];
    try { await one(me, n, notes, alive); if (!alive()) return; me.done++; }
    catch (e) {
      if (!alive()) return;
      if (e.name !== "NotesError" || (e.code !== "missing" && e.status !== 403)) { me.why = e.code === "stopped" ? "" : told(e).message; me.stop = true; break; }
      me.failed.push(n.title || "Untitled");
    }
    me.at++;
  }
  if (!alive()) return;
  me.busy = false; if (me.done) findText();
  if (me.node?.isConnected) result(); else say(`${count(me.done, "note")} imported.`);
}
/** One note, whole or not at all. */
async function one(me, n, notes, alive) {
  const { text, files: found, ink } = await notes.content(n.id), files = [], left = [];
  for (const f of found) {
    if (!alive()) return;
    const bytes = await notes.file(f.url), ending = ENDINGS[fileKind(bytes)], name = ending && !/\.\w{2,5}$/.test(f.name) ? `${f.name}.${ending}` : f.name;
    try { if (!alive()) return; files.push(await app.keeper.attach({ name, bytes })); }
    catch (e) { if (e.name !== "FileError") throw e; left.push(name); }
    finally { bytes.fill(0); }
  }
  if (!alive()) return;
  const missing = [...left, ...(ink ? ["handwriting"] : [])], tag = (tags.get(n.section) || "").trim();
  await app.keeper.save((r) => {
    const known = labels(r).find((l) => l.label.toLocaleLowerCase() === tag.toLocaleLowerCase())?.label;
    addNote(r, { key: n.key, batch: me.batch, source: "OneNote", title: n.title, created: n.created, text: [text, missing.length && `Not imported: ${missing.join(", ")}`].filter(Boolean).join("\n\n"), files, labels: tag ? [known || tag] : [] });
  });
  for (const name of left) me.left.push(`${name}, in “${n.title || "Untitled"}”`);
  if (ink) me.ink.push(n.title || "Untitled");
}
function progress() {
  const me = run, line = el("p", { role: "status" }), stop = el("button", { type: "button", class: "second", onclick: () => { me.stop = true; me.draw(); } }, "Stop");
  me.draw = () => { line.textContent = me.stop ? "Stopping after this note…" : me.waiting ? "OneNote has asked the app to wait a little. It goes on by itself." : `Importing ${me.at + 1} of ${me.list.length}`; stop.disabled = !!me.stop; };
  me.node = el("div", {}, line, p("Keep this window in front. If the app locks, the import stops, and you can go on after unlocking."), stop); me.draw(); show("Importing", me.node);
}
const listed = (title, why, names) => names.length > 0 && [el("h2", {}, title), p(why), el("ul", {}, names.map((n) => el("li", {}, n)))];
function result() {
  const me = run, rest = me.list.length - me.at;
  show(rest ? "Import stopped" : "Import finished", [p(`${count(me.done, "note")} imported.${rest ? ` ${rest} still to go.` : ""}`), me.why && el("p", { class: "error", role: "alert" }, me.why),
    listed("Notes that couldn't be read", "Nothing of these was saved. They're offered again next time.", me.failed), listed("Files left out", "The app keeps PDFs, JPG, PNG and HEIC pictures. The records say which file is missing.", me.left), listed("Notes with handwriting", "OneNote doesn't pass handwriting on. Print these pages to PDF in OneNote and add the PDF to the record.", me.ink),
    rest > 0 && action("Go on", () => goOn(me), "main"), action("Import more", async () => { run = null; await load(); return book ? sectionsPage : booksPage; }, rest ? "second" : "main"), action("Finish", finish, "second")]);
}
async function goOn(me) {
  if (!await mac.notes.ready()) await mac.notes.signIn();
  if (run === me && !me.busy && app.keeper.unlocked) work(me);
}
