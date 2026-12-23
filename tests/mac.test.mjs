import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "../js/mac.js";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { FakeDrive } from "./fake-drive.mjs";
import { b64 } from "../js/vault.js";
import { bin, page, start } from "./browser.mjs";

const code = (c) => (e) => e.code === c, P1 = "copper-lantern-orbit";
/** A stand-in for the Swift side: answers by name, and refuses the way WebKit does. */
const bridge = (answers, sent = []) => ({ sent, mac: connect(async (m) => { sent.push(m); const a = answers[m.do]; const r = typeof a === "function" ? a(m) : a; if (r instanceof Error) throw r; return r; }, { fetch: async (url, o) => { sent.push({ url, ...o }); return { ok: true, text: async () => "" }; }, reload: () => sent.push("reload") }) });

test("sign-in: who is signed in, and a token only for that account", async () => {
  let account = "one"; const { mac, sent } = bridge({ account: () => ({ id: account, name: "a@example.com" }), token: () => ({ token: "t", account }), signIn: null, forget: null }), s = mac.signIn;
  assert.equal(await s.init("one"), true); assert.equal(s.accountId, "one"); assert.equal(s.username, "a@example.com"); assert.equal(s.accountChanged, false);
  assert.equal(await s.getToken({ force: true }), "t"); assert.equal(sent.at(-1).force, true);
  account = "two"; await assert.rejects(s.getToken(), code("signin"));   // never this vault's records into another person's OneDrive
  assert.equal(await s.init("one"), true); assert.equal(s.accountChanged, true);
  await s.signIn(); assert.equal(sent.at(-1), "reload"); await s.signOut(); assert.deepEqual(sent.slice(-2), [{ do: "forget" }, "reload"]);
});

