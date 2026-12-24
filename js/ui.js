// Small helpers for building screens. Text always goes in as text, never as page code.
export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "class") n.className = v;
    else if (k in n && typeof v !== "string") n[k] = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return n;
}
export const p = (...c) => el("p", {}, ...c);

let fields = 0;
/** A labelled input. Passwords get a Show button. */
export function field(label, { type = "text", hint, ...props } = {}) {
  const id = `f${++fields}`, input = el(type === "textarea" ? "textarea" : "input", { id, type: type === "textarea" ? null : type, autocapitalize: "none", autocorrect: "off", spellcheck: "false", "aria-describedby": hint ? `${id}h` : null, ...props });
  const show = type === "password" && el("button", { type: "button", class: "show", "aria-label": `Show ${label.toLowerCase()}`, onclick: () => {
    const hidden = input.type === "password"; input.type = hidden ? "text" : "password"; show.textContent = hidden ? "Hide" : "Show";
    show.setAttribute("aria-label", `${show.textContent} ${label.toLowerCase()}`);
  } }, "Show");
  const node = el("div", { class: "field" }, el("label", { for: id }, label), el("div", { class: "box" }, input, show), hint && el("p", { class: "hint", id: `${id}h` }, hint));
  return { node, input, get value() { return input.value; } };
}

/** A labelled list to choose from. options: [value, text] pairs. */
export function choice(label, options, value, onchange) {
  const id = `f${++fields}`, input = el("select", { id, onchange: () => onchange(input.value) }, options.map(([v, t]) => el("option", { value: v }, t)));
  input.value = value;
  return { node: el("div", { class: "field" }, el("label", { for: id }, label), el("div", { class: "box" }, input)), input };
}
/** A button that asks once more, in place, before doing something that can't be undone. */
export function sure(label, question, work) {
  const box = el("div", {}), ask = el("button", { type: "button", class: "danger", onclick: () => {
    box.replaceChildren(p(question), action(label, work, "danger"), el("button", { type: "button", class: "plain", onclick: () => { box.replaceChildren(ask); ask.focus(); } }, "Keep it"));
    box.lastChild.focus();   // so that a held Return key can't confirm
  } }, label);
  box.append(ask);
  return box;
}
export const flag = (text) => el("span", { class: "flag" }, text);

/** A form whose button stays busy while work() runs; anything it throws is shown above the button. */
export function form(action, work, ...children) {
  const error = el("p", { class: "error", role: "alert" }), go = el("button", { class: "main" }, action);
  let busy = false;
  const f = el("form", { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true; go.setAttribute("aria-busy", "true"); go.setAttribute("aria-disabled", "true"); error.textContent = "";
    try { await step(work); } catch (x) { if (f.isConnected) { error.textContent = x.message; } }
    finally { busy = false; go.removeAttribute("aria-busy"); go.removeAttribute("aria-disabled"); }
  } }, ...children, error, go);
  return f;
}
/** A button for one action, with room for its error. */
export function action(label, work, cls = "") {
  const error = el("span", { class: "error", role: "alert" });
  const b = el("button", { type: "button", class: cls, onclick: async () => {
    if (b.getAttribute("aria-busy")) return;
    b.setAttribute("aria-busy", "true"); error.textContent = "";
    try { await step(work); } catch (x) { error.textContent = x.message; } finally { b.removeAttribute("aria-busy"); }
  } }, label);
  return el("div", { class: "action" }, b, error);
}

/** Set by the app: may this screen be shown now? Stops work that ends after locking from bringing records back. */
export const guard = { allows: () => true, turn: 0, shown: 0, stale: () => {} };
/** Runs work(). If it returns a function, that shows the next screen, unless the app was locked since. */
export async function step(work) {
  const { turn, shown } = guard, next = await work();
  if (typeof next !== "function" || turn !== guard.turn) return;
  // The user has gone somewhere else meanwhile, perhaps to a form: leave that alone.
  if (shown !== guard.shown) guard.stale(); else await next();
}

const SVG = "http://www.w3.org/2000/svg";
const ICONS = { overview: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", timeline: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", add: "M12 5v14M5 12h14", tests: "M4 4v16h16M7 15l4-5 3 3 5-7", search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM9 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z", next: "M9 5l7 7-7 7", side: "M4 5h16v14H4zM10 5v14" };
export function icon(name) {
  const s = document.createElementNS(SVG, "svg"), d = document.createElementNS(SVG, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: 24, height: 24, class: "icon", "aria-hidden": "true" })) s.setAttribute(k, v);
  d.setAttribute("d", ICONS[name]); s.append(d); return s;
}

let leave = null;
/** f runs when the page on screen is replaced, for example by locking. */
export const onLeave = (f) => { leave = f; };
const living = new Map();
/** close runs once a page is shown without node. Unlike with onLeave, a page drawn again may keep the same node. */
export const whileShown = (node, close) => { living.set(node, close); };
const barButton = (t) => el("button", { type: "button", "aria-current": t.current ? "page" : null, title: t.icon === "side" ? t.label : null, onclick: t.go }, t.icon && icon(t.icon), el("span", {}, t.label));
/**
 * screen: { title, up, tabs, tools: [{ label, icon, current, go }], side, body, locked, top, quiet }. Replaces everything on the page.
 * up: the way back, above the title. side: the list beside the open record, with a divider that changes its width. full: a record that has the whole wide window. top: where to scroll to. quiet: an update, so the focus isn't moved to the title.
 */
export function show({ title, up, tabs, tools, side, divider, full = false, body, locked = false, top = 0, quiet = false }) {
  if (!guard.allows(locked)) return;
  leave?.(); leave = null; if (!quiet) guard.shown++;
  const main = document.getElementById("app"), nameOf = (b) => b.getAttribute("aria-label") || b.textContent, had = quiet && main.contains(document.activeElement) ? nameOf(document.activeElement) : null;
  document.documentElement.classList.toggle("locked", locked);
  main.className = `${tabs ? "open" : ""}${side ? " wide" : full ? " wide full" : ""}`;
  const heading = el("h1", { tabindex: "-1" }, title);
  const nav = tabs ? el("nav", { class: "tabs", "aria-label": "Sections" }, tabs.map(barButton)) : el("div", { class: "tabs" }, el("span", {}, "Health Records"));
  main.replaceChildren(...[tools && el("header", { class: "top" }, el("span", {}, "Health Records"), el("div", { class: "tools" }, tools.map(barButton))), nav,
    el("div", { class: "desk" }, side && el("aside", { class: "side", "aria-label": "List" }, side), side && divider, el("section", { class: "sheet" }, up, heading, body))].filter(Boolean));
  for (const [n, close] of living) if (!n.isConnected) { living.delete(n); close(); }
  if (side || full) main.querySelector(".sheet").scrollTop = top; else scrollTo(0, top);
  if (!quiet || had !== null) ((quiet ? [...main.querySelectorAll("button")].find((b) => nameOf(b) === had) : main.querySelector("[autofocus]")) || heading).focus({ preventScroll: true });
}

let quiet;
export function say(text) { document.getElementById("say").textContent = text; clearTimeout(quiet); if (text) quiet = setTimeout(() => say(""), 6000); }
export const when = (iso) => (iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
