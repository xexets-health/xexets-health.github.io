// Checking documents in the real screens, with invented reports.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

const SETUP = `const P=await import('/tests/papers.mjs'), pdf=(t=P.REPORT)=>new File([P.makePdf([{texts:t}])],'Referto.pdf'), scan=async(o)=>new File([(await P.makePhoto(o)).data],'Foto.jpg'), slow=async(f,ms=25000)=>{const t=Date.now();while(!f()){if(Date.now()-t>ms)throw new Error('waited too long on '+h()+': '+text());await w(50)}},
  choose=(sel,...files)=>{const i=document.querySelector(sel), d=new DataTransfer(); for(const f of files)d.items.add(f); i.files=d.files; i.dispatchEvent(new Event('change'))}, add=(...files)=>{go('Add'); choose('input[type=file]',...files)}, opened=()=>slow(()=>/^New|^Edit/.test(h())&&document.querySelector('.result')), rows=()=>[...document.querySelectorAll('.result')], ticks=()=>rows().filter(x=>x.querySelector('.tick')), press=(n,t)=>[...n.querySelectorAll('button')].find(x=>x.textContent.startsWith(t)).click(), waitingNow=()=>all('waiting').length, before=all('entry').length;`;
test("review", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  const run = async (tt, code) => (await page(tt))(SETUP + code);
  await Promise.all([
    t.test("a PDF: read, clear rows approved together, the rest one by one, then it's a record", async (tt) => {
      const r = await run(tt, `add(pdf()); await opened(); const out=[find('Date').value, find('Lab').value.startsWith('LABORATORIO AURORA'), ticks().length, waitingNow(), all('entry').length-before, /PROVA INVENTATA/.test(text())];
        send(); await w(300); out.push(/check/i.test(document.querySelector('.error[role=alert]:not(:empty)').innerText)); b('Approve ').click(); await w(50); const left=ticks().filter(x=>x.querySelector('.tick').getAttribute('aria-pressed')!=='true').map(x=>x.querySelector('input').value); out.push(left.includes('Ferritina'), left.length<4);
        for(const x of ticks()){const t=x.querySelector('.tick'); if(t.getAttribute('aria-pressed')!=='true'){ if(x.querySelector('.ask')) press(x,'1234'); t.click(); }} send(); await w(900); if(/^(New|Check)/.test(h())) send(); await slow(()=>document.querySelector('.facts')); const e=all('entry').find(x=>x.place.startsWith('LABORATORIO')); return [...out, e.date, all('result').filter(x=>x.entry===e.id).length, waitingNow(), e.files.length, all('text').length];`);
      assert.deepEqual(r, ["12 Nov 2026", true, 11, 1, 0, true, true, true, true, "2026-11-12", 11, 0, 1, 1]);
    }),
    t.test("a scan: nothing can be approved together, and every row has its picture", async (tt) => {
      const r = await run(tt, "add(await scan()); await opened(); await slow(()=>document.querySelectorAll('.strip canvas').length>=11); const c=document.querySelector('.strip canvas'); return [ticks().length, ticks().every(x=>x.querySelector('.tick').getAttribute('aria-pressed')==='false'), [...document.querySelectorAll('button')].some(x=>x.textContent.startsWith('Approve ')), c.width>c.height*3, /date/i.test(document.querySelector('.notice').innerText)]");
      assert.deepEqual(r, [11, true, false, true, true]);
    }),
    t.test("changing a row counts as checking it; removing one is enough too", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); const x=rows()[0], v=x.querySelectorAll('input')[1]; v.value='5,3'; v.dispatchEvent(new Event('input',{bubbles:true})); const n=ticks().length; press(rows()[1],'Remove'); return [x.querySelector('.tick').getAttribute('aria-pressed'), ticks().length===n-1]");
      assert.deepEqual(r, ["true", true]);
    }),
    t.test("locking halfway keeps the document and the ticks", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); rows()[0].querySelector('.tick').click(); await demo.keeper.lock(); await unlock(); await opened(); return [rows()[0].querySelector('.tick').getAttribute('aria-pressed'), rows()[2].querySelector('.tick').getAttribute('aria-pressed'), waitingNow()]");
      assert.deepEqual(r, ["true", "false", 1]);
    }),
    t.test("locking while it is being read: it's still waiting, and is read when opened again", async (tt) => {
      const r = await run(tt, "add(await scan()); await slow(()=>/Reading/.test(text())); await w(100); await demo.keeper.lock(); await w(300); const bare=document.querySelectorAll('canvas').length; await unlock(); const n=waitingNow(); go('Review'); press(document.querySelector('.rows'),'Foto'); await opened(); return [bare,n,ticks().length]");
      assert.deepEqual(r, [0, 1, 11]);
    }),
    t.test("leaving the check keeps it waiting; it can be filled in by hand, or deleted", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); go('Cancel'); if(/^Leave/.test(h())) { go('Discard'); } await slow(()=>/Referto/.test(h())); const n=waitingNow(); go('Fill it in'); await slow(()=>/^New|^Check/.test(h())); const none=ticks().length; go('Cancel'); if(/^Leave/.test(h())) go('Discard'); await slow(()=>/Referto/.test(h())); go('Delete'); await w(50); go('Delete'); await slow(()=>h()==='Review'); return [n,none,waitingNow()]");
      assert.deepEqual(r, [1, 0, 0]);
    }),
    t.test("several files wait separately, are counted on the tab, and photos can be joined in order", async (tt) => {
      const r = await run(tt, "add(await scan({long:900,texts:P.REPORT.slice(0,14)}), await scan({long:900,texts:P.REPORT.slice(14)}), pdf()); await slow(()=>waitingNow()===3&&/Review \\(3\\)/.test(text())); const el=()=>[...document.querySelectorAll('.rows li button')]; go('Join'); el()[2].click(); el()[1].click(); go('Join 2'); await slow(()=>waitingNow()===2); return all('waiting').map(x=>x.files.length).sort()");
      assert.deepEqual(r, [1, 2]);
    }),
    t.test("what wasn't understood is shown and can become a row", async (tt) => {
      const r = await run(tt, "add(pdf([...P.REPORT,[40,440,'12,5']])); await opened(); const n=ticks().length, has=/Not understood/.test(text()); go('Add as a row'); await w(50); return [has, ticks().length===n+1]");
      assert.deepEqual(r, [true, true]);
    }),
    t.test("a badly read unit is offered as a button, and tapping it settles the test too", async (tt) => {
      const r = await run(tt, "add(pdf(P.REPORT.map(([x,y,s])=>[x,y,s==='10^3/µL'?'1043/uL':s]))); await opened(); const x=rows()[0], unit=()=>x.querySelectorAll('input')[2].value, a=[unit(), /Which test/.test(x.innerText)]; press(x,'10^3'); return [...a, unit(), /Which test/.test(x.innerText), x.querySelector('.tick').getAttribute('aria-pressed')]");
      assert.deepEqual(r, ["1043/uL", true, "10^3/µL", false, "false"]);
    }),
    t.test("on a small phone, all tabs are on one line and row pictures are readable", async (tt) => {
      const js = await page(tt); await js.size(360, 760); const r = await js(`${SETUP} const tops=new Set([...document.querySelectorAll('.tabs button')].map(x=>x.getBoundingClientRect().top)); add(pdf()); await opened(); await slow(()=>document.querySelector('.strip canvas')); await w(100); const c=document.querySelector('.strip canvas').getBoundingClientRect(); return [tops.size, c.height>=24, document.documentElement.scrollWidth<=360]`);
      assert.deepEqual(r, [1, true, true]);
    }),
    t.test("exporting asks for the password, says it isn't encrypted, and offers the file to save", async (tt) => {
      const r = await run(tt, "const urls=[]; const mk=URL.createObjectURL; URL.createObjectURL=(x)=>{urls.push(x);return mk.call(URL,x)}; b('Settings').click(); await slow(()=>h()==='Settings'); go('Export everything'); const warned=/isn't encrypted/.test(text()); fill('Current password','not-the-password-9'); send(); await slow(()=>/isn't right/.test(text())); const none=urls.length; fill('Current password','demo-lantern-orbit-kiosk'); send(); await slow(()=>/Your copy is ready/.test(text())); go('Save'); await w(100); const zip=new Uint8Array(await urls[0].arrayBuffer()); return [warned,none,urls.length,zip[0],zip[1],/2 files/.test(text())]");
      assert.deepEqual(r, [true, 0, 1, 80, 75, true]);
    }),
    t.test("locking takes the export away, and a damaged original is named", async (tt) => {
      const r = await run(tt, "const f=[...demo.drive.files.keys()].filter(x=>x.startsWith('files/')); demo.drive.files.get(f[0]).bytes[70]^=1; b('Settings').click(); await slow(()=>h()==='Settings'); go('Export everything'); fill('Current password','demo-lantern-orbit-kiosk'); send(); await slow(()=>/not complete/.test(text())); const named=/Referto novembre|Paper copy/.test(text()); await demo.keeper.lock(); await w(100); return [named, /Save/.test(text())]");
      assert.deepEqual(r, [true, false]);
    }),
    t.test("locking while a document is being saved: it isn't called lost when it is there", async (tt) => {
      const r = await run(tt, "let free; demo.drive.fault=(op,path)=>{ if(op==='write'&&path.startsWith('files/')) demo.drive.hold=new Promise(r=>{free=r}); return null; }; add(pdf()); await slow(()=>waitingNow()===1); const lock=demo.keeper.lock(); await w(100); demo.drive.fault=()=>null; demo.drive.hold=null; free(); await lock; await unlock(); await slow(()=>document.querySelector('nav')); return [waitingNow(), /wasn't added/.test(text())]");
      assert.deepEqual(r, [1, false]);
    }),
    t.test("a reader that can't be loaded doesn't mark the document as unreadable", async (tt) => {
      const r = await run(tt, "const W0=Worker; globalThis.Worker=function(u,o){ if(!/ocr/.test(u)) return new W0(u,o); return {terminate(){},postMessage(){setTimeout(()=>this.onmessage({data:{type:'failed',loading:true}}))}} }; add(await scan()); await slow(()=>/connection/.test(text())); await w(200); return all('waiting').map(x=>x.state)");
      assert.deepEqual(r, ["unread"]);
    }),
    t.test("reading another attachment: rows checked before aren't asked again, and none is overwritten", async (tt) => {
      const r = await run(tt, "const f=await demo.keeper.attach({name:'Secondo.pdf',bytes:P.makePdf([{texts:[...P.REPORT,[40,440,'12,5']]}])}); const {saveEntry}=await import('/js/entries.js'); const at={file:'other',page:1,x:0,y:0,w:1,h:1}, row=(id,raw)=>({id,name:'Ferritina',raw,unit:'ng/mL',range:'',note:'',origin:'pdf',at}); await demo.keeper.save(r=>{saveEntry(r,{id:'old',kind:'lab',date:'12/11/2026',dateIs:'sample',title:'Vecchio',labels:[],place:'',person:'',text:'',files:[f],results:[row('old-left-0','88'),row('old-left-'+f.id.slice(0,8)+'-0','89'),row('old-'+f.id.slice(0,8)+'-r0','90')]},{})}); go('Timeline'); go('Vecchio'); go('Read the text'); await opened(); const n=ticks().length; go('Add as a row'); await w(50); const ids=demo.keeper.draft().results.map(x=>x.id); return [n, new Set(ids).size===ids.length, rows().filter(x=>/^8[89]$|^90$/.test(x.querySelectorAll('input')[1].value)).length]");
      assert.deepEqual(r, [11, true, 3]);
    }),
    t.test("without a name on the document, that is said", async (tt) => {
      const r = await run(tt, "add(pdf(P.REPORT.filter(x=>!/Paziente/.test(x[2])))); await opened(); return /whose report/.test(document.querySelector('.notice').innerText)"); assert.equal(r, true);
    }),
    t.test("another name than on earlier reports is pointed out", async (tt) => {
      const r = await run(tt, "await demo.keeper.save(r=>{r.items.patients={type:'setting',id:'patients',value:['Mario Rossi'],created:'2026-01-01',changed:'2026-01-01'}}); add(pdf()); await opened(); return /someone else/.test(document.querySelector('.notice').innerText)");
      assert.equal(r, true);
    }),
    t.test("an old attachment can be read; only what is missing is added", async (tt) => {
      const r = await run(tt, "const f=await demo.keeper.attach({name:'Vecchio.pdf',bytes:P.makePdf([{texts:P.REPORT}])}); const {saveEntry}=await import('/js/entries.js'); await demo.keeper.save(r=>{saveEntry(r,{id:'old',kind:'lab',date:'12/11/2026',dateIs:'sample',title:'Vecchio',labels:[],place:'',person:'',text:'',files:[f],results:[{id:'q1',name:'TSH',raw:'1,82',unit:'mUI/L',range:'',note:''}]},{})}); go('Timeline'); go('Vecchio'); go('Read the text'); await opened(); return [ticks().length, rows().length, /1 result is already/.test(document.querySelector('.notice').innerText)]");
      assert.deepEqual(r, [10, 12, true]);
    }),
    t.test("a damaged PDF says so and can still be kept", async (tt) => {
      const bad = "const x=P.makePdf([{texts:P.REPORT}]).slice(0,300); add(new File([x],'Rotto.pdf')); await slow(()=>/can't be opened|couldn't be read/.test(text())); go('Fill it in'); await slow(()=>/^New|^Check/.test(h())); return [waitingNow(), text().includes('Rotto.pdf')]";
      assert.deepEqual(await run(tt, bad), [1, true]);
    }),
    t.test("on a wide window the original stays beside the form", async (tt) => {
      const js = await page(tt); await js.size(1300, 900); assert.equal(await js(`${SETUP} add(pdf()); await opened(); await slow(()=>document.querySelector('.side canvas')); return !!document.querySelector('.sheet .result')`), true);
    }),
  ]);
});
