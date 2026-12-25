// The Tags page in Settings.
import { el, p, field, form, sure, say, count } from "../ui.js";
import { labels, renameLabel, removeLabel, addLabel, dateText } from "../entries.js";
import { matching } from "../views.js";
import { app, records, page, back } from "./frame.js";

export function tagsPage() {
  const all = labels(records());
  page("Tags", [all.length ? el("ul", { class: "rows" }, all.map((l) => el("li", {}, el("button", { type: "button", onclick: () => tagPage(l) }, el("span", { class: "title" }, l.label), el("span", { class: "hint" }, count(l.count, "record")))))) : p("There are no tags yet. You can add them to any record."), el("button", { type: "button", class: "second", onclick: () => tagSeveral() }, "Tag several records"), back("Back", () => app.settings())], "settings");
}
/** Words that come to mind for a tag, in both languages. */
const IDEAS = [[/nutri|diet|aliment|food/i, "diet, diets, dieta, diete, dietary, dietitian, dietician, dietetic*, dietist*, dietolog*, nutri*, aliment*, food, foods, calorie*, kcal"]];
function tagSeveral(was = { tag: "", words: "" }, message = "") {
  let own = !!was.words;
  const tag = field("Tag", { autocapitalize: "sentences", autocomplete: "off", oninput: () => { if (!own) words.input.value = IDEAS.find(([re]) => re.test(tag.value))?.[1] || ""; } });
  const words = field("Words to look for", { type: "textarea", rows: "3", autocapitalize: "none", hint: "Commas between words. A * stands for any ending: nutri* also finds “nutrizionista”. Titles, notes and the words inside documents are searched.", oninput: () => { own = !!words.value.trim(); } });
  tag.input.value = was.tag; words.input.value = was.words;
  page("Tag several records", [message && p(message), form("Find records", async () => {
    const now = { tag: tag.value.trim(), words: words.value }; if (!now.tag) throw new Error("Give the tag a name."); if (!words.value.trim()) throw new Error("Type at least one word to look for.");
    const found = matching(records(), now.words).filter((x) => !x.entry.labels.some((l) => l.toLocaleLowerCase() === now.tag.toLocaleLowerCase()));
    return () => (found.length ? pickRecords(now, found) : tagSeveral(now, "No records without this tag have these words."));
  }, tag.node, words.node), back("Cancel", tagsPage)], "settings");
}
/** Ticked from the start: the ones that say it in their title, doctor, place or file name. */
function pickRecords(now, found) {
  const on = new Set(found.filter((x) => x.named).map((x) => x.entry.id)), label = () => `Tag ${count(on.size, "record")}`;
  const line = ({ entry: e, found: f }, i) => el("li", {}, el("input", { type: "checkbox", id: `pick${i}`, checked: on.has(e.id), onchange: (x) => { if (x.target.checked) on.add(e.id); else on.delete(e.id); node.querySelector(".main").textContent = label(); } }), el("label", { for: `pick${i}` },
    el("span", { class: "title" }, e.title), el("span", { class: "hint" }, dateText(e)), f && el("span", { class: "found" }, f.from && `${f.from}: `, f.before, el("mark", {}, f.hit), f.after)));
  const node = form(label(), async () => { if (!on.size) throw new Error("Tick at least one record."); const ids = [...on]; await app.keeper.save((r) => addLabel(r, ids, now.tag)); say(`${count(ids.length, "record")} tagged.`); return tagsPage; }, el("ul", { class: "ticks" }, found.map(line)));
  page(`Tag as ${now.tag}`, [p("The ticked records have a matching word in their title, doctor, place or file name. The others only mention one in their text: tick those that belong."), node, back("Change the words", () => tagSeveral(now)), back("Cancel", tagsPage)], "settings");
}
function tagPage({ label, count: n }) {
  const name = field("Name", { autocapitalize: "sentences", hint: "Give it the name of another tag to join the two." });
  name.input.value = label;
  page(label, [form("Save name", async () => { await app.keeper.save((r) => { renameLabel(r, label, name.value); }); say("Tag saved."); return tagsPage; }, name.node),
    sure("Remove tag", `This takes the tag off ${count(n, "record")}. The records stay.`, async () => { await app.keeper.save((r) => { removeLabel(r, label); }); return tagsPage; }), back("Cancel", tagsPage)], "settings");
}
