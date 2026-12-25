// The filter menu in the Timeline, and one tag for several records at once. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { saveEntry, labels, addLabel } from "../js/entries.js";
import { matching } from "../js/views.js";
import { bin, page, start } from "./browser.mjs";

const add = (r, id, title, text = "", more = {}) => saveEntry(r, { id, kind: "note", date: "1/1/2025", dateIs: "", title, labels: [], place: "", person: "", text, files: [], results: [], ...more });
test("records that speak of something: whole words, any ending with *, and where it was found", () => {
  const r = { items: {} }; add(r, "a", "Piano dietologico"); add(r, "b", "Knee", "Dolore dietro al ginocchio"); add(r, "c", "Check", "Avoid some foods; see the Nutritionist"); add(r, "d", "Visit", "", { person: "Dr Verdi, dietista" }); add(r, "e", "Dietà", "x");
  const m = matching(r, "dieta, dietist*, dietolog*, nutri*"), by = Object.fromEntries(m.map((x) => [x.entry.id, x]));
  assert.deepEqual(Object.keys(by).sort(), ["a", "c", "d", "e"]); assert.deepEqual(["a", "c", "d", "e"].map((k) => by[k].named), [true, false, true, true]); assert.equal(by.c.found.hit, "Nutritionist"); assert.deepEqual(matching(r, " , * ,"), []);
  assert.deepEqual(matching(r, "(foods").length, 0, "signs are taken as they are");
});
test("one tag goes on several records, once, in one spelling", () => {
  const r = { items: {} }; add(r, "a", "A", "", { labels: ["Diet"] }); add(r, "b", "B"); add(r, "c", "C"); const was = r.items.c.changed;
  addLabel(r, ["a", "b", "gone"], "diet"); assert.deepEqual(["a", "b", "c"].map((k) => r.items[k].labels), [["Diet"], ["Diet"], []]); assert.equal(r.items.c.changed, was); assert.equal(labels(r)[0].count, 2);
  assert.throws(() => addLabel(r, ["b"], "  "), /name/);
});

test("on the screen", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, w = 1300) => { const js = await page(tt, "/?demo=records"); await js.size(w, 900); return js(`const chips=()=>[...document.querySelectorAll('.filters .chip:not(.menu)')].filter(x=>x.getClientRects().length).map(x=>x.textContent), n=()=>document.querySelectorAll('.entries button').length; ${code}`); };
  await Promise.all([
    ...[1300, 390].map((w) => t.test(`${w} wide: filters stay in a menu, and one that is on can be seen and taken off`, async (tt) => {
      const r = await run(tt, "go('Timeline'); const all=n(), o=[chips(), b('Filters').getAttribute('aria-expanded')]; go('Filters'); o.push(chips().length>4, b('Filters').getAttribute('aria-expanded'), !!find('Year')); go('Vaccination'); o.push(n(), b('Vaccination').getAttribute('aria-pressed')); go('Filters'); o.push(chips(), n()); [...document.querySelectorAll('.filters .chip:not(.menu)')][0].click(); o.push(chips(), n()===all); go('Filters'); go('Knee'); [...document.querySelectorAll('.entries button')][0].click(); if (!document.querySelector('.side')) go('Back'); o.push(chips(), b('Filters').getAttribute('aria-expanded')); go('Clear'); o.push(chips(), n()===all); return o", w);
      assert.deepEqual(r.map((x) => (Array.isArray(x) ? x.map((s) => s.replace(" ✕", "")) : x)), [[], "false", true, "true", true, 1, "true", ["Vaccination"], 1, [], true, ["Knee"], "false", [], true]);
    })),
    t.test("a tag from a record's page shows as the filter that is on", async (tt) => {
      const r = await run(tt, "go('Timeline'); go('Knee ultra'); [...document.querySelectorAll('.sheet .tag')][0].click(); return [chips().map(x=>x.replace(' ✕','')), b('Filters').getAttribute('aria-expanded')]"); assert.deepEqual(r, [["Knee"], "false"]);
    }),
    t.test("tagging several: suggested words, a tick for the sure ones, nothing before the button", async (tt) => {
      const r = await run(tt, "const {saveEntry}=await import('/js/entries.js'); const add=(id,title,text)=>demo.keeper.save(r=>saveEntry(r,{id,kind:'note',date:'1/1/2025',dateIs:'',title,labels:[],place:'',person:'',text,files:[],results:[]})); await add('n1','Visita dietologica','x'); await add('n2','Yearly talk','Asked about nutrition'); go('Settings'); await until(()=>h()==='Settings'); go('Tags'); go('Tag several'); fill('Tag','Nutrition/diet'); const o=[/nutri\\*/.test(find('Words').value)]; send(); await until(()=>document.querySelector('.ticks')); const boxes=()=>[...document.querySelectorAll('.ticks li')].map(l=>[l.querySelector('.title').textContent, l.querySelector('input').checked]); o.push(boxes(), rec().items.n1.labels.length); [...document.querySelectorAll('.ticks input')].find(i=>!i.checked).click(); o.push(!!b('Tag 2 records')); send(); await until(()=>h()==='Tags'); return [...o, rec().items.n1.labels, rec().items.n2.labels, /Nutrition\\/diet/.test(text())]");
      assert.deepEqual(r[0], true); assert.deepEqual(r[1].sort(), [["Visita dietologica", true], ["Yearly talk", false]]); assert.deepEqual(r.slice(2), [0, true, ["Nutrition/diet"], ["Nutrition/diet"], true]);
    }),
    t.test("nothing found is said, and what was typed stays", async (tt) => {
      const r = await run(tt, "go('Settings'); await until(()=>h()==='Settings'); go('Tags'); go('Tag several'); fill('Tag','Sleep'); const o=[find('Words').value]; fill('Words','qqqq'); send(); await until(()=>/No records/.test(text())); return [...o, find('Tag').value]"); assert.deepEqual(r, ["", "Sleep"]);
    }),
  ]);
});
