// "Paste a record": the prompt for a model on the user's own computer, and a form filled in from its answer.
import { el, p, field, form, say, guard } from "../ui.js";
import { PROMPT, readPasted, notInText, bloodTest } from "../pasted.js";
import { matchTest } from "../catalogue.js";
import { extras } from "../entries.js";
import { readFile, textOf } from "../reading.js";
import { view } from "../viewer.js";
import { mac } from "../mac.js";
import { app, records, formPage, returnTo, back } from "./frame.js";
import { isOpen, touch, newId } from "./draft.js";
import { editEntry, fresh } from "./edit.js";

async function copyPrompt() {
  let done = false;
  try { await navigator.clipboard.writeText(PROMPT); done = true; } catch {   // not offered everywhere: then the older way
    const at = document.activeElement, box = el("textarea", { class: "unseen", "aria-hidden": "true", tabindex: "-1" }); box.value = PROMPT; document.body.append(box); box.select();
    try { done = document.execCommand("copy"); } catch { /* said below */ } box.remove(); at?.focus?.({ preventScroll: true });
  }
  say(done ? "Prompt copied." : "The prompt couldn't be copied. Open “Show the prompt” and copy it from there.");
}

export function pasteRecord() {
  const answer = field("The answer", { type: "textarea", rows: "12", hint: "Paste everything the model wrote." });
  formPage("Paste a record", [el("p", {}, "For an exam the app can't read well. A model on your own computer reads it, and you paste its answer here. The app itself doesn't connect to any model."),
    el("ol", { class: "steps" }, el("li", {}, "Copy the prompt."), el("li", {}, "Paste it into your local model, together with a picture of each page or the PDF."), el("li", {}, "Copy the answer, and paste it below.")),
    el("button", { type: "button", class: "second", onclick: copyPrompt }, "Copy the prompt for a local model"),
    el("details", {}, el("summary", {}, "Show the prompt"), el("pre", { class: "prompt" }, PROMPT)),
    form("Continue", async () => {
      const { fields, rows, odd, cut } = readPasted(answer.value), extra = extras(records());
      const results = rows.map((x) => { const m = matchTest(x.name, x.unit, extra), test = m.test?.id.startsWith("eye-") ? m.test.id : bloodTest(fields, rows, m); return { id: newId(), ...x, note: "", origin: "pasted", ...(test && { test }) }; });
      return () => editEntry(fresh(fields.kind, { ...fields, results, pasted: { odd, cut, checked: "" } }), null, { changed: true });
    }, answer.node), back("Cancel", () => returnTo())]);
}

// ------------------------------------------------------------------ in the form
const texts = new WeakMap(), same = (x, m) => x.id === m.id && x.raw === m.raw;
/** What to look at before saving. redraw() after a change: a value that was corrected is no longer named. */
export function pastedNotice(d) {
  const node = el("div", { class: "notice" });
  node.redraw = () => {
    const { odd, cut, checked, missing = [] } = d.pasted, left = d.results.filter((x) => missing.some((m) => same(x, m)));
    node.replaceChildren(...[p("Filled in from a model's answer. Models can misread a number, so compare every value with the original before saving."),
      cut && p("The answer doesn't have its last line, “End”, so part of it may be missing. Check that the last values of the document are here."),
      odd.length > 0 && el("div", {}, p("These lines weren't understood, so they aren't in the form:"), el("ul", {}, odd.map((t) => el("li", {}, t)))),
      !d.files.length && p("Attach the original too."),
      checked === "busy" && p("Looking for the values in the original…"),
      checked === "none" && p("The values couldn't be compared with the original by the app, because its words couldn't be read."),
      checked === "part" && p("The app could read only part of the original, so it can't help you check the values."),
      checked === "yes" && left.length > 0 && el("div", {}, p("These values weren't found in the original. Check them first:"), el("ul", {}, left.map((x) => el("li", {}, [x.name, x.raw, x.unit].filter(Boolean).join(" "))))),
      checked === "yes" && !left.length && p("Every number is somewhere in the original. One could still be from the wrong row.")].filter(Boolean));
  };
  node.redraw();
  return node;
}
/** In the Mac app, once files are attached: which numbers aren't in them? changed() after each step. */
export async function comparePasted(d, changed) {
  if (!mac?.scanner || !d.files.length) return;
  const { turn } = guard, alive = () => turn === guard.turn && isOpen(d), known = texts.get(d) || new Map(); texts.set(d, known);
  d.pasted.checked = "busy"; changed();
  for (const f of d.files.filter((x) => !known.has(x.id))) {
    try { known.set(f.id, textOf(await readFile(await app.keeper.openFile(f), { kind: f.kind, alive, scanner: mac.scanner }))); } catch { if (!alive()) return; }
  }
  if (!alive()) return;
  const text = d.files.map((f) => known.get(f.id) || "").join("\n");
  const missing = notInText(d.results, text), rows = d.results.filter((x) => x.origin === "pasted" && /\d/.test(x.raw)).length;
  // Most of them missing says more about the scan than about the values.
  d.pasted.checked = !/\d/.test(text) || !d.files.every((f) => known.has(f.id)) ? "none" : missing.length > 2 && missing.length > rows / 3 ? "part" : "yes"; d.pasted.missing = missing.map(({ id, raw }) => ({ id, raw }));
  touch(); changed();
}
/** The attached originals, for beside the form. */
export async function showOriginals(d, whole) {
  const { turn, shown } = guard, alive = () => turn === guard.turn && shown === guard.shown, open = [];
  whole.replaceChildren(p("Opening…"));
  try { for (const f of d.files) { const v = await view(await app.keeper.openFile(f), f, alive); if (!alive()) return void [...open, v].forEach((x) => x.close()); open.push(v); } whole.replaceChildren(...open.map((v) => v.node)); }
  catch (e) { if (alive()) whole.replaceChildren(el("p", { class: "error" }, e.message)); }
  return () => { for (const v of open) v.close(); };
}
