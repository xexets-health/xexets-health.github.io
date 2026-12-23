// Checking documents in the real screens, with invented reports.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

const SETUP = `const P=await import('/tests/papers.mjs'), pdf=(t=P.REPORT)=>new File([P.makePdf([{texts:t}])],'Referto.pdf'), scan=async(o)=>new File([(await P.makePhoto(o)).data],'Foto.jpg'), slow=async(f,ms=25000)=>{const t=Date.now();while(!f()){if(Date.now()-t>ms)throw new Error('waited too long on '+h()+': '+text());await w(50)}},
  choose=(sel,...files)=>{const i=document.querySelector(sel), d=new DataTransfer(); for(const f of files)d.items.add(f); i.files=d.files; i.dispatchEvent(new Event('change'))}, sent=()=>slow(()=>document.querySelector('li.file button')), phone=async()=>{(await import('/js/screens/frame.js')).app.device='iPhone'}, has=(t)=>[...document.querySelectorAll('#app button')].some(x=>x.textContent.startsWith(t)), filed=()=>slow(()=>document.querySelector('.facts')), state=()=>all('text').map(x=>x.state||'').sort().join(), attach=async(...files)=>{go('Add'); go('Blood test'); choose('input[type=file]',...files); await sent()}, add=async(...files)=>{await attach(...files); go('Fill in values')}, opened=()=>slow(()=>document.querySelector('.tick')), draftNow=()=>demo.keeper.draft(), rows=()=>[...document.querySelectorAll('.result')], ticks=()=>rows().filter(x=>x.querySelector('.tick')), press=(n,t)=>[...n.querySelectorAll('button')].find(x=>x.textContent.startsWith(t)).click(), waitingNow=()=>all('waiting').length, before=all('entry').length;`;
