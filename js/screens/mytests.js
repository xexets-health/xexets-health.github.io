// Settings: the user's own tests, and the names they matched to a test. Both can be changed or undone here.
import { el, p, field, form, choice, sure, action, say, count } from "../ui.js";
import { GROUPS, longName } from "../catalogue.js";
import { ownTests, saveTest, joinTest, deleteTest, matches, changeMatch, forgetMatch, allTests } from "../mytests.js";
import { app, records, page, back } from "./frame.js";

const row = (title, hint, go) => el("li", {}, el("button", { type: "button", onclick: go }, el("span", { class: "title" }, title), el("span", { class: "hint" }, hint)));
/** Every test to choose from, by name, with its other names. */
const pickTest = (label, value, without, onchange) => choice(label, [["", "Choose…"], ...allTests(records()).filter((t) => t.id !== without).sort((a, b) => a.name.localeCompare(b.name)).map((t) => [t.id, longName(t)])], value, onchange);

export function myTests() {
  const r = records(), own = ownTests(r), named = matches(r), known = own.filter((o) => o.known);
  page("Your tests and names", [
    known.length > 0 && el("div", { class: "notice" }, p(`The app now knows ${known.length === 1 ? "one of your own tests" : `${known.length} of your own tests`}: ${known.map((o) => (o.known.name === o.test.name ? o.test.name : `${o.test.name} is ${o.known.name}`)).join("; ")}. Joining moves the results there, so units and names in both languages work.`),
      action(known.length === 1 ? "Join it" : `Join all ${known.length}`, async () => { await app.keeper.save((x) => { for (const o of ownTests(x)) if (o.known) joinTest(x, o.test.id, o.known.id); }); say("Joined."); return myTests; }, "second")),
    el("h2", {}, "Your own tests"), own.length ? el("ul", { class: "rows" }, own.map(({ test: t, count: n }) => row(t.name, [(t.names || []).join(", "), t.unit, t.range && `Range ${t.range}`, count(n, "result")].filter(Boolean).join(". "), () => editTest(t.id)))) : p("None. When a report has a test that isn't on the list, you can keep it as your own."),
    el("h2", {}, "Names you matched"), named.length ? [p("These names on reports count as the test you chose."), el("ul", { class: "rows" }, named.map((m) => row(m.name, `Counts as ${m.test.name}. ${count(m.count, "result")}`, () => matchPage(m))))] : p("None."),
    back("Back", () => app.settings())], "settings");
}
export function editTest(id, done = myTests) {
  const t = records().items[id]; if (!t || t.deleted) return done();
  const n = ownTests(records()).find((o) => o.test.id === id).count, name = field("Name", { autocapitalize: "sentences", hint: "What the app shows, for example the English name." }), names = field("Other names", { hint: "In Italian or English, as reports write them. Put commas between them." }), unit = field("Usual unit", { hint: "Used where a report gives no unit." }), range = field("Usual range", { hint: "Used where a report gives no range. For example 4,0 - 10,0, or M: 13 - 17; F: 12 - 16." });
  name.input.value = t.name; names.input.value = (t.names || []).join(", "); unit.input.value = t.unit || ""; range.input.value = t.range || "";
  let group = t.group || "Other", to = ""; const kind = choice("Group", GROUPS.map((g) => [g, g]), group, (v) => { group = v; });
  page(t.name, [form("Save test", async () => { await app.keeper.save((r) => saveTest(r, id, { name: name.value, names: names.value, unit: unit.value, range: range.value, group })); say("Test saved."); return done; }, name.node, names.node, unit.node, range.node, kind.node),
    el("h2", {}, "Is it a test on the list?"), p(`Joining moves ${n === 1 ? "its result" : `its ${count(n, "result")}`} there. The names on your reports stay as they are.`), pickTest("Same as", "", id, (v) => { to = v; }).node,
    action("Join them", async () => { await app.keeper.save((r) => joinTest(r, id, to)); say("Joined."); return myTests; }, "second"),
    !n && sure("Delete this test", "It has no results.", async () => { await app.keeper.save((r) => deleteTest(r, id)); return myTests; }), back("Cancel", done)], "settings");
}
function matchPage({ key, name, test, count: n }) {
  let to = test.id;
  page(name, [p(`This name counts as ${test.name}.`), form("Save match", async () => { await app.keeper.save((r) => changeMatch(r, key, to)); say("Match saved."); return myTests; }, pickTest("Counts as", to, "", (v) => { to = v; }).node, n > 0 && el("p", { class: "hint" }, `${count(n, "saved result")} with this name ${n === 1 ? "moves" : "move"} too.`)),
    action("Forget this match", async () => { await app.keeper.save((r) => forgetMatch(r, key)); say("Forgotten."); return myTests; }, "second"), el("p", { class: "hint" }, "The app asks again the next time it sees this name. Saved results stay where they are."), back("Cancel", myTests)], "settings");
}
