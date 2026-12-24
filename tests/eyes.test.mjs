// Eyesight: reading the values, and the form with both eyes side by side. Invented values.
import test from "node:test";
import assert from "node:assert/strict";
import { readValue } from "../js/values.js";
import { TESTS, matchTest, testById } from "../js/catalogue.js";
import { emptyRecords } from "../js/records.js";
import { saveEntry, checkResult, rowProblem } from "../js/entries.js";
import { trends } from "../js/views.js";
import { kindOfTitle } from "../js/importing.js";
import { bin, page, start } from "./browser.mjs";

const n = (raw, test) => { const v = readValue(raw, { test }); return v.kind === "number" ? v.number : v.kind; };
test("lens strengths and vision are read as numbers; blood and urine tests as before", () => {
  for (const [raw, want] of [["-2,25", -2.25], ["−2.25", -2.25], ["+2", 2], ["+ 1,50", 1.5], ["- 0,75", -0.75], ["0", 0], ["plano", 0], ["neutro", 0], ["-1.125", -1.125], ["boh", "text"]]) assert.equal(n(raw, "eye-sphere-r"), want, raw);
  for (const [raw, want] of [["10/10", 1], ["8/10", 0.8], ["20/40", 0.5], ["6 / 6", 1], ["0,9", 0.9], ["1/0", "text"], ["conta dita", "text"]]) assert.equal(n(raw, "eye-vision-l"), want, raw);
  assert.equal(n("+2", "u-protein"), "text"); assert.equal(n("10/10"), "text"); assert.equal(n("1.125", "platelets"), "ask");
});
test("each eye has its own tests, found by Italian and English names", () => {
  for (const [name, id] of [["Sfera OD", "eye-sphere-r"], ["Sphere, left eye", "eye-sphere-l"], ["Cilindro occhio sinistro", "eye-cylinder-l"], ["Asse OD", "eye-axis-r"], ["Addizione OS", "eye-add-l"], ["Visus naturale OD", "eye-vision-r"], ["Visus corretto OS", "eye-corrected-l"], ["Pressione intraoculare OD", "eye-pressure-r"], ["Distanza interpupillare", "eye-pd"]]) assert.equal(matchTest(name).test?.id, id, name);
  assert.equal(TESTS.filter((t) => t.group === "Eyesight").length, 15); assert.equal(matchTest("Vitamina D").test?.id, testById("vitamin-d")?.id ?? matchTest("Vitamin D").test.id);
});
const eye = (id, date, rows) => ({ id, kind: "eye", date, title: "", labels: [], place: "Ottica Aurora", text: "", files: [], results: rows.map(([test, raw, unit = "D"], i) => ({ id: `${id}${i}`, name: testById(test).name, raw, unit, range: "", note: "", test })) });
test("a trend goes through plus and minus, and through vision written either way", () => {
  const r = emptyRecords(); saveEntry(r, eye("a", "2020", [["eye-sphere-r", "+0,50"], ["eye-vision-r", "10/10", ""]])); saveEntry(r, eye("b", "2024", [["eye-sphere-r", "-0,25", "dpt"], ["eye-vision-r", "0,8", ""]]));
  assert.equal(r.items.a.title, "Eye test, Ottica Aurora"); assert.deepEqual(trends(r, "eye-sphere-r").map((s) => s.points.map((p) => p.number)), [[0.5, -0.25]]); assert.deepEqual(trends(r, "eye-vision-r")[0].points.map((p) => p.number), [1, 0.8]);
});
test("impossible values are questioned before saving", () => {
  const ask = (test, raw, unit = "D") => checkResult(emptyRecords(), { id: "x", entry: "e", date: "2024", test, raw, unit, range: "" }).filter((w) => !w.info).length;
  for (const x of [["eye-sphere-r", "-225"], ["eye-axis-r", "190", "°"], ["eye-pressure-l", "160", "mmHg"], ["eye-add-r", "20"]]) assert.equal(ask(...x), 1, x.join());
  for (const x of [["eye-sphere-r", "-12,5"], ["eye-axis-r", "180", "°"], ["eye-pressure-l", "16", "mmHg"], ["eye-vision-r", "12/10", ""]]) assert.equal(ask(...x), 0, x.join());
});
test("known by its name alone, an eye value is read the same way", () => { for (const raw of ["-1.125", "+2"]) assert.equal(rowProblem({ id: "x", name: "Sfera OD", raw, unit: "D", range: "", note: "" }, { tests: [], names: {} }), "", raw); });
test("titles that name an eye test", () => { for (const [t, k] of [["Esame della vista 2023", "eye"], ["Eye test", "eye"], ["Prescrizione occhiali", "eye"], ["Esami del sangue", "lab"], ["Visita oculistica", "visit"]]) assert.equal(kindOfTitle(t), k, t); });

