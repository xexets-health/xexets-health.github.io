// The Tags page in Settings.
import { el, p, field, form, sure, say, count } from "../ui.js";
import { labels, renameLabel, removeLabel } from "../entries.js";
import { app, records, page, back } from "./frame.js";

export function tagsPage() {
  const all = labels(records());
  page("Tags", [all.length ? el("ul", { class: "rows" }, all.map((l) => el("li", {}, el("button", { type: "button", onclick: () => tagPage(l) }, el("span", { class: "title" }, l.label), el("span", { class: "hint" }, count(l.count, "record")))))) : p("There are no tags yet. You can add them to any record."), back("Back", () => app.settings())], "settings");
}
function tagPage({ label, count: n }) {
  const name = field("Name", { autocapitalize: "sentences", hint: "Give it the name of another tag to join the two." });
  name.input.value = label;
  page(label, [form("Save name", async () => { await app.keeper.save((r) => { renameLabel(r, label, name.value); }); say("Tag saved."); return tagsPage; }, name.node),
    sure("Remove tag", `This takes the tag off ${count(n, "record")}. The records stay.`, async () => { await app.keeper.save((r) => { removeLabel(r, label); }); return tagsPage; }), back("Cancel", tagsPage)], "settings");
}
