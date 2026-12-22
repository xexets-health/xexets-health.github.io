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
  n.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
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
export const guard = { allows: () => true, turn: 0 };
/** Runs work(). If it returns a function, that shows the next screen, unless the app was locked since. */
export async function step(work) { const { turn } = guard, next = await work(); if (typeof next === "function" && turn === guard.turn) await next(); }

/** screen: { title, tabs: [{ label, current, go }], body, locked }. Replaces everything on the page. */
export function show({ title, tabs, body, locked = false }) {
  if (!guard.allows(locked)) return;
  const main = document.getElementById("app");
  document.documentElement.classList.toggle("locked", locked);
  const heading = el("h1", { tabindex: "-1" }, title);
  const nav = tabs ? el("nav", { class: "tabs", "aria-label": "Sections" }, tabs.map((t) => el("button", { type: "button", "aria-current": t.current ? "page" : null, onclick: t.go }, t.label)))
    : el("div", { class: "tabs" }, el("span", {}, "Health Records"));
  main.replaceChildren(nav, el("section", { class: "sheet" }, heading, body));
  scrollTo(0, 0);
  const first = main.querySelector("[autofocus]");
  (first || heading).focus({ preventScroll: true });
}

let quiet;
export function say(text) { document.getElementById("say").textContent = text; clearTimeout(quiet); if (text) quiet = setTimeout(() => say(""), 6000); }
export const when = (iso) => (iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