test("review", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  const run = async (tt, code) => (await page(tt))(SETUP + code);
  await Promise.all([
    t.test("a PDF: read, clear rows approved together, the rest one by one, then it's a record", async (tt) => {
      const r = await run(tt, `add(pdf()); await opened(); const out=[find('Date').value, find('Lab').value.startsWith('LABORATORIO AURORA'), ticks().length, waitingNow(), all('entry').length-before, /PROVA INVENTATA/.test(text())];
        send(); await w(300); out.push(/check/i.test(document.querySelector('.error[role=alert]:not(:empty)').innerText)); b('Approve ').click(); await w(50); const left=ticks().filter(x=>x.querySelector('.tick').getAttribute('aria-pressed')!=='true').map(x=>x.querySelector('input').value); out.push(left.includes('Ferritina'), left.length<4);
        for(const x of ticks()){const t=x.querySelector('.tick'); if(t.getAttribute('aria-pressed')!=='true'){ if(x.querySelector('.ask')) press(x,'1234'); t.click(); }} send(); await w(900); if(/^(New|Check)/.test(h())) send(); await slow(()=>document.querySelector('.facts')); const e=all('entry').find(x=>x.place.startsWith('LABORATORIO')); return [...out, e.date, all('result').filter(x=>x.entry===e.id).length, waitingNow(), e.files.length];`);
      assert.deepEqual(r, ["12 Nov 2026", true, 11, 0, 0, true, true, true, true, "2026-11-12", 11, 0, 1]);
    }),
    t.test("a scanned report: no values are offered; on the Mac its words can be scanned and then found", async (tt) => {
      const r = await run(tt, "await attach(await scan()); const form=has('Fill in values'); fill('Title','Foto referto'); send(); await filed(); const a=[/Needs scanning/.test(text()), has('Fill in values')]; go('Scan now'); await slow(()=>all('text').some(x=>x.state==='scanned')); await slow(()=>!/Needs scanning/.test(text())); go('Timeline'); fill('Search','paziente inventata'); await w(50); const li=[...document.querySelectorAll('.entries li')]; return [form, ...a, all('result').length, li.length, li[0].innerText.includes('Foto referto'), /paziente|inventata/i.test(li[0].querySelector('mark').textContent)]");
      assert.deepEqual([...r.slice(0, 3), ...r.slice(4)], [false, true, false, 1, true, true]);
    }),
    t.test("changing a row counts as checking it; removing one is enough too", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); const x=rows()[0], v=x.querySelectorAll('input')[1]; v.value='5,3'; v.dispatchEvent(new Event('input',{bubbles:true})); const n=ticks().length; press(rows()[1],'Remove'); return [x.querySelector('.tick').getAttribute('aria-pressed'), ticks().length===n-1]");
      assert.deepEqual(r, ["true", true]);
    }),
    t.test("locking halfway keeps the document and the ticks", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); rows()[0].querySelector('.tick').click(); await demo.keeper.lock(); await unlock(); await opened(); return [rows()[0].querySelector('.tick').getAttribute('aria-pressed'), rows()[2].querySelector('.tick').getAttribute('aria-pressed'), draftNow().files.length]");
      assert.deepEqual(r, ["true", "false", 1]);
    }),
    t.test("locking while scanning: it stops, nothing is lost, and it can be started again", async (tt) => {
      const r = await run(tt, "await attach(await scan()); fill('Title','Foto'); send(); await filed(); go('Scan now'); await slow(()=>/Scanning/.test(text())); await w(200); await demo.keeper.lock(); await w(300); const bare=/Scanning|Foto/.test(text()); await unlock(); const n=all('text').filter(x=>x.state==='scanned').length; go('Timeline'); go('Foto'); const again=has('Scan now'); go('Scan now'); await slow(()=>all('text').some(x=>x.state==='scanned')); return [bare,n,again]");
      assert.deepEqual(r, [false, 0, true]);
    }),
    t.test("a PDF that is just filed can be searched by its words at once, and its values filled in later", async (tt) => {
      const r = await run(tt, "await attach(pdf()); send(); await filed(); const id=all('entry').map(x=>x.id), a=[/date added/.test(text()), all('entry').length-before]; await slow(()=>all('text').some(x=>/AURORA/.test(x.text))); await w(100); a.push(/Needs scanning/.test(text())); const n=all('result').length; go('Fill in values'); await opened(); a.push(find('Date').value, ticks().length); for(const x of ticks()){ if(x.querySelector('.ask')) press(x,'1234'); const t=x.querySelector('.tick'); if(t.getAttribute('aria-pressed')!=='true') t.click(); } send(); await w(900); if(!document.querySelector('.facts')) send(); await filed(); a.push(all('entry').length-before, all('result').length-n, has('Fill in values')); go('Timeline'); fill('Search','inventata'); await w(50); a.push(document.querySelectorAll('.entries li').length, document.querySelector('.entries mark').textContent.toLowerCase()); return a");
      assert.deepEqual(r, [true, 1, false, "12 Nov 2026", 11, 1, 11, false, 1, "inventata"]);
    }),
    t.test("what was typed before reading is kept; only empty boxes are filled", async (tt) => {
      const r = await run(tt, "await attach(pdf()); fill('Date','1/2/2025'); fill('Title','Mio titolo'); fill('Test','Zonulina'); fill('Value','12'); go('Fill in values'); await opened(); return [find('Date').value, find('Title').value, find('Lab').value.startsWith('LABORATORIO'), rows().some(x=>x.querySelector('input').value==='Zonulina'&&!x.querySelector('.tick')), ticks().length]");
      assert.deepEqual(r, ["1/2/2025", "Mio titolo", true, true, 11]);
    }),
    t.test("a file removed after reading takes its unchecked rows with it", async (tt) => {
      const r = await run(tt, "add(pdf()); await opened(); const f=[...document.querySelectorAll('li.file')][0]; press(f,'Remove'); await w(50); return [ticks().length, document.querySelectorAll('li.file').length, !!document.querySelector('.notice')]");
      assert.deepEqual(r, [0, 0, false]);
    }),
    t.test("saving waits while values are being read, and reading can be stopped", async (tt) => {
      const r = await run(tt, "await attach(pdf()); const o=demo.keeper.openFile.bind(demo.keeper); demo.keeper.openFile=async f=>{await w(1500);return o(f)}; go('Fill in values'); await slow(()=>/Reading/.test(text())); send(); await w(100); const a=/still being read/.test(text()); go('Stop'); await w(50); send(); await filed(); return [a, all('entry').length-before]");
      assert.deepEqual(r, [true, 1]);
    }),
    t.test("documents left from the Review tab can still become records, from Overview", async (tt) => {
      const r = await run(tt, "const f=await demo.keeper.attach({name:'Prima.pdf',bytes:P.makePdf([{texts:P.REPORT}])}); const {addWaiting}=await import('/js/waiting.js'); await demo.keeper.save(r=>{addWaiting(r,[f],{id:'w1'})}); go('Timeline'); go('Overview'); go('1 document waiting'); press(document.querySelector('.sheet .rows, .side .rows'),'Prima'); go('Make it a record'); await sent(); fill('Title','Prima'); send(); await filed(); await slow(()=>all('text').some(x=>x.id==='text:'+f.id)); return [document.querySelectorAll('.tabs button').length, waitingNow(), all('entry').length-before]");
      assert.deepEqual(r, [4, 0, 1]);
    }),
    t.test("on the phone: attach, title, save; flagged for scanning, with no reading offered", async (tt) => {
      const r = await run(tt, "await phone(); go('Add'); const two=[has('Take a picture'),has('Attach')]; const shot=HTMLInputElement.prototype.click; let how; HTMLInputElement.prototype.click=function(){how=this.getAttribute('capture')}; go('Take a picture'); const cam=how, form=h(); choose('input[capture]',await scan({long:900})); await sent(); const name=document.querySelector('li.file').innerText; fill('Title','Da scansionare'); const offers=has('Fill in values')||has('Scan'); send(); await filed(); const page=[/Needs scanning/.test(text()), /on your Mac/.test(text()), has('Scan now'), /date added/.test(text())]; go('Timeline'); const row=[...document.querySelectorAll('.entries li')].find(x=>/Da scansionare/.test(x.innerText)).innerText; go('Overview'); const c=[...document.querySelectorAll('button')].find(x=>/need/.test(x.textContent)&&/scan/.test(x.textContent)); c.click(); await w(50); return [...two, cam, form, /Picture 1/.test(name), offers, ...page, /Needs scanning/.test(row), /Da scansionare/.test(text()), has('Scan')]");
      assert.deepEqual(r, [true, true, "environment", "New record", true, false, true, true, false, true, true, true, false]);
    }),
    t.test("on the phone a PDF's own words are found, but its values are not read", async (tt) => {
      const r = await run(tt, "await phone(); await attach(pdf()); const a=has('Fill in values'); fill('Title','Dal telefono'); send(); await filed(); await slow(()=>all('text').some(x=>/AURORA/.test(x.text))); await w(100); a||0; const b1=[has('Fill in values'),/Needs scanning/.test(text())]; b('Search').click(); fill('Search','prova inventata'); await w(50); return [a,...b1,document.querySelectorAll('.entries li').length, !!document.querySelector('.entries mark')]");
      assert.deepEqual(r, [false, false, false, 1, true]);
    }),
    t.test("a quick record can get a type and typed values", async (tt) => {
      const r = await run(tt, "HTMLInputElement.prototype.click=()=>{}; go('Add'); go('Attach'); choose('input[type=file]',pdf()); await sent(); const none=rows().length; fill('Notes','portare al medico'); go('Type in values'); if(find('Notes').value!=='portare al medico') throw new Error('note lost'); fill('Test','Zonulina'); fill('Value','12'); [...document.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='own')).value='own'; const s=[...document.querySelectorAll('select')].find(x=>x.value==='own'); s.dispatchEvent(new Event('change')); const t=find('Type'); t.value='lab'; t.dispatchEvent(new Event('change')); send(); await filed(); const e=all('entry').find(x=>x.files?.some(f=>f.name==='Referto.pdf')); return [none, e.kind, all('result').filter(x=>x.entry===e.id).map(x=>x.raw)]");
      assert.deepEqual(r, [0, "lab", ["12"]]);
    }),
    t.test("a search says when files that aren't scanned yet may hide something", async (tt) => {
      const r = await run(tt, "await attach(await scan({long:900})); fill('Title','x'); send(); await filed(); go('Timeline'); const a=/can't be found yet/.test(text()); fill('Search','niente'); await w(50); return [a,/can't be found yet/.test(text())]"); assert.deepEqual(r, [false, true]);
    }),
    t.test("everything that needs scanning can be scanned in one go", async (tt) => {
      const r = await run(tt, "await attach(await scan({long:1400,texts:P.REPORT.slice(0,26)}), await scan({long:1400,texts:P.REPORT.slice(26)})); fill('Title','Due'); send(); await filed(); go('Overview'); [...document.querySelectorAll('button')].find(x=>/need/.test(x.textContent)&&/scan/.test(x.textContent)).click(); go('Scan'); await slow(()=>all('text').filter(x=>x.state==='scanned').length>=2,50000); return all('text').filter(x=>x.state==='scanned').length>=2");
      assert.equal(r, true);
    }),
    t.test("a scan inside a PDF is flagged, and text a scanner left in it is searchable meanwhile", async (tt) => {
      const r = await run(tt, "const j=await P.makePhoto({long:900}); await attach(new File([P.makePdf([{texts:P.REPORT,jpeg:j,hidden:true}])],'Nascosto.pdf')); fill('Title','x'); send(); await filed(); await slow(()=>all('text').some(x=>/AURORA/.test(x.text))); await w(100); const t=all('text').find(x=>/AURORA/.test(x.text)); return [t.state, /Needs scanning/.test(text()), has('Fill in values')]"); assert.deepEqual(r, ["scan", true, false]);
    }),
    t.test("what wasn't understood is shown and can become a row", async (tt) => {
      const r = await run(tt, "add(pdf([...P.REPORT,[40,440,'12,5']])); await opened(); const n=ticks().length, unclear=/Not understood/.test(text()); go('Add as a row'); await w(50); return [unclear, ticks().length===n+1]");
      assert.deepEqual(r, [true, true]);
    }),
    t.test("a badly read unit is offered as a button, and tapping it settles the test too", async (tt) => {
      const r = await run(tt, "add(pdf(P.REPORT.map(([x,y,s])=>[x,y,s==='10^3/µL'?'1043/uL':s]))); await opened(); const x=rows()[0], unit=()=>x.querySelectorAll('input')[2].value, a=[unit(), /Which test/.test(x.innerText)]; press(x,'10^3'); return [...a, unit(), /Which test/.test(x.innerText), x.querySelector('.tick').getAttribute('aria-pressed')]");
      assert.deepEqual(r, ["1043/uL", true, "10^3/µL", false, "false"]);
    }),
    t.test("on a small phone, all tabs are on one line and row pictures are readable", async (tt) => {
      const js = await page(tt); await js.size(360, 760); const r = await js(`${SETUP} const tops=new Set([...document.querySelectorAll('.tabs button')].map(x=>x.getBoundingClientRect().top)); await attach(pdf()); const oneLine=document.querySelector('.file .title').getBoundingClientRect().height<30; go('Fill in values'); await opened(); await slow(()=>document.querySelector('.strip canvas')); await w(100); const c=document.querySelector('.strip canvas').getBoundingClientRect(); return [tops.size, oneLine, c.height>=24, document.documentElement.scrollWidth<=360]`);
      assert.deepEqual(r, [1, true, true, true]);
    }),
    t.test("exporting asks for the password, says it isn't encrypted, and offers the file to save", async (tt) => {
      const r = await run(tt, "const urls=[]; const mk=URL.createObjectURL; URL.createObjectURL=(x)=>{urls.push(x);return mk.call(URL,x)}; b('Settings').click(); await slow(()=>h()==='Settings'); go('Export everything'); const warned=/isn't encrypted/.test(text()); fill('Current password','not-the-password-9'); send(); await slow(()=>/isn't right/.test(text())); const none=urls.length; fill('Current password','demo-lantern-orbit-kiosk'); send(); await slow(()=>/Your copy is ready/.test(text())); go('Save'); await w(100); const zip=new Uint8Array(await urls[0].arrayBuffer()); return [warned,none,urls.length,zip[0],zip[1],/2 files/.test(text())]");
      assert.deepEqual(r, [true, 0, 1, 80, 75, true]);
    }),
    t.test("locking takes the export away, and a damaged original is named", async (tt) => {
      const r = await run(tt, "const f=[...demo.drive.files.keys()].filter(x=>x.startsWith('files/')); demo.drive.files.get(f[0]).bytes[70]^=1; b('Settings').click(); await slow(()=>h()==='Settings'); go('Export everything'); fill('Current password','demo-lantern-orbit-kiosk'); send(); await slow(()=>/not complete/.test(text())); const named=/Referto novembre|Paper copy/.test(text()); await demo.keeper.lock(); await w(100); return [named, /Save/.test(text())]");
      assert.deepEqual(r, [true, false]);
    }),
    t.test("a scanner that can't be loaded says so, and the file stays flagged", async (tt) => {
      const r = await run(tt, "const W0=Worker; globalThis.Worker=function(u,o){ if(!/ocr/.test(u)) return new W0(u,o); return {terminate(){},postMessage(){setTimeout(()=>this.onmessage({data:{type:'failed',loading:true}}))}} }; await attach(await scan()); send(); await filed(); go('Scan now'); await slow(()=>/connection/.test(text())); return [/Needs scanning/.test(text()), has('Scan now')]");
      assert.deepEqual(r, [true, true]);
    }),
    t.test("reading another attachment: rows checked before aren't asked again, and none is overwritten", async (tt) => {
      const r = await run(tt, "const f=await demo.keeper.attach({name:'Secondo.pdf',bytes:P.makePdf([{texts:[...P.REPORT,[40,440,'12,5']]}])}); const {saveEntry}=await import('/js/entries.js'); const at={file:'other',page:1,x:0,y:0,w:1,h:1}, row=(id,raw)=>({id,name:'Ferritina',raw,unit:'ng/mL',range:'',note:'',origin:'pdf',at}); await demo.keeper.save(r=>{saveEntry(r,{id:'old',kind:'lab',date:'12/11/2026',dateIs:'sample',title:'Vecchio',labels:[],place:'',person:'',text:'',files:[f],results:[row('old-left-0','88'),row('old-left-'+f.id.slice(0,8)+'-0','89'),row('old-'+f.id.slice(0,8)+'-r0','90')]},{})}); go('Timeline'); await (await import('/js/screens/texts.js')).findText(); go('Vecchio'); await slow(()=>has('Fill in values')); go('Fill in values'); await opened(); const n=ticks().length; go('Add as a row'); await w(50); const ids=demo.keeper.draft().results.map(x=>x.id); return [n, new Set(ids).size===ids.length, rows().filter(x=>/^8[89]$|^90$/.test(x.querySelectorAll('input')[1].value)).length]");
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
      const r = await run(tt, "const f=await demo.keeper.attach({name:'Vecchio.pdf',bytes:P.makePdf([{texts:P.REPORT}])}); const {saveEntry}=await import('/js/entries.js'); await demo.keeper.save(r=>{saveEntry(r,{id:'old',kind:'lab',date:'12/11/2026',dateIs:'sample',title:'Vecchio',labels:[],place:'',person:'',text:'',files:[f],results:[{id:'q1',name:'TSH',raw:'1,82',unit:'mUI/L',range:'',note:''}]},{})}); go('Timeline'); await (await import('/js/screens/texts.js')).findText(); go('Vecchio'); await slow(()=>has('Fill in values')); go('Fill in values'); await opened(); return [ticks().length, rows().length, /1 result is already/.test(document.querySelector('.notice').innerText)]");
      assert.deepEqual(r, [10, 12, true]);
    }),
    t.test("a damaged PDF can still be filed, and isn't tried again and again", async (tt) => {
      assert.deepEqual(await run(tt, "const x=P.makePdf([{texts:P.REPORT}]).slice(0,300); await attach(new File([x],'Rotto.pdf')); send(); await filed(); await slow(()=>all('text').some(x=>x.state==='failed')); await w(100); return [all('entry').length-before, /couldn't be read/.test(text()), /Needs scanning/.test(text())]"), [1, true, false]);
    }),
    t.test("on a wide window the original stays beside the form", async (tt) => {
      const js = await page(tt); await js.size(1300, 900); assert.equal(await js(`${SETUP} add(pdf()); await opened(); await slow(()=>document.querySelector('.side canvas')); return !!document.querySelector('.sheet .result')`), true);
    }),
  ]);
});
