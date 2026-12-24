// Reads invented reports in the test browser, with a stand-in for the Mac's scanner.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

const SETUP = `const R=await import('/js/reading.js'), P=await import('/tests/papers.mjs');
  const lines=(r,p=0)=>r.pages[p].lines.map(l=>l.map(x=>x.t).join(' ')), jpeg=(o)=>P.makePhoto(o), has=(r,p=0)=>P.ROWS.filter(x=>!lines(r,p).some(l=>l.replace(/ /g,'').startsWith((x[0]+x[1]).replace(/[ *]/g,'')))).map(x=>x[0]);
  const asked=[], scanner={open:async(b,kind)=>{asked.push(kind); return {count:9,page:async n=>{asked.push(n); return {w:10,h:10,turn:0,lines:[[{t:'SCAN'+n,x:0,y:0,w:.1,h:.1,c:90}]]}},close:async()=>{asked.push('closed')}}}}, fails=async(f)=>{try{await f();return null}catch(e){return [e.name,e.message]}};`;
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
    t.test("a scan goes to the scanner and is never called sure, even with a scanner's hidden text", async (tt) => {
      const r = await run(tt, "const j=await jpeg({long:900}), h=P.REPORT.map(([x,y,s])=>[x,y,s.replace('5,20','9,99')]); const a=await R.readFile(P.makePdf([{jpeg:j,texts:h,hidden:true}]),{kind:'pdf',scanner}); return [a.reader,a.sure,lines(a),asked]");
      assert.deepEqual(r, ["vision", false, ["SCAN1"], ["pdf", 1, "closed"]]);
    }),
    t.test("one scanned page makes the whole document not sure; only that page is scanned", async (tt) => {
      assert.deepEqual(await run(tt, "const a=await R.readFile(P.makePdf([{texts:P.REPORT},{jpeg:await jpeg({long:900})}]),{kind:'pdf',scanner}); return [a.sure,a.pages.length,has(a,0),lines(a,1),asked]"), [false, 2, [], ["SCAN2"], ["pdf", 2, "closed"]]);
    }),
    t.test("results in a picture on a page with real text are scanned, or the page says a part wasn't", async (tt) => {
      const r = await run(tt, "const j=await jpeg(), many=P.REPORT.slice(0,8).concat([[40,400,'Una lunga nota inventata con molte parole vere per superare il limite delle venti parole nella pagina']]); const f=async(o)=>{const a=await R.readFile(P.makePdf([{texts:many,jpeg:j,...o}]),{kind:'pdf',scanner}); return [a.sure,!!a.pages[0].picture]}; return [await f({box:[500,300,40,40]}), await f({box:[500,300,40,40],strips:30}), await f({box:[250,120,40,40]}), await f({box:[60,60,40,40]})]");
      assert.deepEqual(r, [[false, false], [false, false], [true, true], [true, false]]);
    }),
    t.test("from file to suggestion", async (tt) => {
      const r = await run(tt, "const {suggest}=await import('/js/suggest.js'), x={tests:[],names:{},pins:new Set()}, S=async(b,kind)=>{const s=suggest(await R.readFile(b,{kind}),x,new Date(2026,11,22)); return [s.kind,s.date,s.dateIs,s.patient,s.left.length,s.rows.filter((a,i)=>a.raw.replace(/[ *+]/g,'')!==P.ROWS[i][1].replace(/[ *]/g,'')||a.name!==P.ROWS[i][0]).map(a=>[a.name,a.raw]),s.rows.length]}; return [await S(P.makePdf([{texts:P.REPORT}]),'pdf')]");
      for (const x of r) assert.deepEqual(x, ["lab", "2026-11-12", "sample", "PROVA INVENTATA", 0, [], 11]);
    }),
    t.test("a damaged file says so, and stopping stops", async (tt) => {
      const r = await run(tt, "return [await fails(()=>R.readFile(new Uint8Array(400).fill(65),{kind:'pdf'})), await fails(()=>R.readFile(new Uint8Array(400).fill(65),{kind:'pdf',scanner})), await fails(()=>R.readFile(P.makePdf([{texts:P.REPORT}]),{kind:'pdf',alive:()=>false}))]");
      assert.deepEqual(r.map((x) => x[0]), ["ReadError", "ReadError", "StopError"]); assert.match(r[0][1], /damaged/);
    }),
    t.test("words for searching: all pages, almost empty ones too; only pictures ask for scanning", async (tt) => {
      const r = await run(tt, "const j=await jpeg({long:900}), T=(pages)=>R.readText(P.makePdf(pages)), few={texts:[[40,60,'Pagina 2 di 2']]}; const a=await T([{texts:P.REPORT},few,{}]), b=await T([{texts:P.REPORT},{jpeg:j}]), c=await T([{texts:P.REPORT,jpeg:j,hidden:true}]); return [a.scan,/AURORA/.test(a.text)&&/Pagina 2 di 2/.test(a.text),b.scan,/AURORA/.test(b.text),c.scan,/AURORA/.test(c.text)]");
      assert.deepEqual(r, [false, true, true, true, true, true]);
    }),
    t.test("words for searching: a long document is read to its end; a damaged one is known as damaged", async (tt) => {
      const r = await run(tt, "const a=await R.readText(P.makePdf(Array.from({length:60},(_,i)=>({texts:[[40,60,'Pagina numero '+i]]})))); let e; try{await R.readText(P.makePdf([{texts:P.REPORT}]).slice(0,300))}catch(x){e=x} let s; try{await R.readText(P.makePdf([{}]),{alive:()=>false})}catch(x){s=x} return [/numero 59/.test(a.text),e.name,e.passing,s.name]");
      assert.deepEqual(r, [true, "ReadError", false, "StopError"]);
    }),
    t.test("without the Mac's scanner only real text is read: a mixed PDF gives its real pages, a picture says why not", async (tt) => {
      const r = await run(tt, "const j=await jpeg({long:900}), W0=Worker, made=[]; globalThis.Worker=function(u,o){ made.push(String(u)); return new W0(u,o) }; const a=await R.readFile(P.makePdf([{texts:P.REPORT},{jpeg:j}]),{kind:'pdf'}), e=await fails(()=>R.readFile(P.makePdf([{jpeg:j}]),{kind:'pdf'})), i=await fails(()=>R.readFile(j.data,{kind:'image/jpeg'})); return [a.sure,has(a),a.pages[1].picture,/is a picture/.test(e[1]),i[0],made.filter(x=>!/pdf\\.worker/.test(x))]");
      assert.deepEqual(r, [true, [], true, true, "ReadError", []]);
    }),
  ]);
});