test("sign-in: nobody yet, offline, expired and cancelled are told apart", async () => {
  const none = bridge({ account: null }).mac.signIn; assert.equal(await none.init(), false); await assert.rejects(none.getToken(), code("signin"));
  for (const c of ["signin", "offline"]) { const s = bridge({ account: { id: "one", name: "" }, token: new Error(c) }).mac.signIn; await s.init(); await assert.rejects(s.getToken(), (e) => e.name === "DriveError" && e.code === c); }
  const no = bridge({ signIn: new Error("cancelled") }); await assert.rejects(no.mac.signIn.signIn(), /cancelled|didn't finish/i); assert.ok(!no.sent.includes("reload"));
});

test("Touch ID works through the keeper like any other device: turned on, used, turned off", async () => {
  const secret = new Uint8Array(32).fill(7), id = new Uint8Array(16).fill(3); let refuse = null;
  const { mac } = bridge({ touchCreate: () => ({ id: b64(id), secret: b64(secret) }), touchGet: (m) => refuse || (m.id === b64(id) ? b64(secret) : new Error("unavailable")) });
  const k = new Keeper({ drive: new FakeDrive(), local: memoryLocal(), passkeys: mac.passkeys, refreshWait: 50 });
  await k.start(); await k.prepare(P1); await k.finishSetup(); assert.equal(await k.addPasskey("Mac"), true); await k.lock();
  await k.start(); refuse = new Error("cancelled"); await assert.rejects(k.unlockPasskey(), (e) => e.name === "PasskeyError" && e.code === "cancelled"); assert.equal(k.unlocked, false);
  refuse = null; await k.unlockPasskey(); assert.equal(k.unlocked, true);
  await k.removePasskey(id, P1); await k.lock(); await k.start(); await assert.rejects(k.unlockPasskey(), code("passkey-gone"));
});

test("a document sent just before locking is marked as older than the lock", async () => {
  const { mac, sent } = bridge({ close: null }), bytes = new Uint8Array([1, 2, 3]);
  await mac.showDocument(bytes, { name: "Référto è.pdf", kind: "pdf" }); const shown = sent.at(-1);
  assert.equal(decodeURIComponent(shown.headers["X-Name"]), "Référto è.pdf"); assert.equal(shown.method, "POST"); assert.deepEqual([...bytes], [0, 0, 0]);
  mac.closeDocument(); assert.ok(sent.at(-1).turn > Number(shown.headers["X-Turn"]));
});

test("scanning on the Mac: page by page, and always let go of afterwards", async () => {
  const page1 = { w: 10, h: 20, turn: 90, lines: [[{ t: "Ciao", x: 0, y: 0, w: 1, h: 1, c: 90 }]] }, sent = [];
  let status = 200, page = () => JSON.stringify(page1);
  const mac = connect(async (m) => { sent.push(m); return m.do === "scanPage" ? page() : null; }, { fetch: async (url, o) => { sent.push({ url, ...o }); return new Response(JSON.stringify({ id: 7, count: 2 }), { status }); } });
  const book = await mac.scanner.open(new Uint8Array([1, 2]), "image/jpeg"); assert.equal(sent[0].url, "/mac/scan"); assert.equal(sent[0].headers["X-Kind"], "image/jpeg"); assert.equal(book.count, 2);
  assert.deepEqual(await book.page(2), page1); assert.deepEqual(sent.at(-1), { do: "scanPage", id: 7, n: 2 }); await book.close(); assert.deepEqual(sent.at(-1), { do: "scanClose", id: 7 });
  status = 422; await assert.rejects(mac.scanner.open(new Uint8Array([1]), "pdf"), (e) => e.name === "ReadError" && !e.passing);
  status = 500; await assert.rejects(mac.scanner.open(new Uint8Array([1]), "pdf"), (e) => e.name === "ReadError" && e.passing);
  status = 200; page = () => { throw new Error("unavailable"); }; await assert.rejects((await mac.scanner.open(new Uint8Array([1]), "pdf")).page(1), (e) => e.name === "ReadError" && e.passing);
  mac.scanning(true); assert.deepEqual(sent.at(-1), { do: "scanning", on: true });
});

const stub = `globalThis.sent = []; globalThis.webkit = { messageHandlers: { mac: { postMessage: async (m) => { sent.push(m.do); if (m.do === "scanPage") { await globalThis.held; const w = "pagina" + m.n; return JSON.stringify({ w: 10, h: 10, turn: 0, lines: [[{ t: "Scansione", x: 0, y: 0, w: .4, h: .1, c: 90 }, { t: w, x: .5, y: 0, w: .4, h: .1, c: 90 }]] }); } return { info: { version: "abc1234", touch: true } }[m.do] ?? null; } } } }; const F = fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith("/mac/")) { sent.push(u); if (u === "/mac/scan") return globalThis.noScan ? new Response("", { status: 422 }) : new Response(JSON.stringify({ id: 1, count: globalThis.pages || 1 })); globalThis.shown = o; return new Response(""); } return F(u, o); };`;
test("Mac screens", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  await Promise.all([
    t.test("a click on the document opens Quick Look; reading there doesn't lock the app, leaving it does", async (t) => {
      const js = await page(t, "/?demo=records", stub); await js.size(1440, 900);
      const r = await js("go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); await until(()=>document.querySelector('.doc canvas')?.dataset.drawn); document.querySelector('.doc canvas').click(); await until(()=>sent.includes('/mac/document')); await w(50); const s=demo.keeper.session, calls=[]; for (const n of ['blurred','visible','activity']) { const f=s[n].bind(s); s[n]=(...a)=>{calls.push(n); return f(...a)}; } dispatchEvent(new Event('blur')); const o=[decodeURIComponent(shown.headers['X-Name']), calls.join()]; await macEvent('active'); await macEvent('away'); o.push(calls.join()); document.hasFocus=()=>false; await macEvent('closed'); o.push(calls.join()); dispatchEvent(new Event('blur')); o.push(calls.join()); await demo.keeper.lock(); return [...o, sent.lastIndexOf('close')>sent.indexOf('/mac/document'), h()]");
      assert.deepEqual(r, ["Referto novembre.pdf", "", "visible,activity,blurred", "visible,activity,blurred,blurred", "visible,activity,blurred,blurred,blurred", true, "Locked"]);
    }),
    t.test("pictures are scanned by themselves after unlocking, and found by their words", async (t) => {
      const js = await page(t, "/?demo=records", stub), all = "Object.values(demo.keeper.records.items).filter(i=>i.type==='text'&&!i.deleted)";
      const r = await js(`await until(()=>${all}.some(x=>x.state==='scanned')); await until(()=>!/Scanning/.test(text())); const t=${all}.find(x=>x.state==='scanned'); go('Timeline'); fill('Search','pagina1'); await w(50); const n=document.querySelectorAll('.entries li').length; return [t.text, t.readings.length, n, /need.? scanning/.test(text()), sent.filter(x=>x==='scanClose').length, sent.filter(x=>x==='scanning').length]`);
      assert.deepEqual(r, ["Scansione pagina1", 1, 1, false, 1, 2]);
    }),
    t.test("a small line says how far scanning is; it can be paused, and the app can be used and locks as usual meanwhile", async (t) => {
      const js = await page(t, "/?demo=records", `${stub} globalThis.held = new Promise((ok) => { globalThis.free = ok; });`);
      const r = await js("const line=()=>document.querySelector('.scans')?.textContent||''; const o=[]; await until(()=>/Scanning 1 of 1/.test(line())); o.push(line()); go('Timeline'); o.push(h()); go('Overview'); go('Pause'); o.push(line()); free(); await w(200); o.push(line()); go('Continue'); await until(()=>!line()); o.push(line()); const S=demo.keeper.session, was=S.activity; o.push(Object.values(demo.keeper.records.items).some(x=>x.state==='scanned')); return o");
      assert.deepEqual(r, ["Scanning 1 of 1Pause", "Timeline", "Scanning is pausedContinue", "Scanning is pausedContinue", "", true]);
    }),
    t.test("scanning doesn't count as using the app, and sleep ends it", async (t) => {
      const js = await page(t, "/?demo=records", `${stub} globalThis.held = new Promise((ok) => { globalThis.free = ok; });`);
      const r = await js("await until(()=>sent.includes('scanPage')); let n=0; const S=demo.keeper.session, was=S.activity.bind(S); S.activity=()=>{n++; return was()}; let left=null; demo.keeper.onStandIn=(s)=>{left=s}; await macEvent('lock'); const o=[left.open, text().includes('Scanning')]; await macEvent('sleep'); o.push(left.open, left.wiped); free(); await w(200); o.push(n); return o");
      assert.deepEqual(r, [true, false, false, true, 0]);
    }),
    t.test("a PDF keeps its own words; only its pictures are scanned, however many pages it has", async (t) => {
      const js = await page(t, "/?demo=records", `${stub} globalThis.pages = 60;`);
      const r = await js("await until(()=>!demo.keeper.session.locked); const P=await import('/tests/papers.mjs'), R=await import('/js/reading.js'), {mac}=await import('/js/mac.js'); const ph=await P.makePhoto({long:600}); const read=(b)=>R.readFile(b,{kind:'pdf',scanner:mac.scanner}); const a=await read(P.makePdf([{texts:P.REPORT},{jpeg:ph}])); const n=sent.filter(x=>x==='/mac/scan').length; const b=await read(P.makePdf([{texts:P.REPORT}])); const c=await read(P.makePdf(Array.from({length:60},()=>({jpeg:ph})))); return [a.reader,a.sure,a.pages.map(p=>R.textOf({pages:[p]}).split('\\n').at(-1)),b.reader,b.sure,sent.filter(x=>x==='/mac/scan').length-n,c.pages.length,R.textOf(c).endsWith('pagina60')]");
      assert.equal(r[2][1], "Scansione pagina2"); assert.match(r[2][0], /TSH/); assert.deepEqual([...r.slice(0, 2), ...r.slice(3)], ["vision", false, "pdf", true, 1, 60, true]);
    }),
    t.test("a picture the Mac can't open says so in its record", async (t) => {
      const js = await page(t, "/?demo=records", `${stub} globalThis.noScan = true;`);
      const r = await js("await until(()=>Object.values(demo.keeper.records.items).some(x=>x.type==='text'&&x.state==='failed')); go('Latest blood test'); await w(50); return [/couldn't be read, so its words can't be searched/.test(text()), document.querySelector('.scans')?.textContent||'']");
      assert.deepEqual(r, [true, ""]);
    }),
    t.test("the Mac menu opens a new record, search and settings, and locks; never over an open form", async (t) => {
      const js = await page(t, "/?demo=records", stub);
      const r = await js("const o=[]; await macEvent('new'); o.push(h()); await macEvent('find'); o.push(h()); await macEvent('settings'); await until(()=>h()==='Settings'); o.push(text().includes('abc1234')); note(); fill('Note','typing'); await macEvent('new'); await macEvent('settings'); await w(100); o.push(find('Note').value); await macEvent('lock'); o.push(demo.keeper.unlocked, h()); await macEvent('new'); o.push(h()); return o");
      assert.deepEqual(r, ["Add a record", "Search", true, "typing", false, "Locked", "Locked"]);
    }),
    t.test("dropped files start a record, or join the one being typed", async (t) => {
      const js = await page(t, "/?demo=records");
      const r = await js("const drop=(name)=>{const d=new DataTransfer(); d.items.add(new File([demo.samplePdf('Dropped')],name)); const e=new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}); document.body.dispatchEvent(e); return e.defaultPrevented}; const o=[drop('one.pdf')]; await until(()=>text().includes('one.pdf')); o.push(h()); await until(()=>!text().includes('Sending')&&!text().includes('Waiting')); drop('two.pdf'); await until(()=>text().includes('two.pdf')&&!text().includes('Sending')&&!text().includes('Waiting')); fill('Title','Dropped ones'); send(); await until(()=>h()==='Dropped ones'); o.push(all('entry').find(e=>e.title==='Dropped ones').files.map(f=>f.name)); await demo.keeper.lock(); o.push(drop('three.pdf')); await w(200); o.push(h()); return o");
      assert.deepEqual(r, [true, "New record", ["one.pdf", "two.pdf"], true, "Locked"]);
    }),
  ]);
});
