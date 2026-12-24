// Tidy up on the screen, in the Mac app with a stand-in for its scanner.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";
import { ROWS } from "./papers.mjs";

const COLS = [0.067, 0.37, 0.521, 0.672], words = (cells, y) => cells.flatMap((t, c) => t.split(" ").map((w, i) => ({ t: w, x: COLS[c] + i * 0.05, y, w: 0.045, h: 0.012, c: 95 })));
/** What Apple's scanner would give for the paper copy: one unit misread, one row hard to read. */
export const SCAN = { w: 1000, h: 1400, turn: 0, lines: [words(["LABORATORIO AURORA"], 0.05), words(["Data prelievo: 12/11/2026"], 0.118), words(["Esame", "Risultato", "Unità", "Riferimento"], 0.156), words(["EMOCROMO"], 0.184), ...ROWS.slice(0, 7).map(([a, b, u, r], i) => words([a, b, a === "Piastrine" ? "10^3/pL" : u, r], 0.21 + i * 0.02613).map((w) => (a === "Ematocrito" ? { ...w, c: 40 } : w)))] };
export const STUB = `globalThis.sent = []; globalThis.webkit = { messageHandlers: { mac: { postMessage: async (m) => { sent.push(m.do); if (m.do === "scanPage") return ${JSON.stringify(JSON.stringify(SCAN))}; return { info: { version: "abc1234", touch: true } }[m.do] ?? null; } } } }; const F = fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith("/mac/")) { sent.push(u); if (u === "/mac/scan") return globalThis.noScan ? new Response("", { status: 422 }) : new Response(JSON.stringify({ id: 1, count: 1 })); return new Response(""); } return F(u, o); };`;
/** A photo on its own, as the iPhone leaves it: no title, no type, no date. */
export const PHOTO = `const P=await import('/tests/papers.mjs'), {saveEntry}=await import('/js/entries.js'); const ph=await P.makePhoto({long:900}); const f=await demo.keeper.attach({name:'IMG_0001.jpg',bytes:ph.data}); await demo.keeper.save((r)=>saveEntry(r,{id:'photo1',kind:'note',date:'',dateIs:'',title:'',labels:[],place:'',person:'',text:'',files:[f],results:[]}));
  go('Timeline'); go('Overview'); const all0=()=>Object.values(rec().items).filter(i=>i.type==='result'&&!i.deleted&&i.entry==='photo1'), {textStates}=await import('/js/entries.js'); const {findText:look}=await import('/js/screens/texts.js'); await look(); await until(()=>textStates(rec()).get(f.id)); await w(100); go('Overview');
  const cell=(n,k)=>document.querySelectorAll('.found-row:not(.found-head)')[n].querySelector('[data-key='+k+']'), type=(e,v)=>{e.focus(); e.value=v; e.dispatchEvent(new Event('input',{bubbles:true}))}, key=(e,k,o={})=>{e.focus(); e.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o}))}, ready=()=>until(()=>document.querySelector('.save button')), tidy=async()=>{ [...document.querySelectorAll('.card')].find(x=>x.textContent.startsWith('Tidy up')).click(); await until(()=>document.querySelector('.tidy')||document.querySelector('.side,.sheet')); };
  const pick=async()=>{ await tidy(); [...document.querySelectorAll('.side li button, .sheet .entries button')].find(x=>x.textContent.includes('IMG_0001')).click(); await ready(); };`;

