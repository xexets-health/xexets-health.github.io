// The Overview: its list only leads to pages, with a search over everything. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { saveEntry, setSetting } from "../js/entries.js";
import { eyesight, bloodType } from "../js/views.js";
import { readable } from "../js/export.js";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./papers.mjs";

const add = (r, id, kind, date, more = {}) => saveEntry(r, { id, kind, date, dateIs: "", title: "", labels: [], place: "", person: "", text: "", files: [], results: [], ...more });
const row = (id, name, raw) => ({ id, name, raw, unit: "", range: "", note: "" });

test("what counts as eyesight: eye tests, and what names an eye doctor or optician", () => {
  const r = { items: {} };
  add(r, "a", "eye", "1/1/2024", { results: [row("a1", "Sphere, right eye", "-1,25")] }); add(r, "b", "visit", "1/1/2025", { title: "Visita oculistica" }); add(r, "c", "visit", "1/2/2025", { person: "Dr Rossi, ophthalmologist" }); add(r, "d", "letter", "1/3/2025", { place: "Ottica Aurora" }); add(r, "e", "note", "1/4/2025", { title: "Esame della vista" });
  add(r, "f", "visit", "1/5/2025", { title: "Knee", text: "eyes fine" }); add(r, "g", "visit", "1/6/2025", { place: "Clinica Bella Vista" }); add(r, "h", "lab", "1/7/2025", { title: "Retinolo", text: "x" });
  const s = eyesight(r); assert.equal(s.measured.entry.id, "a"); assert.deepEqual(s.others.map((x) => x.entry.id), ["e", "d", "c", "b"]);
  assert.deepEqual(eyesight({ items: {} }), { measured: null, others: [] });
});
test("blood type: as set, else word for word from the newest report", () => {
  const r = { items: {} }; assert.equal(bloodType(r), null);
  add(r, "a", "lab", "1/1/2020", { results: [row("a1", "Gruppo sanguigno", "0"), row("a2", "Fattore Rh", "Positivo")] }); assert.deepEqual([bloodType(r).text, bloodType(r).set, bloodType(r).from.id], ["0, Rh Positivo", "", "a"]);
  setSetting(r, "blood", "A-"); assert.deepEqual([bloodType(r).text, bloodType(r).set], ["A-", "A-"]);
  assert.match(readable(r, { names: {}, failed: [], older: [], now: new Date() }), /Blood type/);
  setSetting(r, "blood", ""); assert.equal(bloodType(r).text, "0, Rh Positivo");
});

