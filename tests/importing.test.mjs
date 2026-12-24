// The Import page in the Mac app, with a stand-in for OneNote and invented notes.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./tidyup.test.mjs";

const G = "https://graph.microsoft.com/v1.0/users('x@example.com')/onenote/resources";
const HTML = { p1: `<html><head><title>Visita 12/11/2025</title></head><body><div><p>Dolore al&nbsp;ginocchio</p><ul><li>riposo</li><li>ghiaccio</li></ul><table><tr><td>Peso</td><td>70 kg</td></tr></table><p data-tag="to-do:completed">Chiamare</p><p><a href="https://example.com/x">Link</a><br/>fine</p><img src="${G}/i1/$value" data-fullres-src="${G}/i1big/$value" data-fullres-src-type="image/png" /><script>globalThis.bad=1</script><img src="x" onerror="globalThis.bad=2" /></div></body></html>`,
  p2: `<html><head><title>Esami</title></head><body><object data-attachment="Referto &amp; note.pdf" type="application/pdf" data="${G}/f1/$value"></object><img data-fullres-src="${G}/i2/$value" src="${G}/i2/$value" data-options="printout" data-index="0" /><object data-attachment="Lettera.docx" data="${G}/f2/$value"></object><!-- InkNode is not supported --></body></html>`,
  p3: `<html><head><title>Terza</title></head><body><p>terza nota</p></body></html>` };
export const NOTES = `${STUB} globalThis.asked=[]; globalThis.notesSigned=false; { const was=webkit.messageHandlers.mac.postMessage; webkit.messageHandlers.mac.postMessage=async(m)=>{ if(m.do==='notesSignIn'){ if(globalThis.refuse) throw new Error('cancelled'); notesSigned=true; sent.push(m.do); return null; } if(m.do==='notesForget') notesSigned=false; if(m.do==='notesReady') return notesSigned; return was(m); }; }
  const F2=globalThis.fetch, html=${JSON.stringify(HTML)}; globalThis.fetch=async(u,o)=>{ if(u!=='/mac/onenote') return F2(u,o); const q=decodeURIComponent(o.headers['X-Path']); asked.push(q); await globalThis.gate; if(globalThis.off) return new Response('',{status:502}); const J=(v)=>new Response(JSON.stringify(v));
    if(q.startsWith('/me/onenote/notebooks?')) return J({value:[{id:'n1',displayName:'Salute'},{id:'n2',displayName:'Ricette'}]}); if(q.includes('/n1/sections')) return J({value:[{id:'s1',displayName:'Ortopedia'}]}); if(q.includes('/n2/sections')) return J({value:[{id:'s9',displayName:'Dolci'}]}); if(q.includes('sectionGroups')) return J({value:[]});
    if(q.includes('/s1/pages')) return J({value:['p1','p2','p3'].map((id,i)=>({id,title:['Visita 12/11/2025','Esami','Terza'][i],createdDateTime:'2024-05-0'+(i+1)+'T10:00:00Z'}))}); const p=q.match(/pages\\/(p\\d)\\/content/); if(p) return globalThis.broken===p[1]?new Response('',{status:404}):new Response(html[p[1]]);
    if(q.includes('/i1big/')||q.includes('/i2/')) return new Response(demo.samplePhoto()); if(q.includes('/f1/')) return new Response(demo.samplePdf('Referto inventato')); if(q.includes('/f2/')) return new Response(new Uint8Array([80,75,3,4,1,1])); return new Response('',{status:404}); };`;
export const HELP = `const got=()=>Object.values(rec().items).filter(i=>i.type==='entry'&&!i.deleted&&/^import-/.test(i.id)), openIt=async()=>{ go('Settings'); await until(()=>h()==='Settings'); go('Import notes'); await until(()=>h()==='Import notes'); }, list=async()=>{ await openIt(); go('Sign in to OneNote'); await until(()=>text().includes('Salute')); go('Salute'); await until(()=>text().includes('Ortopedia')); find('Ortopedia').click(); go('Show the notes'); await until(()=>text().includes('Terza')); };`;

