// "Paste a record" on the screen: from a local model's answer to a saved record. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./papers.mjs";

const ANSWER = "Type: Blood test\\nTitle: Annual check\\nDate: 12/11/2026\\nPlace: Laboratorio Aurora\\n\\nResults:\\nHaemoglobin | 14,1 | g/dL | 13,0 - 17,5\\nGlucose | 93 | mg/dL | 70 - 100\\nsomething odd\\n\\nText:\\nFasting.";
const BONES = "Type: Scan report\\nDate: 08/09/2026\\nResults:\\nT-score, lumbar spine L1-L4 | -1,7 | |\\nZ-score, total hip, left | -0,3 | |\\nText:\\nOsteopenia.";
const PASTE = "const paste=(t)=>{ go('Add'); go('Paste a record'); find('The answer').value=t; send(); };";

test("paste a record", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, before = "") => { const js = await page(tt, "/?demo=records", before); await js.size(1300, 900); return js(PASTE + code); };
  await Promise.all([
    t.test("the answer becomes a filled-in form, and nothing is saved before Save", async (tt) => {
      const r = await run(tt, `const n=all('entry').length; paste("${ANSWER}"); await until(()=>h()==='New blood test'); const o=[find('Title').value, find('Date').value, find('Lab').value, find('Notes').value, [...document.querySelectorAll('.result')].slice(0,2).map(x=>[...x.querySelectorAll('input')].slice(0,4).map(i=>i.value)), document.querySelector('.notice').innerText.includes('something odd'), all('entry').length-n]; send(); await until(()=>h()==='Annual check'); const e=all('entry').find(x=>x.title==='Annual check'); return [...o, e.date, e.dateIs, all('result').filter(x=>x.entry===e.id).map(x=>[x.test,x.raw,x.origin])]`);
      assert.deepEqual(r, ["Annual check", "12/11/2026", "Laboratorio Aurora", "Fasting.", [["Haemoglobin", "14,1", "g/dL", "13,0 - 17,5"], ["Glucose", "93", "mg/dL", "70 - 100"]], true, 0, "2026-11-12", "sample", [["haemoglobin", "14,1", "pasted"], ["glucose", "93", "pasted"]]]);
    }),
    t.test("bone density keeps its minus and its own tests", async (tt) => {
      const r = await run(tt, `paste("${BONES}"); await until(()=>h()==='New scan report'); send(); await until(()=>document.querySelector('.facts')); return all('result').filter(x=>x.test.startsWith('bone-')).map(x=>[x.test,x.raw])`);
      assert.deepEqual(r, [["bone-spine-t", "-1,7"], ["bone-hip-l-z", "-0,3"]]);
    }),
    t.test("something else is refused where it was pasted, and stays there", async (tt) => {
      const r = await run(tt, "paste('I cannot see a picture.'); await until(()=>document.querySelector('.error').textContent); return [h(), document.querySelector('.error').textContent, find('The answer').value]");
      assert.equal(r[0], "Paste a record"); assert.match(r[1], /isn't a record/); assert.equal(r[2], "I cannot see a picture.");
    }),
    t.test("the prompt is copied, also where the browser has no clipboard for it", async (tt) => {
      const r = await run(tt, "const {PROMPT}=await import('/js/pasted.js'); let got=''; Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(x)=>{got=x}}}); go('Add'); go('Paste a record'); go('Copy the prompt'); await w(50); const o=[got===PROMPT, document.querySelector('#say').textContent]; Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined}); let sel=''; document.execCommand=(c)=>{ sel=c+':'+(document.activeElement.value===PROMPT); return true; }; go('Copy the prompt'); await w(50); return [...o, sel, document.querySelectorAll('textarea').length]");
      assert.deepEqual(r, [true, "Prompt copied.", "copy:true", 1]);
    }),
    t.test("on the Mac, values the original doesn't have are named, and the original is shown beside", async (tt) => {
      const r = await run(tt, `const P=await import('/tests/papers.mjs'), ph=await P.makePhoto({long:700}); paste("${ANSWER}"); await until(()=>h()==='New blood test'); const {dropFiles}=await import('/js/screens/edit.js'); dropFiles([new File([ph.data],'report.jpg',{type:'image/jpeg'})]); await until(()=>/weren.t found/.test(document.querySelector('.notice').innerText)); const n=document.querySelector('.notice').innerText; await until(()=>document.querySelector('.side img')); const o=[n.includes('Glucose 93'), n.includes('Haemoglobin 14,1'), find('Title').value]; fill('Value','92',1); await w(50); o.push(/Glucose/.test(document.querySelector('.notice').innerText)); return o`, STUB);
      assert.deepEqual(r, [true, false, "Annual check", false]);
    }),
    t.test("a scan the app can hardly read raises no false alarms", async (tt) => {
      const many = Array.from({ length: 6 }, (_, i) => `Test ${"abcdef"[i]} | ${811 + i} | mg/dL |`).join("\\n");
      const r = await run(tt, `const P=await import('/tests/papers.mjs'), ph=await P.makePhoto({long:700}); paste("Results:\\nHaemoglobin | 14,1 | g/dL |\\n${many}"); await until(()=>h()==='New blood test'); const {dropFiles}=await import('/js/screens/edit.js'); dropFiles([new File([ph.data],'report.jpg',{type:'image/jpeg'})]); await until(()=>/only part of the original/.test(document.querySelector('.notice').innerText)); return document.querySelector('.notice').innerText.includes('811')`, STUB);
      assert.equal(r, false);
    }),
    t.test("no words in the original: that is said, and nothing is called wrong", async (tt) => {
      const r = await run(tt, `const P=await import('/tests/papers.mjs'), ph=await P.makePhoto({long:700}); paste("${ANSWER}"); await until(()=>h()==='New blood test'); const {dropFiles}=await import('/js/screens/edit.js'); dropFiles([new File([ph.data],'report.jpg',{type:'image/jpeg'})]); await until(()=>/couldn.t be compared/.test(document.querySelector('.notice').innerText)); return document.querySelector('.notice').innerText.includes('Check them first')`, `${STUB} globalThis.noScan = true;`);
      assert.equal(r, false);
    }),
  ]);
});