test("tidy up", { skip: process.env.PICTURES ? "only pictures" : !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, before = STUB) => { const js = await page(tt, "/?demo=records", before); await js.size(1440, 900); return js(PHOTO + code); };
  await Promise.all([
    t.test("one Save keeps every clear row and the suggested fields; doubtful rows stay out", async (tt) => {
      const r = await run(tt, "await pick(); const o=[document.querySelector('.save button').textContent, document.querySelectorAll('.found-row.out').length, /10\\^3\\/pL. is unusual here/.test(text()), all0().length]; b('Save 5 values').click(); await until(()=>all0().length); await until(()=>!text().includes('IMG_0001')); const e=rec().items.photo1; return [...o, all0().map(x=>x.name).sort(), e.kind, e.date, e.place, e.title, !text().includes('IMG_0001')]");
      assert.deepEqual(r, ["Save 5 values", 2, true, 0, ["Creatinina", "Emoglobina", "Eritrociti", "Glicemia", "Leucociti"], "lab", "2026-11-12", "LABORATORIO AURORA", "Blood test, LABORATORIO AURORA", true]);
    }),
    t.test("a suggested unit corrects a row; arrows move, Return accepts, Cmd+S saves", async (tt) => {
      const r = await run(tt, "await pick(); [...document.querySelectorAll('.chip')].find(x=>x.textContent==='Use 10^3/µL').click(); const o=[document.querySelector('.save button').textContent]; key(cell(2,'raw'),'ArrowDown'); o.push(document.activeElement===cell(3,'raw')); key(cell(3,'raw'),'Enter'); o.push(document.activeElement===cell(4,'raw'), document.querySelector('.save button').textContent); key(cell(4,'raw'),'s',{metaKey:true}); await until(()=>all0().length); return [...o, all0().length, all0().find(x=>x.name==='Piastrine').unit]");
      assert.deepEqual(r, ["Save 6 values", true, true, "Save 7 values", 7, "10^3/µL"]);
    }),
    t.test("the chosen row is marked where it is on the document", async (tt) => {
      const r = await run(tt, "await pick(); await until(()=>document.querySelector('.beside img')?.clientHeight>50); cell(5,'raw').focus(); await w(100); const m=document.querySelector('.mark').getBoundingClientRect(), i=document.querySelector('.beside img').getBoundingClientRect(); return [(m.top+m.height/2-i.top)/i.height, (m.left-i.left)/i.width, document.querySelector('.mark').hidden]");
      assert.ok(Math.abs(r[0] - 0.347) < 0.01, String(r[0])); assert.ok(Math.abs(r[1] - 0.067) < 0.02, String(r[1])); assert.equal(r[2], false);
    }),
    t.test("not useful is for good; later isn't", async (tt) => {
      const r = await run(tt, "await pick(); go('Later'); await w(100); const o=[document.querySelector('.side').textContent.includes('IMG_0001')]; [...document.querySelectorAll('.side li button')].find(x=>x.textContent.includes('IMG_0001')).click(); await ready(); go('Not useful'); await until(()=>!document.querySelector('.side').textContent.includes('IMG_0001')); go('Overview'); return [...o, all0().length, rec().items.photo1.kind, Object.values(rec().items).filter(i=>/^tidy:/.test(i.id)).length>0]");
      assert.deepEqual(r, [true, 0, "note", true]);
    }),
    t.test("what was corrected stays while the page is drawn again or another record is looked at, and is gone after locking", async (tt) => {
      const r = await run(tt, "await pick(); type(cell(3,'raw'),'43,1'); document.activeElement.blur(); const {refresh}=await import('/js/screens/frame.js'); refresh({force:true}); await w(50); const o=[cell(3,'raw').value]; go('Later'); await w(100); [...document.querySelectorAll('.side li button')].find(x=>x.textContent.includes('IMG_0001')).click(); await ready(); o.push(cell(3,'raw').value, document.querySelector('.save button').textContent); await macEvent('lock'); await until(()=>h()==='Locked'); o.push(!!document.querySelector('.tidy'), document.body.textContent.includes('43,1')); return o");
      assert.deepEqual(r, ["43,1", "43,1", "Save 6 values", false, false]);
    }),
    t.test("typed on the iPhone meanwhile: that stays, and no second version appears", async (tt) => {
      const r = await run(tt, "await pick(); const {editable}=await import('/js/entries.js'); await demo.keeper.save((r)=>{const e=editable(r,'photo1'); saveEntry(r,{...e,title:'Mine'},e.seen)}); b('Save 5 values').click(); await until(()=>all0().length); return [rec().items.photo1.title, rec().items.photo1.kind, Object.values(rec().items).some(i=>i.conflictOf)]");
      assert.deepEqual(r, ["Mine", "lab", false]);
    }),
    t.test("from a record: fill in, then back to it", async (tt) => {
      const r = await run(tt, "go('Timeline'); [...document.querySelectorAll('.side li button')].find(x=>x.textContent.startsWith('Note')).click(); await until(()=>document.querySelector('.doc')); go('Fill in values'); await ready(); go('Save 5 values'); await until(()=>all0().length&&document.querySelector('.facts')); return [document.querySelectorAll('.sheet .results li').length, text().includes('Compare values with the document')]");
      assert.deepEqual(r, [5, true]);
    }),
    t.test("a document that can't be scanned is listed once, and can be dismissed", async (tt) => {
      const r = await run(tt, "await pick(); const o=[document.querySelector('.side').textContent.includes(\"Couldn't be scanned\"), /couldn't be scanned/.test(document.querySelector('.right').textContent)]; go('Not useful'); await until(()=>!document.querySelector('.side').textContent.includes('IMG_0001')); return o", `${STUB} globalThis.noScan = true;`);
      assert.deepEqual(r, [true, true]);
    }),
    t.test("a PDF with its own text: values, date and lab, and the row marked on the right page", async (tt) => {
      const r = await run(tt, "const pdf=await demo.keeper.attach({name:'Referto.pdf',bytes:P.makePdf([{texts:[[40,60,'Pagina di copertina']]},{texts:P.REPORT}])}); await demo.keeper.save((r)=>saveEntry(r,{id:'pdf1',kind:'note',date:'',dateIs:'',title:'',labels:[],place:'',person:'',text:'',files:[pdf],results:[]})); const {findText}=await import('/js/screens/texts.js'); await findText(); await until(()=>textStates(rec()).get(pdf.id)); go('Overview'); await tidy(); [...document.querySelectorAll('.side li button')].find(x=>x.textContent.includes('Referto.pdf')).click(); await ready(); await until(()=>document.querySelectorAll('.beside canvas').length===2); cell(0,'raw').focus(); await w(100); const m=document.querySelector('.mark').offsetTop, c=document.querySelectorAll('.beside canvas')[1]; const o=[document.querySelectorAll('.found-row:not(.found-head)').length>=10, m>c.offsetTop&&m<c.offsetTop+c.clientHeight/2]; document.querySelector('.save button').click(); await until(()=>Object.values(rec().items).some(i=>i.entry==='pdf1'&&i.type==='result')); return [...o, rec().items.pdf1.kind, rec().items.pdf1.date]");
      assert.deepEqual(r, [true, true, "lab", "2026-11-12"]);
    }),
    t.test("locked while it is still looking: nothing appears afterwards", async (tt) => {
      const r = await run(tt, "const free=hold(); await tidy(); await w(100); macEvent('lock'); await w(50); free(); await until(()=>h()==='Locked'); await w(300); return [h(), !!document.querySelector('.tidy'), document.body.textContent.includes('Leucociti')]");
      assert.deepEqual(r, ["Locked", false, false]);
    }),
    t.test("OneDrive can't be reached: it says so, and can be tried again", async (tt) => {
      const r = await run(tt, "demo.drive.offline=true; await tidy(); [...document.querySelectorAll('.side li button')].find(x=>x.textContent.includes('IMG_0001')).click(); await until(()=>document.querySelector('.right .error')); const o=[!!document.querySelector('.save')]; demo.drive.offline=false; [...document.querySelectorAll('.right button')].find(x=>x.textContent==='Try again').click(); await ready(); return [...o, document.querySelector('.save button').textContent]");
      assert.deepEqual(r, [false, "Save 5 values"]);
    }),
    t.test("not on the iPhone or in a browser", async (tt) => {
      const js = await page(tt, "/?demo=records"); assert.equal(await js("return text().includes('Tidy up')"), false);
    }),
  ]);
});
