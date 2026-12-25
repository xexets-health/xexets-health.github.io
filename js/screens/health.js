// Allergies, medications and conditions.
import { el, p, flag, action } from "../ui.js";
import { showDate } from "../values.js";
import { HEALTH, items, editableHealth, useVersion, dropVersion } from "../entries.js";
import { records, change } from "./frame.js";
import { editHealth } from "./edit.js";
import { newId } from "./draft.js";

export const PLURAL = { allergy: "Allergies", medication: "Medications", condition: "Conditions" };
export const describe = (i) => [i.name, i.dose, i.how].filter(Boolean).join(", ");
const span = (i) => (i.since && i.until ? `${showDate(i.since)} to ${showDate(i.until)}` : i.since ? `Since ${showDate(i.since)}` : i.until ? `Until ${showDate(i.until)}` : "");

export function healthPage(type) {
  const r = records(), d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, all = items(r, type).sort((a, b) => a.name.localeCompare(b.name)), ended = (i) => i.until && i.until < day.slice(0, i.until.length);
  const row = (i) => el("li", {}, el("button", { type: "button", onclick: () => editHealth(editableHealth(records(), i.id)) }, i.conflictOf && flag("Second version, changed on two devices"), el("span", { class: "title" }, describe(i)), el("span", { class: "hint" }, [i.reaction, span(i), i.text].filter(Boolean).join(". "))),
    i.conflictOf && el("div", { class: "pair" }, action("Use this version", () => change((x) => useVersion(x, i.id)), "second"), action("Delete this version", () => change((x) => dropVersion(x, i.id)), "second")));
  const now = all.filter((i) => !ended(i)), past = all.filter(ended), one = HEALTH[type].toLowerCase();
  return { title: PLURAL[type], of: "overview", body: [now.length ? el("ul", { class: "rows" }, now.map(row)) : p("None recorded."),
    el("button", { type: "button", class: "main", onclick: () => editHealth({ form: "health", type, id: newId(), seen: {} }) }, `Add ${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`),
    past.length > 0 && [el("h2", {}, "In the past"), el("ul", { class: "rows" }, past.map(row))]] };
}