test("the Overview on the screen", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const HELP = "const side=()=>document.querySelector('.side'), main=()=>document.querySelector('.sheet').innerText, on=()=>[...side().querySelectorAll('[aria-current=true] .title')].map(x=>x.textContent).join(), nav=()=>[...document.querySelectorAll('.places .title')].map(x=>x.textContent);";
  const run = async (tt, code, w = 1300, before = "") => { const js = await page(tt, "/?demo=records", before); await js.size(w, 900); return js(`${HELP} go('Timeline'); go('Overview'); ${code}`); };
  const EYE = "const {saveEntry}=await import('/js/entries.js'); await demo.keeper.save(r=>{ const x=(id,name,raw)=>({id,name,raw,unit:'D',range:'',note:''}); saveEntry(r,{id:'eye1',kind:'eye',date:'3/6/2025',dateIs:'',title:'',labels:[],place:'Ottica Aurora',person:'',text:'',files:[],results:[x('e1','Sphere, right eye','-1,25'),x('e2','Sphere, left eye','-1,50')]}); saveEntry(r,{id:'ocu1',kind:'visit',date:'4/7/2026',dateIs:'',title:'Visita oculistica',labels:[],place:'',person:'',text:'ok',files:[],results:[]}); });";
  await Promise.all([
    t.test("three tabs; the list holds only links, each opening beside it", async (tt) => {
      const r = await run(tt, "const o=[[...document.querySelectorAll('.tabs > *')].map(x=>x.textContent), nav(), on(), h(), side().querySelectorAll('.results li').length, /Penicillin/.test(main()), /Penicillin/.test(side().innerText)]; go('Latest blood test'); o.push(on(), h()); go('Out of range'); o.push(on(), h(), document.querySelectorAll('.sheet .results li').length>0); const x=document.querySelector('.sheet .results button'); x.click(); o.push(on(), !!document.querySelector('.chart')); go('Back'); o.push(h()); go('Eyesight'); o.push(on(), h()); return o");
      assert.deepEqual(r, [["Overview", "Timeline", "Add"], ["Overview", "Eyesight", "Latest blood test", "Out of range values"], "Overview", "Overview", 0, true, false, "Latest blood test", "Blood test, Laboratorio Aurora", "Out of range values", "Out of range values", true, "Out of range values", true, "Out of range values", "Eyesight", "Eyesight"]);
    }),
    t.test("the search covers records, tests and health lists, and clearing it brings the links back", async (tt) => {
      const r = await run(tt, "fill('Search','ultrasound'); const seen=()=>document.querySelector('.places').getClientRects().length>0, o=[seen()]; [...side().querySelectorAll('.entries button')][0].click(); o.push(h(), find('Search').value, on()); fill('Search','tsh'); [...side().querySelectorAll('li button')][0].click(); o.push(h()); fill('Search','penicillin'); [...side().querySelectorAll('li button')][0].click(); o.push(h()); fill('Search','zzzz'); o.push(/Nothing found/.test(side().innerText)); fill('Search',''); o.push(seen()); return o");
      assert.deepEqual(r, [false, "Knee ultrasound", "ultrasound", "Knee ultrasound", "TSH", "Allergies", true, true]);
    }),
    t.test("eyesight: the newest measurements, then the visits", async (tt) => {
      const r = await run(tt, `${EYE} go('Eyesight'); const o=[!!document.querySelector('.sheet .eye-table'), /3 Jun 2025/.test(main()), [...document.querySelectorAll('.sheet .entries .title')].map(x=>x.textContent)]; go('Visita'); o.push(h(), on()); return o`);
      assert.deepEqual(r, [true, true, ["Eye test, Ottica Aurora", "Visita oculistica"], "Visita oculistica", "Eyesight"]);
    }),
    t.test("blood type is chosen once and shown with the rest", async (tt) => {
      const r = await run(tt, "go('Blood type'); const o=[h()]; fill('Blood type','AB+'); await until(()=>rec().items.blood?.value==='AB+'); go('Overview'); await w(50); const m=()=>/Blood type\\s*AB\\+/.test(main()); if (h()!=='Overview') side().querySelector('.places button').click(); o.push(h(), m()); return o");
      assert.deepEqual(r, ["Blood type", "Overview", true]);
    }),
    t.test("iPhone: search, links and the summary on one page", async (tt) => {
      const r = await run(tt, "const o=[nav(), /Penicillin/.test(text()), document.documentElement.scrollWidth<=innerWidth]; go('Out of range'); o.push(h()); go('Back'); o.push(h()); fill('Search','ultrasound'); o.push(/Penicillin/.test(text()), document.querySelectorAll('.entries button').length); go('Knee ultra'); go('Back'); o.push(find('Search').value); return o", 390);
      assert.deepEqual(r, [["Eyesight", "Latest blood test", "Out of range values"], true, true, "Out of range values", "Overview", false, 1, "ultrasound"]);
    }),
    t.test("nothing typed in the search is left after locking", async (tt) => {
      assert.equal(await run(tt, "fill('Search','ultrasound'); await demo.keeper.lock(); await unlock(); await w(50); return find('Search').value"), "");
    }),
    t.test("the Mac menu's Search opens the search", async (tt) => {
      const r = await run(tt, "await macEvent('find'); await w(50); return [h(), !!side()]", 1300, STUB);
      assert.deepEqual(r, ["Search", true]);
    }),
  ]);
});
