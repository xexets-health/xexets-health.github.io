// Records with more than one type. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { KINDS, saveEntry, editable, kindsOf, addKind, entryById } from "../js/entries.js";
import { timeline, overview, eyesight } from "../js/views.js";
import { readable } from "../js/export.js";
import { bin, page, start } from "./browser.mjs";

const add = (r, id, kind, more = {}) => saveEntry(r, { id, kind, date: "1/1/2025", dateIs: "", title: "", labels: [], place: "", person: "Dr Neri", text: "x", files: [], results: [], ...more }), ids = (r, f) => timeline(r, f).flatMap((y) => y.entries).map((x) => x.entry.id).sort();

test("the new types are there", () => { assert.deepEqual(["dental", "nutrition", "intolerance"].map((k) => KINDS[k]), ["Dental", "Nutrition/Diet", "Allergy/Intolerances"]); });
test("several types: the one with its own form leads, Note only stands alone, and one type is saved as before", () => {
  const r = { items: {} }; add(r, "a", "dental", { also: ["visit"] }); assert.deepEqual([r.items.a.kind, r.items.a.also, kindsOf(r.items.a)], ["visit", ["dental"], ["visit", "dental"]]);
  add(r, "b", "note", { also: ["intolerance", "lab", "lab", "nonsense"] }); assert.deepEqual(kindsOf(r.items.b), ["lab", "intolerance"]);
  add(r, "c", "visit"); assert.equal("also" in r.items.c, false); add(r, "d", "visit", { also: ["visit", "note"] }); assert.equal("also" in r.items.d, false);
  const d = editable(r, "a"), was = r.items.a.changed; saveEntry(r, d, d.seen); assert.equal(r.items.a.changed, was); saveEntry(r, { ...d, also: [] }, d.seen); assert.equal("also" in r.items.a, false);
  assert.throws(() => add(r, "e", "nonsense"), /kind/);
});
test("filter, search, summary, eyesight and the readable copy know every type", () => {
  const r = { items: {} }; add(r, "a", "visit", { also: ["dental"] }); add(r, "b", "visit", { title: "Trip", also: ["vaccination"] }); add(r, "c", "scan", { also: ["eye"] });
  assert.deepEqual(ids(r, { kind: "dental" }), ["a"]); assert.deepEqual(ids(r, { kind: "visit" }), ["a", "b"]); assert.deepEqual(ids(r, { text: "dental" }), ["a"]); assert.equal(overview(r).health.vaccinations.length, 1); assert.equal(eyesight(r).measured.entry.id, "c");
  assert.match(readable(r, { names: {}, failed: [], older: [], now: new Date() }), /Visit, Dental/);
});
test("a type can be added to several records", () => {
  const r = { items: {} }; add(r, "a", "note"); add(r, "b", "lab"); add(r, "c", "visit"); const was = r.items.c.changed; addKind(r, ["a", "b"], "nutrition");
  assert.deepEqual(["a", "b", "c"].map((k) => kindsOf(entryById(r, k))), [["nutrition"], ["lab", "nutrition"], ["visit"]]); assert.equal(r.items.c.changed, was); assert.throws(() => addKind(r, ["c"], "nonsense"), /kind/);
});

test("types on the screen", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, w = 1300) => { const js = await page(tt, "/?demo=records"); await js.size(w, 900); return js(`const type=()=>document.querySelector('.types > button').textContent, pick=(n)=>[...document.querySelectorAll('.types .chip')].find(x=>x.textContent===n).click(); ${code}`); };
  await Promise.all([
    ...[1300, 390].map((w) => t.test(`${w} wide: a dental visit is chosen, saved, shown and found under both`, async (tt) => {
      const r = await run(tt, "go('Add'); go('Visit'); fill('Doctor','Dr Neri'); const o=[type(), !!document.querySelector('.types .chip')]; go('Type'); pick('Dental'); o.push(type(), find('Doctor').value); send(); await until(()=>document.querySelector('.facts')); o.push(h(), document.querySelector('.facts').innerText.replace(/\\s+/g,' ').includes('Type Visit, Dental')); go('Timeline'); go('Filters'); go('Dental'); o.push([...document.querySelectorAll('.entries li')].map(x=>x.innerText.includes('Dental'))); return o", w);
      assert.deepEqual(r, ["Visit", false, "Visit, Dental", "Dr Neri", "Visit, Dr Neri", true, [true]]);
    })),
    t.test("adding Blood test brings the form for values; the last type off leaves Note; what was typed stays", async (tt) => {
      const r = await run(tt, "go('Add'); go('Allergy/Int'); fill('Title','Food panel'); go('Type'); const o=[!!document.querySelector('.result')]; pick('Blood test'); o.push(type(), !!document.querySelector('.result'), find('Title').value, !!document.querySelector('.types .chip')); pick('Blood test'); pick('Allergy/Intolerances'); o.push(type()); pick('Nutrition/Diet'); o.push(type(), h()); pick('Note'); o.push(type()); return o");
      assert.deepEqual(r, [false, "Blood test, Allergy/Intolerances", true, "Food panel", true, "Note", "Nutrition/Diet", "New nutrition/diet record", "Note"]);
    }),
    t.test("several records get a type at once", async (tt) => {
      const r = await run(tt, "const {saveEntry}=await import('/js/entries.js'); await demo.keeper.save(r=>saveEntry(r,{id:'n1',kind:'note',date:'1/1/2025',dateIs:'',title:'Visita odontoiatrica',labels:[],place:'',person:'',text:'x',files:[],results:[]})); go('Settings'); await until(()=>h()==='Settings'); go('Tags'); go('Tag several'); fill('Add','dental'); const o=[/odont\\*/.test(find('Words').value), [...document.querySelectorAll('label')].some(l=>l.textContent==='Tag'&&l.getClientRects().length>0)]; send(); await until(()=>document.querySelector('.ticks')); o.push(document.querySelectorAll('.ticks input:checked').length); send(); await until(()=>h()==='Tags'); return [...o, rec().items.n1.kind]");
      assert.deepEqual(r, [true, false, 2, "dental"]);
    }),
  ]);
});
