// Eye tests, laid out as on an optician's slip: one line per measurement, the right eye beside the left.
import { el, p } from "../ui.js";
import { EYES, EYE_LINES, testById } from "../catalogue.js";
import { readValue } from "../values.js";
import { checkResult } from "../entries.js";
import { records } from "./frame.js";
import { newId } from "./draft.js";
import { units, flagMark, openTest } from "./rows.js";

const PD = "eye-pd", ids = new Set([PD, ...EYE_LINES.flatMap((l) => EYES.map((e) => `${l.id}-${e.id}`))]);
const used = (x) => [x.name, x.raw, x.unit, x.range, x.note].some((v) => String(v ?? "").trim());
/** Can these be shown side by side? Not with other tests among them, one measured twice, or a range or note, which have no place there. */
export const fitsEyes = (list) => { const all = list.filter(used).map((x) => x.test); return all.every((t) => ids.has(t)) && new Set(all).size === all.length && !list.some((x) => x.conflictOf || (x.rangeText ?? x.range) || x.note); };

/** The boxes for typing. They keep the same rows as the usual list of results. */
export function eyesField(d, touch) {
  const said = el("div", { class: "status", "aria-live": "polite" }), rows = new Map(d.results.filter((x) => ids.has(x.test)).map((x) => [x.test, x]));
  const nameOf = (id) => testById(id).name;
  function check() {
    said.replaceChildren(...d.results.filter((x) => ids.has(x.test) && x.raw.trim()).flatMap((x) => {
      const v = readValue(x.raw, x), name = nameOf(x.test);
      if (v.kind !== "number") return [el("p", { class: "hint" }, `${name}: kept as text.`)];
      const odd = checkResult(records(), { ...x, entry: d.id, date: "" }).filter((w) => w.code === "eye").map((w) => el("p", { class: "warn" }, `${name}: ${w.text}`));
      return [...odd, /^eye-(sphere|cylinder)/.test(x.test) && v.number > 0 && !x.raw.includes("+") && el("p", { class: "hint" }, `${name}: read as plus ${x.raw.trim()}. Type a minus if the slip has one.`)].filter(Boolean);
    }));
  }
  function box(id, label, unit, signs) {
    const x = rows.get(id) || { id: newId(), name: nameOf(id), raw: "", unit, range: "", note: "", test: id }; rows.set(id, x);
    const input = el("input", { type: "text", "aria-label": label, autocomplete: "off", autocorrect: "off", spellcheck: "false", inputmode: signs ? "text" : "decimal", oninput: () => {   // the number keyboard has no minus or slash
      x.raw = input.value; delete x.decimal; const at = d.results.indexOf(x), some = !!x.raw.trim();
      if (some && at < 0) d.results.push(x); else if (!some && at >= 0) d.results.splice(at, 1);
      touch(); check();
    } });
    input.value = x.raw; return el("div", { class: "box" }, input);
  }
  const head = el("div", { class: "eye-row", "aria-hidden": "true" }, el("span", {}), EYES.map((e) => el("b", {}, e.label)));
  const lines = EYE_LINES.map((l) => el("div", { class: "eye-row" }, el("span", {}, l.label, l.hint && el("span", { class: "hint" }, l.hint)), EYES.map((e) => box(`${l.id}-${e.id}`, `${l.label}, ${e.label.toLowerCase()} eye`, l.unit, l.signs))));
  const node = el("fieldset", { class: "eyes" }, el("legend", {}, "Measurements"), head, lines, el("div", { class: "eye-row" }, el("span", {}, "Pupillary distance", el("span", { class: "hint" }, "mm")), box(PD, "Pupillary distance", "mm")), said, el("p", { class: "hint" }, "Type what is on the slip, with its plus or minus. Leave the rest empty. OD is the right eye, OS or OSN the left."));
  check(); return { node, recheck: check };
}

/** On the record's page. Each value opens its trend. */
export function eyesTable(list) {
  const by = new Map(list.map((x) => [x.test, x])), cell = (x, props = {}) => el("td", props, x && [el("button", { type: "button", class: "plain", onclick: () => openTest(x.test) }, x.raw, units(x.unit)), " ", flagMark(x.flag)]);
  return [EYE_LINES.some((l) => EYES.some((e) => by.has(`${l.id}-${e.id}`))) && el("table", { class: "values eye-table" }, el("tr", {}, el("th", {}), EYES.map((e) => el("th", { scope: "col" }, e.label))),
    EYE_LINES.filter((l) => EYES.some((e) => by.has(`${l.id}-${e.id}`))).map((l) => el("tr", {}, el("th", { scope: "row" }, l.label), EYES.map((e) => cell(by.get(`${l.id}-${e.id}`)))))),
    by.has(PD) && p("Pupillary distance: ", el("button", { type: "button", class: "plain", onclick: () => openTest(PD) }, by.get(PD).raw, units(by.get(PD).unit)))];
}
