// Moving between pages: two lists and Add, what is open on top of them, and the way back.
import { el, p, show, guard } from "../ui.js";

/** Filled in by app.js: keeper, device, notices(), trouble(), settings(). */
export const app = {};
/** name -> { label, pane() }. Each screen file adds its own. */
export const sections = {};
const PLACES = ["overview", "timeline", "add"];
let section = "overview", trail = [], live = false, seen = "", fromSide = false, drawn = -1;

export const records = () => app.keeper.records;
export const roomy = () => matchMedia("(min-width: 56.25rem)").matches;
/** The list beside the page, as this device keeps it: { hidden, width }; width 0 is the usual one. */
const list = { hidden: false, width: 0 };
/** Is the list beside the open record? */
export const isWide = () => roomy() && !list.hidden;
const LEAST = 224, STEP = 16;
const setWidth = (n) => { list.width = n && Math.round(Math.max(LEAST, Math.min(n, innerWidth * 0.6))); document.documentElement.style.setProperty("--side", list.width ? `${list.width}px` : "clamp(20rem, 30vw, 32rem)"); };
const keepList = () => app.local?.set("side", { ...list }).catch(() => {});
export async function startList(local) { app.local = local; const was = await local.get("side").catch(() => null); if (was) { list.hidden = !!was.hidden; setWidth(Number(was.width) || 0); } }
/** Without the list, a list is a page of its own again, as on the iPhone, and the open record has the whole window. */
export function toggleList() {
  if (!live || drawn !== guard.shown || !roomy() || section === "add") return;
  const top = spot(), first = !list.hidden && !trail.length && sections[section].pane().first;
  if (first) trail.push({ draw: first });
  list.hidden = !list.hidden; keepList(); paint({ top, quiet: true });
}
/** The line between list and page: drag it, or use the arrow keys; a double-click puts it back. */
function divider() {
  const width = () => document.querySelector(".side").getBoundingClientRect().width;
  const node = el("div", { class: "divider", role: "separator", tabindex: "0", "aria-orientation": "vertical", "aria-label": "Width of the list", ondblclick: () => { setWidth(0); keepList(); } });
  node.addEventListener("pointerdown", (e) => {
    const from = e.clientX, was = width(); node.setPointerCapture(e.pointerId); e.preventDefault(); node.focus(); let moved = false;
    const move = (x) => { moved = true; setWidth(was + x.clientX - from); }, end = () => { node.removeEventListener("pointermove", move); if (moved) keepList(); };
    node.addEventListener("pointermove", move); node.addEventListener("lostpointercapture", end, { once: true });
  });
  node.addEventListener("keydown", (e) => { const by = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key]; if (by) { e.preventDefault(); setWidth(width() + by); keepList(); } });
  return node;
}
/** How far down the open page is. Beside a list, the page scrolls on its own. */
const spot = () => document.querySelector(".wide .sheet")?.scrollTop ?? scrollY;
export const search = () => { visit(sections.search.pane); };
export const back = (label, go) => el("button", { type: "button", class: "plain", onclick: go }, label);
export const tabs = () => PLACES.map((name) => ({ label: sections[name].label, icon: name, current: live && section === name, go: () => goTo(name) }));
export const tools = (at = "") => [...(live && roomy() && section !== "add" && at !== "settings" ? [{ label: list.hidden ? "Show list" : "Hide list", icon: "side", go: toggleList }] : []), { label: "Search", icon: "search", current: at === "search", go: search }, { label: "Settings", icon: "settings", current: at === "settings", go: () => app.settings() }];
/** A page outside the lists, such as Settings. */
export const page = (title, body, at = "") => { live = false; show({ title, tabs: tabs(), tools: tools(at), body }); };
/** A form: no tabs, so nothing typed is left by accident. */
export const formPage = (title, body, side = null) => { live = false; show({ title, body, side }); };

const state = () => { const { keeper: k } = app; return JSON.stringify([k.records?.revision, k.records?.tags?.at(-1), k.unsent, k.problem, k.source, k.vault?.previous.length, k.resetProblem, !!k.archived, !!k.store?.backupProblem, k.trouble?.code]); };

let opened = [];
/** Marks the row of the open page in the list beside it, or of the page it was opened from. Also after the list was filtered. */
export function markOpen() {
  const rows = [...document.querySelectorAll(".side [data-of]")], id = opened.findLast((x) => rows.some((b) => b.dataset.of === x));
  for (const b of rows) if (b.dataset.of === id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
}

function paint({ top = 0, quiet = false } = {}) {
  if (!app.keeper.unlocked) return;
  if (app.keeper.trouble) return app.trouble();
  live = true; seen = state();
  const at = trail.at(-1), wide = isWide() && section !== "add", old = document.querySelector(".side"), sideTop = old?.dataset.of === section ? old.scrollTop : 0;
  const shown = !at || wide ? sections[section].pane() : null, open = at ? at.draw() : null;
  const backTo = at && (!wide || trail.length > 1) && back("Back", goBack);
  const own = open || (wide ? shown.first?.() || { title: shown.title, body: p("Choose something from the list to see it here.") } : shown);
  show({ title: own.title, tabs: tabs(), tools: tools(open?.at), top, quiet, up: backTo, body: own.body, full: !wide && !!at && roomy() && section !== "add", divider: wide ? divider() : null, side: wide ? el("div", { onclick: () => { fromSide = false; } }, shown.body) : null });
  drawn = guard.shown; if (at) at.of = open.of; opened = [...trail.map((x) => x.of), own.of].filter(Boolean); markOpen();
  const side = document.querySelector(".side");
  if (side) { side.dataset.of = section; side.scrollTop = sideTop; side.addEventListener("click", () => { fromSide = true; }, true); }
}

export function goTo(name) { section = name; trail = []; paint(); }
/** Opens a page on top. draw() -> { title, body }. From the list at the side, it replaces the open one. */
export function visit(draw) {
  if (fromSide) trail = [];
  else if (!trail.length && isWide() && live) { const { first } = sections[section].pane(); if (first) trail.push({ draw: first }); }   // so there's a way back to it
  fromSide = false;
  if (trail.length) trail.at(-1).top = spot(); else listTop[section] = spot();
  trail.push({ draw }); paint();
}
const listTop = {};
export function goBack() { trail.pop(); paint({ top: trail.length ? trail.at(-1).top : isWide() ? 0 : listTop[section] }); }
/** Back to the pages, after a form or Settings. drop: the page on top is about something that has gone. */
export function returnTo({ drop = false } = {}) { if (drop) trail.pop(); paint({ top: trail.length ? trail.at(-1).top || 0 : (!isWide() && listTop[section]) || 0 }); }
/** Shows changes that came from elsewhere, unless the user is typing, nothing is different, or another screen (Settings) is open. */
export function refresh({ force = false } = {}) {
  if (!live || drawn !== guard.shown || !app.keeper.unlocked || (!force && seen === state())) return;
  if (document.activeElement?.closest?.("#app input, #app select") || trail.at(-1)?.draw.still) return;
  paint({ top: spot(), quiet: true });
}
/** After locking nothing about the records may stay in memory here either. */
export function reset() { section = "overview"; trail = []; opened = []; live = false; seen = ""; fromSide = false; for (const k of Object.keys(listTop)) delete listTop[k]; for (const s of Object.values(sections)) s.reset?.(); }
/** Runs a change, then draws the page again in place. */
export async function change(work) { const { turn, shown } = guard; await app.keeper.save(work); if (turn !== guard.turn) return; if (shown !== guard.shown) refresh(); else paint({ top: spot(), quiet: true }); }
