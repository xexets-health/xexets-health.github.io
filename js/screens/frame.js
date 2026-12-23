// Moving between pages: three lists and Add, what is open on top of them, and the way back.
import { el, p, show, guard } from "../ui.js";

/** Filled in by app.js: keeper, device, notices(), trouble(), settings(). */
export const app = {};
/** name -> { label, pane() }. Each screen file adds its own. */
export const sections = {};
const PLACES = ["overview", "timeline", "add", "tests"];
let section = "overview", trail = [], live = false, seen = "", fromSide = false, drawn = -1;

export const records = () => app.keeper.records;
export const isWide = () => matchMedia("(min-width: 56.25rem)").matches;
/** How far down the open page is. Beside a list, the page scrolls on its own. */
const spot = () => document.querySelector(".wide .sheet")?.scrollTop ?? scrollY;
export const back = (label, go) => el("button", { type: "button", class: "plain", onclick: go }, label);
export const tabs = () => PLACES.map((name) => ({ label: sections[name].label, icon: name, current: live && section === name, go: () => goTo(name) }));
export const tools = (at = "") => [{ label: "Search", icon: "search", current: at === "search", go: () => { visit(sections.search.pane); } }, { label: "Settings", icon: "settings", current: at === "settings", go: () => app.settings() }];
/** A page outside the lists, such as Settings. */
export const page = (title, body, at = "") => { live = false; show({ title, tabs: tabs(), tools: tools(at), body }); };
/** A form: no tabs, so nothing typed is left by accident. */
export const formPage = (title, body, side = null) => { live = false; show({ title, body, side }); };

const state = () => { const { keeper: k } = app; return JSON.stringify([k.records?.revision, k.records?.tags?.at(-1), k.unsent, k.problem, k.source, k.vault?.previous.length, k.resetProblem, !!k.archived, !!k.store?.backupProblem, k.trouble?.code]); };

function paint({ top = 0, quiet = false } = {}) {
  if (!app.keeper.unlocked) return;
  if (app.keeper.trouble) return app.trouble();
  live = true; seen = state();
  const at = trail.at(-1), wide = isWide() && section !== "add", old = document.querySelector(".side"), sideTop = old?.dataset.of === section ? old.scrollTop : 0;
  const list = !at || wide ? sections[section].pane() : null, open = at ? at.draw() : null;
  const backTo = at && (!wide || trail.length > 1) && back("Back", goBack);
  const own = open || (wide ? list.first?.() || { title: list.title, body: p("Choose something from the list to see it here.") } : list);
  show({ title: own.title, tabs: tabs(), tools: tools(open?.at), top, quiet, up: backTo, body: own.body, side: wide ? el("div", { onclick: () => { fromSide = false; } }, list.body) : null });
  drawn = guard.shown;
  const side = document.querySelector(".side");
  if (side) { side.dataset.of = section; side.scrollTop = sideTop; side.addEventListener("click", () => { fromSide = true; }, true); }
}

export function goTo(name) { section = name; trail = []; paint(); }
/** Opens a page on top. draw() -> { title, body }. From the list at the side, it replaces the open one. */
export function visit(draw) {
  if (fromSide) trail = [];
  fromSide = false;
  if (trail.length) trail.at(-1).top = spot(); else listTop[section] = scrollY;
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
export function reset() { section = "overview"; trail = []; live = false; seen = ""; fromSide = false; for (const k of Object.keys(listTop)) delete listTop[k]; for (const s of Object.values(sections)) s.reset?.(); }
/** Runs a change, then draws the page again in place. */
export async function change(work) { const { turn, shown } = guard; await app.keeper.save(work); if (turn !== guard.turn) return; if (shown !== guard.shown) refresh(); else paint({ top: spot(), quiet: true }); }
