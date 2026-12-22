// Drives the real screens in ?demo with a Chromium test browser, if one is installed. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readdirSync, mkdtempSync, rmSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const root = decodeURIComponent(new URL("../", import.meta.url).pathname), base = join(homedir(), "Library/Caches/ms-playwright");
const find = () => {
  if (!existsSync(base)) return null;
  for (const d of readdirSync(base).filter((x) => x.startsWith("chromium_headless_shell")).sort().reverse()) for (const e of readdirSync(join(base, d))) { const p = join(base, d, e, "chrome-headless-shell"); if (existsSync(p)) return p; }
  return null;
};
const bin = process.env.CHROMIUM || find(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let browser, server, profile, port, opening = Promise.resolve();

/** Opens the demo in a page of its own and signs in. js() runs code there, with a few helpers. */
async function page(t, path = "/?demo=records") {
  // One at a time: with dozens at the same instant, the browser refuses some.
  const target = await (opening = opening.then(async () => await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`http://localhost:${server.address().port}${path}`)}`, { method: "PUT" })).json()));
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
  await new Promise((r) => { ws.onopen = r; }); ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
  const cmd = (method, params) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (code) => { const { result: r } = await cmd("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  Object.assign(js, {
    size: (width, height = 800) => cmd("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    click: async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); },
    type: (text) => cmd("Input.insertText", { text }),
    key: async (key, n = 1) => { const k = { Enter: [13, "\r"], Tab: [9, ""], Escape: [27, ""], ",": [188, ","], Backspace: [8, ""] }[key]; for (; n; n--) for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: k[0], ...(k[1] && type === "keyDown" ? { text: k[1] } : {}) }); },
  });
  t.after(async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); });
  if (!path.includes("demo")) { for (let i = 0; i < 60 && !await js("return !!document.querySelector('h1')"); i++) await sleep(100); return js; }
  for (let i = 0; i < 60 && !await js("return !!globalThis.demo && !!document.querySelector('h1')"); i++) await sleep(100);
  await js(`Object.assign(globalThis, {
    w: (ms) => new Promise((r) => setTimeout(r, ms)), h: () => document.querySelector('h1').textContent, text: () => document.querySelector('#app').innerText,
    b: (t) => { const x = [...document.querySelectorAll('#app button')].find((e) => (e.getAttribute('aria-label') || e.textContent).startsWith(t)); if (!x) throw new Error('no button ' + t + ' on ' + h()); return x; },
    put: (i, v) => { const e = document.querySelectorAll('.sheet input:not([hidden]),.sheet textarea')[i]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); },
    send: () => document.querySelector('form').requestSubmit(), go: (t) => b(t).click(),
    find: (t, n = 0) => { const l = [...document.querySelectorAll('#app label')].filter((e) => e.textContent.startsWith(t))[n]; if (!l) throw new Error('no field ' + t + ' on ' + h()); return document.getElementById(l.htmlFor); },
    fill: (t, v, n) => { const e = find(t, n); e.value = v; for (const x of ['input', 'change']) e.dispatchEvent(new Event(x, { bubbles: true })); },
    note: () => { go('Add'); go('Note'); }, rec: () => demo.keeper.records, all: (t) => Object.values(rec().items).filter((i) => i.type === t && !i.deleted),
    until: async (f) => { for (let i = 0; i < 80; i++) { if (f()) return; await w(50); } throw new Error('waited too long on ' + h() + ': ' + text()); },
    unlock: async (p = 'demo-lantern-orbit-kiosk') => { await until(() => h() === 'Locked' && document.querySelector('form')); put(0, p); send(); await until(() => h() !== 'Locked'); },
    hold: () => { let go; demo.drive.hold = new Promise((r) => { go = r; }); return () => { demo.drive.hold = null; go(); }; },
  }); await unlock();`);
  return js;
}

test("screens", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  const types = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/json" };
  server = createServer((q, r) => { const p = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": types[p.split(".").pop()] || "text/plain" }); r.end(readFileSync(p)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  profile = mkdtempSync(join(tmpdir(), "screens-"));
  browser = spawn(bin, ["--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  port = await new Promise((ok, no) => { let s = ""; browser.stderr.on("data", (d) => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)\/devtools/); if (m) ok(m[1]); }); setTimeout(() => no(new Error("browser didn't start")), 15000).unref(); });

  await Promise.all([
    t.test("locking clears the page at once, even when OneDrive is slow", async (t) => {
      const js = await page(t); assert.match(await js("go('Timeline'); return text()"), /Dentist/);
      assert.deepEqual(await js("hold(); await demo.keeper.lock(); return [document.documentElement.outerHTML.includes('Dentist'), document.documentElement.classList.contains('locked')]"), [false, true]);
    }),
    t.test("a screen that finishes after locking isn't shown", async (t) => {
      const js = await page(t);
      const r = await js("b('Settings').click(); await until(()=>h()==='Settings'); b('Make a new').click(); put(0,'demo-lantern-orbit-kiosk'); const free=hold(); send(); await w(50); await demo.keeper.lock(); free(); await w(1500); return [h(), document.querySelector('.code')===null]");
      assert.deepEqual(r, ["Locked", true]);
    }),
    t.test("typing can't continue into a note that is being saved, and nothing is lost", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("note(); fill('Note','first'); const free=hold(); send(); await w(50); const ro=!!find('Note').closest('[inert]'); free(); await until(()=>h()==='first'); return [ro, all('entry').some(e=>e.text==='first')]"), [true, true]);
    }),
    t.test("save, lock, unlock and keep typing: the old save doesn't close the note", async (t) => {
      const js = await page(t);
      const r = await js("note(); fill('Note','first'); const free=hold(); send(); await w(100); await demo.keeper.lock(); const h1=demo.drive.hold; demo.drive.hold=null; await unlock(); if (!document.querySelector('textarea')) note(); fill('Note','first and more'); free(); await w(500); return [document.querySelector('textarea')?.value]");
      assert.deepEqual(r, ["first and more"]);
    }),
    t.test("typing is kept within about a second, without locking", async (t) => {
      const js = await page(t); assert.deepEqual(await js("note(); fill('Note','kept'); await w(1600); return (await demo.keeper.loadDraft())?.text"), "kept");
    }),
    t.test("an unfinished note is offered again after repairing the records", async (t) => {
      const js = await page(t);
      const r = await js("note(); fill('Note','half'); await demo.keeper.lock(); await demo.drive.remove('records.bin'); await unlock(); const a=h(); b('Put back').click(); await until(()=>h()!==a); return [a, h(), document.querySelector('textarea')?.value]");
      assert.deepEqual(r, ["The records file is missing", "New note", "half"]);
    }),
    t.test("work begun before locking doesn't change the screen after opening again", async (t) => {
      const js = await page(t);
      const r = await js("b('Settings').click(); await until(()=>h()==='Settings'); b('Change password').click(); put(0,'demo-lantern-orbit-kiosk'); put(1,'marble-tundra-pickle'); put(2,'marble-tundra-pickle'); const W=demo.drive.write.bind(demo.drive); let go2; const g=new Promise(r=>go2=r); demo.drive.write=async(...a)=>{const r=await W(...a); if(a[0]==='vault.json') await g; return r}; send(); await until(()=>demo.drive.files.get('vault.json').etag!=='v2' && demo.drive.history.get('vault.json').length>1); await demo.keeper.lock(); await until(()=>document.querySelector('form')); await unlock('marble-tundra-pickle'); note(); fill('Note','typing'); go2(); await w(500); return [h(), document.querySelector('textarea')?.value]");
      assert.deepEqual(r, ["New note", "typing"]);
    }),
    t.test("notes kept from an earlier password are mentioned before removing this device's data", async (t) => {
      const js = await page(t);
      assert.match(await js("Object.defineProperty(demo.keeper,'archived',{value:{at:new Date().toISOString()},configurable:true}); b('Settings').click(); await until(()=>h()==='Settings'); b('Remove my data').click(); return text()"), /earlier password will be lost/);
    }),
    t.test("a second tab says the app is already open, and opens once the first is closed", async (t) => {
      let close; const first = await page({ after: (f) => { close = f; } }, "/"); assert.match(await first("return document.querySelector('h1').textContent"), /Your medical records/);
      const second = await page(t, "/"); assert.match(await second("return document.querySelector('h1').textContent"), /another tab/);
      await close(); await second("[...document.querySelectorAll('button')].find(b=>b.textContent==='Try again').click()"); await sleep(1500);
      assert.match(await second("return document.querySelector('h1').textContent"), /Your medical records/);
    }),
    t.test("a window left for another one locks; using it again in time doesn't", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("const o=[]; demo.keeper.session.hiddenMs=600; dispatchEvent(new Event('blur')); await w(200); dispatchEvent(new Event('focus')); await w(800); o.push(demo.keeper.unlocked); dispatchEvent(new Event('blur')); await w(200); document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); await w(800); o.push(demo.keeper.unlocked); dispatchEvent(new Event('blur')); await w(1200); o.push(demo.keeper.unlocked, h()); return o"), [true, true, false, "Locked"]);
    }),
    t.test("Overview: health first, then the latest blood test, flags, pins and the rest", async (t) => {
      const js = await page(t);
      const r = await js("document.querySelectorAll('details').forEach(d=>{d.open=true}); return [h(), [...document.querySelectorAll('.sheet h2, .sheet summary')].map(e=>e.innerText.replace(/\\s+/g,' ').trim()), text()]");
      assert.equal(r[0], "Overview"); assert.deepEqual(r[1].slice(0, 3), ["Outside the lab's range", "Pinned", "All other tests"]); assert.match(r[1][3], /^Blood count 2$/);
      const s = r[2].replace(/\s+/g, " "); assert.match(s, /Allergies Penicillin.*Medications Vitamin D3, 1000 IU, daily.*Conditions None recorded.*Vaccinations Tetanus, 9 May 2022/); assert.match(s, /Latest blood test 12 Nov 2026, Laboratorio Aurora\. 7 results, 2 flagged/); assert.match(s, /LDL cholesterol.*138 mg\/dL ▲ High.*Vitamin D.*18,6 \* ng\/mL ▼ Low.*Pinned.*TSH.*2,10 mUI\/L/); assert.match(s, /14 Mar 2023, 3 years old/);
      assert.equal(await js("b('Latest blood test').click(); return h()"), "Blood test, Laboratorio Aurora");
    }),

    t.test("Timeline: filters by type and tag, search in either language, and one button to clear", async (t) => {
      const js = await page(t), titles = "[...document.querySelectorAll('.entries .title')].map(e=>e.textContent)";
      assert.deepEqual(await js(`go('Timeline'); const o=[]; go('Scan report'); o.push(${titles}.length, b('Scan report').getAttribute('aria-pressed')); go('Scan report'); go('Yearly check'); o.push(${titles}); go('Clear'); o.push(${titles}.length); fill('Search','platelets'); o.push(${titles}); fill('Search','ginocchio'); o.push(text().includes('Nothing matches')); return o`),
        [1, "true", ["Visit, Dr Ellis", "Blood test, Harbour Clinic"], 9, ["Blood test, Laboratorio Aurora", "Blood test, Harbour Clinic", "Blood test, Laboratorio Aurora"], true]);
      assert.deepEqual(await js("fill('Search','dentist'); await demo.keeper.lock(); await unlock(); go('Timeline'); return find('Search').value"), "");
    }),
    t.test("on a phone, Back returns to the same place in the list", async (t) => {
      const js = await page(t); await js.size(390, 500);
      const r = await js("go('Timeline'); scrollTo(0,260); await w(50); const y=scrollY; go('Tetanus'); const a=[h(), scrollY, !!document.querySelector('.side')]; go('Back'); return [y>100, a, h(), Math.abs(scrollY-y)<2]");
      assert.deepEqual(r, [true, ["Tetanus", 0, false], "Timeline", true]);
    }),
    t.test("on a wide window, the list stays beside the open record, and narrowing it keeps the record", async (t) => {
      const js = await page(t); await js.size(1200); assert.equal(await js("await w(200); go('Overview'); return h()"), "Blood test, Laboratorio Aurora"); await js("go('Timeline'); go('Knee ultrasound')");
      assert.deepEqual(await js("const s=document.querySelector('.side'); return [h(), s.innerText.includes('Tetanus'), s.getBoundingClientRect().right<=document.querySelector('.sheet').getBoundingClientRect().left]"), ["Knee ultrasound", true, true]);
      assert.equal(await js("go('Tetanus'); return h()"), "Tetanus"); await js.size(390); assert.deepEqual(await js("await w(200); return [h(), !!document.querySelector('.side')]"), ["Tetanus", false]);
    }),
    t.test("global search finds tests, records and health items", async (t) => {
      const js = await page(t); assert.deepEqual(await js("go('Search'); fill('Search','emoglobina'); const a=text(); fill('Search','penicillin'); return [/Tests\\s+Haemoglobin/.test(a), a.includes('Blood test, Harbour Clinic'), text().includes('Allergy')]"), [true, true, true]);
    }),
    t.test("a five-row report typed by keyboard alone", async (t) => {
      const js = await page(t); await js("go('Add'); go('Blood test'); find('Date').value=''; find('Date').focus()");
      for (const x of ["1/12/2026", "Lab K"]) { await js.type(x); await js.key("Enter"); }
      assert.equal(await js("return document.activeElement===find('Test')"), true);
      for (const row of [["Emoglobina", "14,1", "g/dL", "13,0 - 17,5"], ["TSH", "2,2", "mUI/L", "0,4 - 4,0"], ["Ferritina", "80", "ng/mL", "30 - 400"], ["PCR", "< 0,6", "mg/L", "< 5"], ["Piastrine", "230", "10^9/L", "150 - 400"]]) for (const x of row) { await js.type(x); await js.key("Enter"); }
      await js.key("Enter"); assert.match(await js("return document.activeElement.textContent"), /^Save/); await js.key("Enter");
      const r = await js("await until(()=>h()==='Blood test, Lab K'); const e=all('entry').find(x=>x.place==='Lab K'); return [e.date, all('result').filter(x=>x.entry===e.id).sort((a,b)=>a.order-b.order).map(x=>[x.test,x.raw,x.unit,x.range])]");
      assert.deepEqual(r, ["2026-12-01", [["haemoglobin", "14,1", "g/dL", "13,0 - 17,5"], ["tsh", "2,2", "mUI/L", "0,4 - 4,0"], ["ferritin", "80", "ng/mL", "30 - 400"], ["crp", "< 0,6", "mg/L", "< 5"], ["platelets", "230", "10^9/L", "150 - 400"]]]);
    }),
    t.test("a number that can be read two ways can't be saved until it is settled", async (t) => {
      const js = await page(t);
      const r = await js("go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Ferritina'); fill('Value','1.234'); fill('Unit','ng/mL'); send(); await w(100); const a=[h(), /1.234 or 1234/.test(document.querySelector('form .error').textContent)]; go('1234'); const s=document.querySelector('.status').innerText; send(); await w(800); if (h()==='New blood test') send(); await until(()=>h()==='Blood test'); const x=all('result').find(x=>x.raw==='1.234'); return [a, s.includes('1234'), x.decimal]");
      assert.deepEqual(r, [["New blood test", true], true, ","]);
    }),
    t.test("an unusual value needs a second press, and changing something asks again", async (t) => {
      const js = await page(t), start = "go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Emoglobina'); fill('Value','142'); fill('Unit','g/dL'); fill('Range','13,0 - 17,5'); const n=all('result').length;";
      assert.deepEqual(await js(`${start} send(); await w(150); const a=[h(), all('result').length-n, /very far/.test(document.querySelector('.warnings').innerText), !!b('Save anyway')]; fill('Value','143'); send(); await w(800); a.push(h(), all('result').length-n); send(); await until(()=>h()==='Blood test'); return [...a, all('result').length-n]`), ["New blood test", 0, true, true, "New blood test", 0, 1]);
    }),
    t.test("a name with two meanings is asked every time; an unknown one can become your own", async (t) => {
      const js = await page(t);
      const r = await js("go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Creatinina'); fill('Value','0,9'); send(); await w(100); const a=/choose which test/.test(document.querySelector('form .error').textContent); fill('Which test','creatinine'); fill('Test','Zonulina',1); fill('Value','3',1); fill('Which test','own'); send(); await w(800); if(/^New/.test(h())) send(); await until(()=>h()==='Blood test'); go('Add'); go('Blood test'); fill('Test','Creatinina'); fill('Value','1'); fill('Test','Zonulina',1); const asked=/as last time/.test(document.querySelector('.status').innerText); return [a, asked, all('result').filter(x=>['0,9','3'].includes(x.raw)).map(x=>x.test).sort(), document.querySelectorAll('.status select').length]");
      assert.deepEqual(r, [true, true, ["creatinine", "test:zonulina"], 1]);
    }),
    t.test("same tests as last time: names and units, never values or ranges", async (t) => {
      const js = await page(t);
      const r = await js("go('Add'); go('Blood test'); fill('Lab','Harbour Clinic'); go('Same tests as last time'); return [...document.querySelectorAll('.result')].map(f=>[...f.querySelectorAll('.cells input')].map(i=>i.value))");
      assert.deepEqual(r[0], ["Haemoglobin", "", "g/dL", ""]); assert.equal(r.length, 7); assert.ok(r.every((x) => !x[1] && !x[3])); assert.deepEqual(r[6], ["", "", "", ""]);
    }),
    t.test("locking halfway through a report keeps every field, tag and result", async (t) => {
      const js = await page(t);
      const r = await js("go('Add'); go('Blood test'); fill('Title','Half done'); fill('Date','1/12/2026'); fill('Add a tag','knee'); find('Add a tag').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})); fill('Add a tag','not added yet'); fill('Test','TSH'); fill('Value','2'); fill('Test','Ferr',1); await demo.keeper.lock(); const gone=!document.documentElement.outerHTML.includes('Half done'); await unlock(); await until(()=>h()==='New blood test'); const back=[find('Title').value, find('Date').value, find('Test').value, find('Value').value, find('Test',1).value, find('Add a tag').value, [...document.querySelectorAll('.tags .tag')].map(x=>x.firstChild.textContent)]; return [gone, back]");
      assert.deepEqual(r, [true, ["Half done", "1/12/2026", "TSH", "2", "Ferr", "not added yet", ["Knee"]]]);
    }),
    t.test("tags: typed, tapped, removed, and one still in the box is saved too", async (t) => {
      const js = await page(t); await js("note(); fill('Note','x'); find('Add a tag').focus()"); await js.type("one"); await js.key(","); await js.type("two"); await js.key("Enter");
      assert.deepEqual(await js("go('Knee'); go('Remove two'); fill('Add a tag','three'); send(); await until(()=>h()==='x'); return all('entry').find(e=>e.text==='x').labels"), ["one", "Knee", "three"]);
    }),
    t.test("edit and delete a report with its results", async (t) => {
      const js = await page(t);
      const r = await js("b('Latest blood test').click(); go('Edit'); fill('Value','14,3'); go('Remove result 2'); send(); await until(()=>!/^Edit/.test(h())); const l=all('result').filter(x=>x.entry==='lab3'); const a=[l.length, l.find(x=>x.test==='haemoglobin').raw]; go('Delete'); go('Delete'); await until(()=>h()==='Overview'); return [a, all('result').filter(x=>x.entry==='lab3').length, rec().items.lab3.deleted]");
      assert.deepEqual(r, [[6, "14,3"], 0, true]);
    }),
    t.test("leaving a form asks first, and discarding brings back the page underneath", async (t) => {
      const js = await page(t); assert.deepEqual(await js("go('Timeline'); go('Tetanus'); go('Edit'); fill('Vaccine','changed'); go('Cancel'); const a=h(); go('Discard'); await until(()=>h()==='Tetanus'); return [a, await demo.keeper.loadDraft()]"), ["Leave without saving?", null]);
    }),
    t.test("health lists: add, end and delete", async (t) => {
      const js = await page(t);
      const r = await js("go('Conditions'); go('Add a condition'); fill('Name','Asthma'); fill('Since','2010'); send(); await until(()=>h()==='Conditions'); const a=text().includes('Asthma'); go('Back'); const o=text().includes('Asthma'); go('Conditions'); go('Asthma'); fill('Until','2015'); send(); await until(()=>h()==='Conditions'); const p=/In the past[^]*Asthma/.test(text()); go('Asthma'); go('Delete'); go('Delete'); await until(()=>h()==='Conditions'); return [a, o, p, all('condition').length]");
      assert.deepEqual(r, [true, true, true, 0]);
    }),
    t.test("a test page: other unit, typed values beside converted ones, pin, and links to reports", async (t) => {
      const js = await page(t);
      const r = await js("go('Tests'); go('Glucose'); const a=text(); fill('Unit','mmol/L'); const c=text(); go('Pin'); await until(()=>text().includes('Unpin')); const svg=!!document.querySelector('svg.chart .band') && document.querySelectorAll('svg.chart .grid').length>1 && [...document.querySelectorAll('svg.chart text')].some(t=>/^[\\d.]+$/.test(t.textContent)); go('2 May 2025'); return [a, c, svg, h(), rec().items['pin:glucose'].value]");
      assert.match(r[0], /5\.2 mmol\/L/); assert.match(r[0], /mg\/dL/); assert.match(r[1], /94 mg\/dL/); assert.deepEqual(r.slice(2), [true, "Blood test, Harbour Clinic", true]);
    }),
    t.test("attachments: add, open and remove; locking leaves nothing behind", async (t) => {
      const js = await page(t);
      await js("globalThis.bad=[]; addEventListener('securitypolicyviolation',e=>bad.push(e.violatedDirective+' '+e.blockedURI)); globalThis.urls=0; const C=URL.createObjectURL.bind(URL), R=URL.revokeObjectURL.bind(URL); URL.createObjectURL=(x)=>{urls++;return C(x)}; URL.revokeObjectURL=(x)=>{urls--;R(x)}");
      await js("globalThis.attach=(...l)=>{const d=new DataTransfer(); for (const [n,x] of l) d.items.add(new File([x],n)); const i=document.querySelector('input[type=file]'); i.files=d.files; i.dispatchEvent(new Event('change',{bubbles:true}))}; globalThis.sent=()=>until(()=>!/Sending|Waiting/.test(text()))");
      assert.deepEqual(await js("note(); fill('Note','with files'); attach(['a.pdf',demo.samplePdf('Hello')],['b.png',demo.samplePhoto()],['bad.pdf',new Uint8Array([1,2,3])]); await until(()=>/isn.t a PDF/.test(text())); await sent(); go('Remove b.png'); attach(['b.png',demo.samplePhoto()]); await sent(); send(); await until(()=>h()==='with files'); return all('entry').find(e=>e.text==='with files').files.map(f=>f.name)"), ["a.pdf", "b.png"]);
      assert.deepEqual(await js("go('a.pdf'); await until(()=>document.querySelector('canvas')?.dataset.drawn && document.querySelector('canvas').width>400); await w(300); const c=document.querySelector('canvas'), p=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let dark=0; for(let i=0;i<p.length;i+=4) if(p[i]<100&&p[i+3]>200) dark++; go('Back'); go('b.png'); await until(()=>document.querySelector('.pages img')?.naturalWidth===1); const u=urls; await demo.keeper.lock(); await until(()=>document.querySelector('form')); return [dark>50, u, urls, document.querySelectorAll('canvas,.pages').length, bad]"), [true, 1, 0, 0, []]);
    }),
    t.test("a file still being sent stops the record from being saved", async (t) => {
      const js = await page(t);
      const r = await js("note(); fill('Note','n'); const free=hold(); const d=new DataTransfer(); d.items.add(new File([demo.samplePdf('x')],'slow.pdf')); const i=document.querySelector('input[type=file]'); i.files=d.files; i.dispatchEvent(new Event('change',{bubbles:true})); await w(100); send(); await w(50); const e=document.querySelector('form .error').textContent; free(); await until(()=>!/Sending|Waiting/.test(text())); send(); await until(()=>h()==='n'); return [/still being sent/.test(e), all('entry').find(e=>e.text==='n').files.length]");
      assert.deepEqual(r, [true, 1]);
    }),
    t.test("two versions of a record: shown, compared and settled", async (t) => {
      const js = await page(t);
      const r = await js("await demo.keeper.save(r=>{r.items.v2={...r.items.scan1,id:'v2',text:'Other text',conflictOf:'scan1'}}); go('Timeline'); const n=text().split('Second version').length-1; [...document.querySelectorAll('.entries button')].find(x=>/Second version/.test(x.textContent)).click(); const s=text().includes('Other text'); go('Use this version'); await until(()=>!text().includes('Second version')); return [n, s, h(), rec().items.scan1.text, rec().items.v2.deleted]");
      assert.deepEqual(r, [1, true, "Knee ultrasound", "Other text", true]);
    }),
    t.test("results whose report is gone are shown, and can get a report again", async (t) => {
      const js = await page(t);
      const r = await js("await demo.keeper.save(r=>{r.items.lab1={id:'lab1',deleted:true,changed:new Date().toISOString()}}); go('Timeline'); go('Overview'); go('7 results have no report'); go('Make a report'); fill('Date','14/3/2023'); send(); await w(800); if (/^New|^Edit/.test(h())) send(); await until(()=>!/^New|^Edit/.test(h())); return [rec().items.lab1.date, all('result').filter(x=>x.entry==='lab1').length]");
      assert.deepEqual(r, ["2023-03-14", 7]);
    }),
    t.test("tags can be renamed and removed in Settings", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("go('Settings'); await until(()=>h()==='Settings'); go('Tags'); go('Yearly check'); fill('Name','controllo annuale'); send(); await until(()=>h()==='Tags'); const n=all('entry').filter(e=>e.labels.includes('Controllo annuale')).length; go('Knee'); go('Remove tag'); go('Remove tag'); await until(()=>h()==='Tags'); return [n, all('entry').filter(e=>e.labels.includes('Knee')).length]"), [4, 0]);
    }),
    t.test("changes from another device appear without losing the place or the typing", async (t) => {
      const js = await page(t); await js.size(390, 500);
      const other = "const {Keeper}=await import('/js/keeper.js'),{memoryLocal}=await import('/js/local.js'),{putItem}=await import('/js/records.js'); const k=new Keeper({drive:demo.drive,local:memoryLocal(),passkeys:{}}); await k.start(); await k.unlockPassword('demo-lantern-orbit-kiosk'); await k.save(r=>{putItem(r,{type:'note',text:'From the Mac'})}); await k.lock();";
      assert.deepEqual(await js(`go('Timeline'); scrollTo(0,200); await w(30); const y=scrollY; ${other} dispatchEvent(new Event('online')); await until(()=>text().includes('From the Mac')); const a=Math.abs(scrollY-y)<2; fill('Search','from'); find('Search').focus(); dispatchEvent(new Event('online')); await w(400); return [a, find('Search').value, document.activeElement===find('Search')]`), [true, "from", true]);
    }),
    t.test("a slow action that finishes later never replaces the form being typed in", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("go('Tests'); go('Glucose'); const free=hold(); go('Pin'); await w(50); note(); fill('Note','precious'); free(); await until(()=>rec().items['pin:glucose']?.value); await w(300); return [h(), find('Note').value]"), ["New note", "precious"]);
      assert.deepEqual(await js("go('Cancel'); go('Discard'); await until(()=>h()!=='New note' && h()!=='Leave without saving?'); go('Timeline'); go('Tetanus'); const free=hold(); go('Delete'); go('Delete'); await w(50); note(); fill('Note','again'); free(); await until(()=>rec().items.vacc1.deleted); await w(300); return [h(), find('Note').value]"), ["New note", "again"]);
    }),
    t.test("nothing on the form can be used while it is being saved", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("note(); fill('Note','one'); const free=hold(); send(); await w(50); const r=[!!b('Cancel').closest('[inert]')]; free(); await until(()=>h()==='one'); r.push(!!document.querySelector('[inert]')); return r"), [true, false]);
    }),
    t.test("an attachment is never dropped in silence", async (t) => {
      const js = await page(t);
      await js("globalThis.attach=(...l)=>{const d=new DataTransfer(); for (const [n,x] of l) d.items.add(new File([x],n)); const i=globalThis.input||document.querySelector('input[type=file]'); i.files=d.files; i.dispatchEvent(new Event('change',{bubbles:true}))}; globalThis.sent=()=>until(()=>!/Sending|Waiting/.test(text()))");
      assert.deepEqual(await js("note(); fill('Note','kept'); let free=hold(); attach(['a.pdf',demo.samplePdf('x')]); await w(80); go('Cancel'); go('Keep writing'); const a=text().includes('a.pdf'); send(); await w(50); const e=document.querySelector('form .error').textContent; free(); await sent(); send(); await until(()=>h()==='kept'); return [a, /still being sent/.test(e), all('entry').find(x=>x.text==='kept').files.length]"), [true, true, 1]);
      assert.match(await js("note(); fill('Note','locked'); const free=hold(); attach(['slow.pdf',demo.samplePdf('x')]); await w(80); const l=demo.keeper.lock(); demo.drive.hold=null; free(); await l; await unlock(); await until(()=>h()==='New note'); return text()"), /“slow\.pdf” wasn't added/);
      assert.match(await js("globalThis.input=document.querySelector('input[type=file]'); input.click=()=>{}; go('Attach'); await demo.keeper.lock(); await until(()=>document.querySelector('form')); const n=[...demo.drive.files.keys()].length; attach(['late.pdf',demo.samplePdf('x')]); await w(300); const same=n===[...demo.drive.files.keys()].length; await unlock(); await until(()=>h()==='New note'); return same+text()"), /^true[^]*locked while you were choosing/);
    }),
    t.test("changing the unit matches the test again", async (t) => {
      const js = await page(t);
      const r = await js("go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Neutrofili'); fill('Value','55'); fill('Unit','%'); send(); await until(()=>h()==='Blood test'); const id=all('result').find(x=>x.raw==='55'); go('Edit'); fill('Value','3,1'); fill('Unit','10^9/L'); send(); await w(800); if(/^Edit/.test(h())) send(); await until(()=>h()==='Blood test'); return [id.test, rec().items[id.id].test]");
      assert.notEqual(r[0], r[1]); assert.match(r[0], /neutrophils/); assert.match(r[1], /neutrophils/);
    }),
    t.test("the answer to which test it is can be changed, and the new one is remembered", async (t) => {
      const js = await page(t), base = "go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Esame strano'); fill('Value','0,9');";
      const r = await js(`${base} fill('Which test','tsh'); go('Change'); fill('Which test','ferritin'); send(); await w(800); if(/^New/.test(h())) send(); await until(()=>h()==='Blood test'); const a=all('result').find(x=>x.raw==='0,9').test; ${base} return [a, /Ferritin\\. Change/.test(document.querySelector('.status').innerText)]`);
      assert.deepEqual(r, ["ferritin", true]);
    }),
    t.test("a record without a date uses the day it was added; one with an old date shows both", async (t) => {
      const js = await page(t);
      const r = await js(`go('Add'); go('Letter'); fill('Title','Undated'); fill('Notes','x'); send(); await until(()=>h()==='Undated'); const a=document.querySelector('.facts').innerText.replace(/\\s+/g,' '); go('Edit'); const empty=document.querySelector('form').innerText.includes('the day you add it is used'); fill('Date','3/2/2009'); send(); await until(()=>h()==='Undated'); return [/Date \\S+ \\S+ \\S+ \\(date added\\)/.test(a), /Added/.test(a), empty, /Date 3 Feb 2009 Added \\d/.test(document.querySelector('.facts').innerText.replace(/\\s+/g,' '))]`);
      assert.deepEqual(r, [true, false, true, true]);
    }),
    t.test("holding Return can't confirm a warning or a deletion", async (t) => {
      const js = await page(t);
      const hold = "const down=(repeat)=>{const e=new KeyboardEvent('keydown',{key:'Enter',repeat,bubbles:true,cancelable:true}); return document.activeElement.dispatchEvent(e)};";
      assert.deepEqual(await js(`go('Timeline'); go('Tetanus'); go('Delete'); const f=document.activeElement.textContent; ${hold} return [f, down(true), down(false)]`), ["Keep it", false, true]);
      assert.equal(await js("go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Emoglobina'); fill('Value','142'); fill('Unit','g/dL'); fill('Range','13,0 - 17,5'); send(); await w(60); send(); await w(200); return h()"), "New blood test");
    }),
    t.test("the first click on a choice counts, straight after typing", async (t) => {
      const js = await page(t);
      const at = await js("go('Add'); go('Blood test'); fill('Date','1/12/2026'); fill('Test','Ferritina'); find('Value').focus(); return 0"); await js.type("1.234");
      const [x, y] = await js("const e=b('1234'); e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]"); await js.click(x, y);
      assert.equal(at, 0); assert.match(await js("await w(100); return document.querySelector('.status').innerText"), /Read as 1234/);
    }),
    t.test("scrolling fast through a long PDF leaves every page readable", async (t) => {
      const js = await page(t); await js.size(390, 600);
      const r = await js("note(); fill('Note','long'); const d=new DataTransfer(); d.items.add(new File([demo.samplePdf(...Array.from({length:14},(_, i)=>'Page '+i+') Tj ET '+'0 0 m 595 842 l S 9 0 m 300 842 l S '.repeat(25000)+'BT /F1 24 Tf 60 600 Td (end'))],'long.pdf')); const i=document.querySelector('input[type=file]'); i.files=d.files; i.dispatchEvent(new Event('change',{bubbles:true})); await until(()=>text().includes('long.pdf')&&!/Sending|Waiting/.test(text())); send(); await until(()=>h()==='long'); go('long.pdf'); await until(()=>document.querySelectorAll('canvas').length===14); for (let k=0;k<30;k++) { scrollTo(0, k%2 ? 0 : 6000*(k%3)); await w(25); } scrollTo(0,0); await until(()=>document.querySelector('canvas').dataset.drawn); return [document.querySelectorAll('canvas').length, text().includes('be shown')]");
      assert.deepEqual(r, [14, false]);
    }),
    t.test("an automatic title follows what it was made from; your own title stays", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("b('Latest blood test').click(); go('Edit'); const e=find('Title').value; fill('Lab','Clinica Beta'); send(); await until(()=>!/^Edit/.test(h())); const a=h(); go('Edit'); fill('Title','Mine'); fill('Lab','Other'); send(); await until(()=>!/^Edit/.test(h())); return [e, a, h()]"), ["", "Blood test, Clinica Beta", "Mine"]);
    }),
    t.test("a failed sign-out still leads to the lock screen", async (t) => {
      const js = await page(t);
      assert.equal(await js("demo.signin.signOut=async()=>{throw new Error('x')}; b('Settings').click(); await until(()=>h()==='Settings'); b('Remove my data').click(); b('Remove my data').click(); await w(2500); return !!document.querySelector('.sheet form')"), true);
    }),
    t.test("locking during a password reset stays on the lock screen", async (t) => {
      const js = await page(t);
      const r = await js("b('Settings').click(); await until(()=>h()==='Settings'); b('My password was').click(); put(0,'demo-lantern-orbit-kiosk'); put(1,'marble-tundra-pickle'); put(2,'marble-tundra-pickle'); send(); await until(()=>document.querySelector('.code')); const g=[...document.querySelectorAll('.code li')].map(x=>x.textContent); b('I have it').click(); [...document.querySelectorAll('.sheet label')].forEach((l,i)=>put(i,g[l.textContent.match(/\\\\d+/)[0]-1])); const L=demo.drive.list.bind(demo.drive); demo.drive.list=async(f)=>{await w(500);return L(f)}; send(); await until(()=>demo.keeper.vault.previous.length); await w(300); await demo.keeper.lock(); await w(2500); return [h(), demo.keeper.unlocked]".replaceAll("\\\\", "\\"));
      assert.deepEqual(r, ["Locked", false]);
    }),
  ]);
});
test.after(async () => { browser?.kill(); server?.closeAllConnections(); server?.close(); await sleep(500); if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