test("on the screen", { skip: process.env.PICTURES ? "only pictures" : !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const ADD = "go('Add'); go('Eye test'); await until(()=>document.querySelector('.eyes')); const box=(row,eye)=>document.querySelector(`.eyes input[aria-label='${row}, ${eye} eye']`), type=(e,v)=>{e.focus(); e.value=v; for(const x of ['input','change']) e.dispatchEvent(new Event(x,{bubbles:true}))}, eyes=()=>all('result').filter(x=>/^eye-/.test(x.test)); ";
  await Promise.all([
    t.test("both eyes are typed side by side, saved, shown together and changed", async (tt) => {
      const js = await page(tt), r = await js(ADD + "type(box('Sphere','right'),'-2,25'); type(box('Sphere','left'),'1,5'); const o=[/plus/i.test(document.querySelector('.eyes').innerText)]; type(box('Axis','right'),'90'); type(box('Vision without glasses','left'),'8/10'); fill('Date','3/2/2024'); send(); await until(()=>document.querySelector('.facts')); o.push(eyes().map(x=>[x.test,x.raw,x.unit]).sort(), [...document.querySelectorAll('.eye-table tr')].map(x=>x.innerText.replace(/\\s+/g,' ').trim())); go('Edit'); await until(()=>document.querySelector('.eyes')); o.push(box('Sphere','right').value); type(box('Axis','right'),''); type(box('Sphere','right'),'-2,50'); send(); await until(()=>document.querySelector('.facts')); o.push(eyes().map(x=>x.raw).sort()); return o");
      assert.deepEqual(r, [true, [["eye-axis-r", "90", "°"], ["eye-sphere-l", "1,5", "D"], ["eye-sphere-r", "-2,25", "D"], ["eye-vision-l", "8/10", ""]], ["Right Left", "Vision without glasses 8/10", "Sphere -2,25 D 1,5 D", "Axis 90 °"], "-2,25", ["-2,50", "1,5", "8/10"]]);
    }),
    t.test("a trend opens from the table, and nothing typed is lost by locking", async (tt) => {
      const js = await page(tt), r = await js(ADD + "type(box('Sphere','right'),'-3'); await demo.keeper.lock(); await unlock(); await until(()=>document.querySelector('.eyes')); const o=[box('Sphere','right').value]; send(); await until(()=>document.querySelector('.facts')); document.querySelector('.eye-table button').click(); return [...o, h()]"); assert.deepEqual(r, ["-3", "Sphere, right eye"]);
    }),
    t.test("in the ordinary list of results too", async (tt) => {
      const js = await page(tt), r = await js("go('Add'); go('Measurement'); await until(()=>document.querySelector('.result')); const type=(e,v)=>{e.focus(); e.value=v; for(const x of ['input','change']) e.dispatchEvent(new Event(x,{bubbles:true}))}, i=document.querySelectorAll('.result input'); type(i[0],'Sfera OD'); type(i[1],'+2'); await w(50); return document.querySelector('.result .status').innerText"); assert.match(r, /Read as 2/); assert.doesNotMatch(r, /text/);
    }),
    t.test("an odd value is questioned, an empty form isn't saved, and it fits an iPhone", async (tt) => {
      const js = await page(tt); await js.size(375, 750); const r = await js(ADD + "send(); await w(50); const o=[/at least one/.test(text())]; type(box('Sphere','right'),'-225'); send(); await w(100); o.push(/Save anyway/.test(text()), eyes().length, document.documentElement.scrollWidth<=375, [...document.querySelectorAll('.eyes input')].every(i=>i.inputMode!=='decimal'||!/Sphere|Cylinder|Vision/.test(i.getAttribute('aria-label')))); return o"); assert.deepEqual(r, [true, true, 0, true, true]);
    }),
  ]);
});
