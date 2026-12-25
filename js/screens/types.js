// Choosing the types of a record: a button that says which ones it has, and opens the list. More than one can be on.
import { el } from "../ui.js";
import { KINDS, kindsOf, sortKinds } from "../entries.js";

export const kindNames = (e) => kindsOf(e).map((k) => KINDS[k]).join(", ");
let fields = 0;
/** d: { kind, also }, changed in place. changed(main): main is true if the leading type is another one now. unfolded: start with the list open. */
export function typesField(d, changed, { unfolded = false } = {}) {
  let open = unfolded; const id = `types${++fields}`, node = el("div", { class: "field types" });
  function toggle(k) {
    const was = d.kind, on = kindsOf(d); Object.assign(d, sortKinds(k === "note" ? [] : on.includes(k) ? on.filter((x) => x !== k) : [...on, k]));
    draw(); [...node.querySelectorAll(".chip")].find((x) => x.dataset.key === k)?.focus(); changed(was !== d.kind, k);
  }
  function draw() {
    const on = kindsOf(d);
    node.replaceChildren(...[el("span", { class: "label", id }, "Type"),
      el("button", { type: "button", class: "pick", "aria-label": `Type: ${kindNames(d)}`, "aria-expanded": String(open), onclick: () => { open = !open; draw(); node.querySelector("button").focus(); } }, kindNames(d)),
      open && el("div", { class: "menu-box" }, el("div", { class: "chips", role: "group", "aria-labelledby": id }, Object.entries(KINDS).map(([k, name]) => el("button", { type: "button", class: "chip", "data-key": k, "aria-pressed": String(on.includes(k)), onclick: () => toggle(k) }, name))), el("p", { class: "hint" }, "Choose one or more."))].filter(Boolean));
  }
  draw(); return node;
}