test("import from OneNote", { skip: process.env.PICTURES ? "only pictures" : !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, before = NOTES) => { const js = await page(tt, "/?demo=records", before); await js.size(1300, 850); return js(HELP + code); };
  await Promise.all([
    t.test("chosen notes become records with their text, files, date and tag", async (tt) => {
      const r = await run(tt, "await list(); const o=[asked.some(q=>q.includes('n2')||q.includes('s9')), document.querySelector('.sheet').innerText.includes('12 Nov 2025')]; go('Import 3 notes'); await until(()=>text().includes('3 notes imported')); const e=got().sort((a,b)=>a.title<b.title?-1:1), [ex,te,vi]=e; o.push(e.map(x=>[x.title,x.date,x.kind,x.labels]), vi.text, vi.files.length, ex.files.map(f=>[f.name,f.kind]), ex.text, /Lettera.docx/.test(text()), /handwriting/.test(text()), globalThis.bad===undefined); return o");
      assert.deepEqual(r.slice(0, 2), [false, true]);
      assert.deepEqual(r[2], [["Esami", "2024-05-02", "lab", ["Ortopedia"]], ["Terza", "2024-05-03", "note", ["Ortopedia"]], ["Visita 12/11/2025", "2025-11-12", "visit", ["Ortopedia"]]]);
      assert.equal(r[3], "Dolore al ginocchio\n- riposo\n- ghiaccio\nPeso  70 kg\n[x] Chiamare\nLink (https://example.com/x)\nfine"); assert.equal(r[4], 1);
      assert.deepEqual(r[5], [["Referto & note.pdf", "pdf"]]); assert.match(r[6], /Not imported: Lettera\.docx/); assert.deepEqual(r.slice(7), [true, true, true]);
    }),
    t.test("unticked notes stay out, imported ones aren't offered again, and undo removes the batch", async (tt) => {
      const r = await run(tt, "await list(); find('Terza').click(); go('Import 2 notes'); await until(()=>text().includes('2 notes imported')); const o=[got().length]; go('Import more'); await until(()=>text().includes('Ortopedia')); if(!find('Ortopedia').checked) find('Ortopedia').click(); go('Show the notes'); await until(()=>text().includes('Terza')); o.push(b('Import 1 note').textContent, /2 are already here/.test(text())); go('Back'); await w(50); go('Back'); await w(50); go('Back'); await until(()=>h()==='Import notes'); [...document.querySelectorAll('.rows button')].find(x=>/2 notes/.test(x.textContent)).click(); await w(50); go('Undo this import'); await w(20); go('Undo this import'); await until(()=>got().length===0); return o");
      assert.deepEqual(r, [2, "Import 1 note", true]);
    }),
    t.test("a note that fails is listed, saved nowhere, and the rest goes on", async (tt) => {
      const r = await run(tt, "globalThis.broken='p2'; await list(); go('Import 3 notes'); await until(()=>text().includes('2 notes imported')); return [got().map(x=>x.title).sort(), /Esami/.test(text())]"); assert.deepEqual(r, [["Terza", "Visita 12/11/2025"], true]);
    }),
    t.test("without a connection it stops, says so, and goes on later", async (tt) => {
      const r = await run(tt, "await list(); globalThis.off=true; go('Import 3 notes'); await until(()=>/connection/.test(text())); const o=[got().length]; globalThis.off=false; go('Go on'); await until(()=>text().includes('3 notes imported')); return [...o, got().length]"); assert.deepEqual(r, [0, 3]);
    }),
    t.test("locking stops it at once, and nothing of the notes stays on the page", async (tt) => {
      const r = await run(tt, "await list(); let free; globalThis.gate=new Promise(r=>{free=r}); go('Import 3 notes'); await w(50); await macEvent('lock'); await until(()=>h()==='Locked'); free(); await w(300); const o=[document.body.textContent.includes('Terza')]; await unlock(); o.push(got().length); return o"); assert.deepEqual(r, [false, 0]);
    }),
    t.test("stop ends after the current note; Finish forgets the sign-in", async (tt) => {
      const r = await run(tt, "await list(); let free; globalThis.gate=new Promise(r=>{free=r}); go('Import 3 notes'); await until(()=>text().includes('1 of 3')); go('Stop'); free(); await until(()=>/1 note imported/.test(text())); const o=[got().length]; go('Finish'); await w(50); o.push(notesSigned); return o"); assert.deepEqual(r, [1, false]);
    }),
    t.test("the first time only the 10 newest are ticked; the tag can be changed; a section with a password is named", async (tt) => {
      const many = NOTES + ` { const f=globalThis.fetch; globalThis.fetch=async(u,o)=>{ const q=u==='/mac/onenote'?decodeURIComponent(o.headers['X-Path']):''; const J=(v)=>new Response(JSON.stringify(v)); if(q.includes('/n1/sections')) return J({value:[{id:'s1',displayName:'Ortopedia'},{id:'s8',displayName:'Privato'}]}); if(q.includes('/s8/pages')) return new Response('',{status:403}); if(q.includes('/s1/pages')) return J({value:Array.from({length:12},(_,i)=>({id:'q'+i,title:'Nota '+(i+1),createdDateTime:'2024-05-'+String(i+1).padStart(2,'0')+'T10:00:00Z'}))}); if(/pages\\/q\\d+/.test(q)) return new Response('<html><body><p>uno</p></body></html>'); return f(u,o); }; }`;
      const r = await run(tt, "await openIt(); go('Sign in to OneNote'); await until(()=>text().includes('Salute')); go('Salute'); await until(()=>text().includes('Ortopedia')); find('Ortopedia').click(); find('Privato').click(); go('Show the notes'); await until(()=>text().includes('Nota 12')); const o=[b('Import 10 notes').textContent, find('Nota 2').checked, find('Nota 3').checked, /Privato/.test(text())&&/Remove Password/.test(text()), notesSigned]; fill('Tag for the notes','Ginocchio'); go('Import 10'); await until(()=>text().includes('10 notes imported')); return [...o, got().every(x=>x.labels.join()==='Ginocchio'), got().some(x=>x.title==='Nota 2')]", many);
      assert.deepEqual(r, ["Import 10 notes", false, true, true, true, true, false]);
    }),
    t.test("lists in lists, numbers, printouts, blank lines and odd links", async (tt) => {
      const html = `<html><head><title>T</title></head><body><div><h1>Uno</h1><ol><li>primo<ul><li>dentro</li></ul></li><li>secondo</li></ol><br/><p>a</p><p></p><p></p><p></p><p>b <a href="onenote:x">qui</a> <a href="https://e.it">https://e.it</a></p><table><tr><td><p>x</p><p>y</p></td><td>z</td></tr></table></div><img src="${G}/1/$value" data-options="printout"/><img src="https://elsewhere.example/x.png"/></body></html>`;
      const js = await page(tt, "/?demo=records"), r = await js(`const {readPage}=await import('/js/onenote.js'); return readPage(${JSON.stringify(html)})`);
      assert.deepEqual(r, { text: "Uno\n1. primo\n  - dentro\n2. secondo\n\na\n\nb qui https://e.it\nx y  z", files: [{ url: `${G}/1/$value`, name: "Picture 1" }], ink: false });
    }),
    t.test("the words in imported PDFs can be found right away, and pictures get scanned", async (tt) => {
      const r = await run(tt, "await list(); go('Import 3 notes'); await until(()=>text().includes('3 notes imported')); await until(()=>Object.values(rec().items).some(i=>i.type==='text'&&/Referto inventato/.test(i.text))); await until(()=>sent.includes('scanPage')); return h()"); assert.equal(r, "Import finished");
    }),
    t.test("only locked sections: says what to do, and they open once the password is gone", async (tt) => {
      const locked = NOTES + ` { const f=globalThis.fetch; globalThis.shut=true; globalThis.fetch=async(u,o)=>u==='/mac/onenote'&&shut&&decodeURIComponent(o.headers['X-Path']).includes('/s1/pages')?new Response('',{status:403}):f(u,o); }`;
      const r = await run(tt, "await openIt(); go('Sign in to OneNote'); await until(()=>text().includes('Salute')); go('Salute'); await until(()=>text().includes('Ortopedia')); find('Ortopedia').click(); go('Show the notes'); await until(()=>text().includes('Remove Password')); const o=[/nothing left/.test(text())]; shut=false; go('Try again'); await until(()=>text().includes('Terza')); return [...o, b('Import').textContent]", locked);
      assert.deepEqual(r, [false, "Import 3 notes"]);
    }),
    t.test("a cancelled sign-in is no drama, and a browser doesn't offer importing", async (tt) => {
      const r = await run(tt, "globalThis.refuse=true; await openIt(); go('Sign in to OneNote'); await until(()=>/didn't finish/.test(text())); return h()"); assert.equal(r, "Import notes");
      const js = await page(tt, "/?demo=records"); assert.equal(await js("go('Settings'); await until(()=>h()==='Settings'); return text().includes('Import notes')"), false);
    }),
  ]);
});
