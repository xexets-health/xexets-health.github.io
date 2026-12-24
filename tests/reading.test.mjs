// Reads invented reports with the real readers, in the test browser.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

const SETUP = `const R=await import('/js/reading.js'), P=await import('/tests/papers.mjs');
  const lines=(r,p=0)=>r.pages[p].lines.map(l=>l.map(x=>x.t).join(' ')), jpeg=(o)=>P.makePhoto(o), has=(r,p=0)=>P.ROWS.filter(x=>!lines(r,p).some(l=>l.replace(/ /g,'').startsWith((x[0]+x[1]).replace(/[ *]/g,'')))).map(x=>x[0]);
  const photo=async(o)=>R.readFile((await jpeg(o)).data,{kind:'image/jpeg'}), fails=async(f)=>{try{await f();return null}catch(e){return [e.name,e.message]}};`;
test("reading", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  const run = async (tt, code) => (await page(tt))(SETUP + code);
  await Promise.all([
    t.test("real text: every word with its place, and sure", async (tt) => {
      const r = await run(tt, "const r=await R.readFile(P.makePdf([{texts:P.REPORT}]),{kind:'pdf'}); return [r.v,r.reader,r.sure,has(r),r.pages[0].lines.find(l=>l[0].t==='Leucociti'),lines(r).find(l=>l.startsWith('Colesterolo'))]"); assert.equal(r[5], "Colesterolo totale 212 * mg/dL < 200");
      assert.deepEqual(r.slice(0, 4), [1, "pdf", true, []]); assert.deepEqual(r[4].map((x) => x.t), ["Leucociti", "5,20", "10^3/µL", "4,00", "-", "10,00"]);
      const [name, value] = r[4]; assert.ok(Math.abs(name.x - 40 / 595) < 0.01 && Math.abs(value.x - 220 / 595) < 0.01 && Math.abs(name.y + name.h - 186 / 842) < 0.01); assert.equal(name.c, 100);
    }),
    t.test("a turned PDF page reads the same", async (tt) => { assert.deepEqual(await run(tt, "const a=await R.readFile(P.makePdf([{texts:P.REPORT,rotate:90}]),{kind:'pdf'}); return [a.sure,has(a),a.pages[0].turn,a.pages[0].lines[0][0].t]"), [true, [], 270, "LABORATORIO"]); }),
    t.test("a raised power is kept as a power", async (tt) => {
      assert.ok(await run(tt, "const T=await import('/js/reading.js'); const l=T.toLines([{t:'10',x:.5,y:.1,w:.02,h:.012,c:100},{t:'3',x:.52,y:.098,w:.006,h:.008,c:100},{t:'/µL',x:.526,y:.1,w:.03,h:.012,c:100}]); return l.length===1&&l[0].map(x=>x.t).join(' ')==='10^3/µL'"));
    }),
    t.test("a scan is read, and never called sure, even with a scanner's hidden text", async (tt) => {
      const r = await run(tt, "const j=await jpeg(), h=P.REPORT.map(([x,y,s])=>[x,y,s.replace('5,20','9,99')]); const a=await R.readFile(P.makePdf([{jpeg:j,texts:h,hidden:true}]),{kind:'pdf'}); return [a.reader,a.sure,has(a),lines(a).some(l=>l.includes('9,99')),a.pages[0].lines.flat().every(x=>x.c<=100)]");
      assert.deepEqual(r, ["tesseract", false, [], false, true]);
    }),
    t.test("one scanned page makes the whole document not sure; both pages are read", async (tt) => {
      assert.deepEqual(await run(tt, "const a=await R.readFile(P.makePdf([{texts:P.REPORT},{jpeg:await jpeg()}]),{kind:'pdf'}); return [a.sure,a.pages.length,has(a,0),has(a,1)]"), [false, 2, [], []]);
    }),
    t.test("results in a picture on a page with real text are read, or the page says a part wasn't", async (tt) => {
      const r = await run(tt, "const j=await jpeg(), many=P.REPORT.slice(0,8).concat([[40,400,'Una lunga nota inventata con molte parole vere per superare il limite delle venti parole nella pagina']]); const f=async(o)=>{const a=await R.readFile(P.makePdf([{texts:many,jpeg:j,...o}]),{kind:'pdf'}); return [a.sure,!!a.pages[0].picture]}; return [await f({box:[500,300,40,40]}), await f({box:[500,300,40,40],strips:30}), await f({box:[250,120,40,40]}), await f({box:[60,60,40,40]})]");
      assert.deepEqual(r, [[false, false], [false, false], [true, true], [true, false]]);
    }),
    t.test("a tilted photo with a shadow: every number is right (the lab's * may not be)", async (tt) => { assert.deepEqual(await run(tt, "const a=await photo({tilt:1.5,blur:.3,shade:true}); return [has(a), has(a).length?lines(a):0]"), [[], 0]); }),
    t.test("a small photo is enlarged first", async (tt) => { assert.deepEqual(await run(tt, "return has(await photo({long:1300}))"), []); }),
    t.test("a photo taken sideways or upside down", async (tt) => { assert.deepEqual(await run(tt, "const a=await photo({turn:90,long:2200}), b=await photo({turn:180,long:2200}); return [has(a),a.pages[0].turn,has(b),b.pages[0].turn]"), [[], 270, [], 180]); }),
    t.test("from file to suggestion: a PDF, a scan and a photo of the same report", async (tt) => {
      const r = await run(tt, "const {suggest}=await import('/js/suggest.js'), x={tests:[],names:{},pins:new Set()}, S=async(b,kind)=>{const s=suggest(await R.readFile(b,{kind}),x,new Date(2026,11,22)); return [s.kind,s.date,s.dateIs,s.patient,s.left.length,s.rows.filter((a,i)=>a.raw.replace(/[ *+]/g,'')!==P.ROWS[i][1].replace(/[ *]/g,'')||a.name!==P.ROWS[i][0]).map(a=>[a.name,a.raw]),s.rows.length]}; return [await S(P.makePdf([{texts:P.REPORT}]),'pdf'),await S(P.makePdf([{jpeg:await jpeg()}]),'pdf'),await S((await jpeg({tilt:1.5,blur:.3,shade:true})).data,'image/jpeg'),await S((await jpeg({long:1300})).data,'image/jpeg')]");
      for (const x of r) assert.deepEqual(x, ["lab", "2026-11-12", "sample", "PROVA INVENTATA", 0, [], 11]);
    }),
    t.test("nothing on the page, a damaged file and a locked PDF each say so", async (tt) => {
      const r = await run(tt, "const none=await photo({texts:[],long:1200}); return [none.pages[0].lines.length, await fails(()=>R.readFile(new Uint8Array(400).fill(65),{kind:'pdf'})), await fails(()=>R.readFile(new Uint8Array(400),{kind:'image/jpeg'}))]");
      assert.equal(r[0], 0); assert.deepEqual(r.slice(1).map((x) => x[0]), ["ReadError", "ReadError"]); assert.match(r[1][1], /damaged/);
    }),
    t.test("stopping ends the reader at once", async (tt) => {
      const r = await run(tt, "let on=true, ended=0; const W=Worker; globalThis.Worker=class extends W{constructor(u,o){super(u,o);this.ocr=/ocr/.test(u)} terminate(){if(this.ocr)ended++;super.terminate()}}; const j=(await jpeg()).data; setTimeout(()=>{on=false},400); const t0=performance.now(), e=await fails(()=>R.readFile(j,{kind:'image/jpeg',alive:()=>on})); return [e[0],performance.now()-t0<2500,ended]");
      assert.deepEqual(r, ["StopError", true, 1]);
    }),
    t.test("words for searching: all pages, almost empty ones too; only pictures ask for scanning", async (tt) => {
      const r = await run(tt, "const j=await jpeg({long:900}), T=(pages)=>R.readText(P.makePdf(pages)), few={texts:[[40,60,'Pagina 2 di 2']]}; const a=await T([{texts:P.REPORT},few,{}]), b=await T([{texts:P.REPORT},{jpeg:j}]), c=await T([{texts:P.REPORT,jpeg:j,hidden:true}]); return [a.scan,/AURORA/.test(a.text)&&/Pagina 2 di 2/.test(a.text),b.scan,/AURORA/.test(b.text),c.scan,/AURORA/.test(c.text)]");
      assert.deepEqual(r, [false, true, true, true, true, true]);
    }),
    t.test("words for searching: a long document is read to its end; a damaged one is known as damaged", async (tt) => {
      const r = await run(tt, "const a=await R.readText(P.makePdf(Array.from({length:60},(_,i)=>({texts:[[40,60,'Pagina numero '+i]]})))); let e; try{await R.readText(P.makePdf([{texts:P.REPORT}]).slice(0,300))}catch(x){e=x} let s; try{await R.readText(P.makePdf([{}]),{alive:()=>false})}catch(x){s=x} return [/numero 59/.test(a.text),e.name,e.passing,s.name]");
      assert.deepEqual(r, [true, "ReadError", false, "StopError"]);
    }),
    t.test("filling in values never scans: a mixed PDF gives its real pages, a scan says why not", async (tt) => {
      const r = await run(tt, "const j=await jpeg({long:900}), W0=Worker; let n=0; globalThis.Worker=function(u,o){ if(/ocr/.test(u)) n++; return new W0(u,o) }; const a=await R.readFile(P.makePdf([{texts:P.REPORT},{jpeg:j}]),{kind:'pdf',scan:false}), e=await fails(()=>R.readFile(P.makePdf([{jpeg:j}]),{kind:'pdf',scan:false})); return [a.sure,has(a),a.pages[1].picture,/is a picture/.test(e[1]),n]");
      assert.deepEqual(r, [true, [], true, true, 0]);
    }),
    t.test("progress goes up to 1, and the reader can't reach the network once it has started", async (tt) => {
      const r = await run(tt, "const p=[]; await R.readFile((await jpeg({long:1500})).data,{kind:'image/jpeg',onProgress:x=>p.push(x)}); const w=new Worker('/js/ocr-worker.js'); const seen=await new Promise((ok,no)=>{w.onmessage=m=>ok(m.data);w.onerror=e=>no(new Error(e.message));w.postMessage({type:'start',check:true})}); w.terminate(); return [p.length>2,p.every((x,i)=>!i||x>=p[i-1]),p.at(-1),seen.network]");
      assert.deepEqual(r, [true, true, 1, []]);
    }),
  ]);
});
