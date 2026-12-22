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
let browser, server, profile, port;

/** Opens the demo in a page of its own and signs in. js() runs code there, with a few helpers. */
async function page(t, path = "/?demo=records") {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`http://localhost:${server.address().port}${path}`)}`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(); let id = 0;
  await new Promise((r) => { ws.onopen = r; }); ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); };
  const cmd = (method, params) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (code) => { const { result: r } = await cmd("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  t.after(async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`); });
  if (!path.includes("demo")) { for (let i = 0; i < 60 && !await js("return !!document.querySelector('h1')"); i++) await sleep(100); return js; }
  for (let i = 0; i < 60 && !await js("return !!globalThis.demo && !!document.querySelector('h1')"); i++) await sleep(100);
  await js(`Object.assign(globalThis, {
    w: (ms) => new Promise((r) => setTimeout(r, ms)), h: () => document.querySelector('h1').textContent, text: () => document.querySelector('#app').innerText,
    b: (t) => { const x = [...document.querySelectorAll('#app button')].find((e) => e.textContent.startsWith(t)); if (!x) throw new Error('no button ' + t + ' on ' + h()); return x; },
    put: (i, v) => { const e = document.querySelectorAll('.sheet input:not([hidden]),.sheet textarea')[i]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); },
    send: () => document.querySelector('form').requestSubmit(),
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
      const js = await page(t); assert.match(await js("return text()"), /Dentist/);
      assert.deepEqual(await js("hold(); await demo.keeper.lock(); return [document.documentElement.outerHTML.includes('Dentist'), document.documentElement.classList.contains('locked')]"), [false, true]);
    }),
    t.test("a screen that finishes after locking isn't shown", async (t) => {
      const js = await page(t);
      const r = await js("b('Settings').click(); await until(()=>h()==='Settings'); b('Make a new').click(); put(0,'demo-lantern-orbit-kiosk'); const go=hold(); send(); await w(50); await demo.keeper.lock(); go(); await w(1500); return [h(), document.querySelector('.code')===null]");
      assert.deepEqual(r, ["Locked", true]);
    }),
    t.test("typing can't continue into a note that is being saved, and nothing is lost", async (t) => {
      const js = await page(t);
      assert.deepEqual(await js("b('Add a note').click(); put(0,'first'); const go=hold(); send(); await w(50); const ro=document.querySelector('textarea').readOnly; go(); await until(()=>h()==='4 notes'); return [ro, text().includes('first')]"), [true, true]);
    }),
    t.test("save, lock, unlock and keep typing: the old save doesn't close the note", async (t) => {
      const js = await page(t);
      const r = await js("b('Add a note').click(); put(0,'first'); const go=hold(); send(); await w(100); await demo.keeper.lock(); const h1=demo.drive.hold; demo.drive.hold=null; await unlock(); if (!document.querySelector('textarea')) b('Add a note').click(); put(0,'first and more'); go(); await w(500); return [document.querySelector('textarea')?.value]");
      assert.deepEqual(r, ["first and more"]);
    }),
    t.test("typing is kept within about a second, without locking", async (t) => {
      const js = await page(t); assert.deepEqual(await js("b('Add a note').click(); put(0,'kept'); await w(1600); return (await demo.keeper.loadDraft())?.text"), "kept");
    }),
    t.test("an unfinished note is offered again after repairing the records", async (t) => {
      const js = await page(t);
      const r = await js("b('Add a note').click(); put(0,'half'); await demo.keeper.lock(); await demo.drive.remove('records.bin'); await unlock(); const a=h(); b('Put back').click(); await until(()=>h()!==a); return [a, h(), document.querySelector('textarea')?.value]");
      assert.deepEqual(r, ["The records file is missing", "New note", "half"]);
    }),
    t.test("work begun before locking doesn't change the screen after opening again", async (t) => {
      const js = await page(t);
      const r = await js("b('Settings').click(); await until(()=>h()==='Settings'); b('Change password').click(); put(0,'demo-lantern-orbit-kiosk'); put(1,'marble-tundra-pickle'); put(2,'marble-tundra-pickle'); const W=demo.drive.write.bind(demo.drive); let go; const g=new Promise(r=>go=r); demo.drive.write=async(...a)=>{const r=await W(...a); if(a[0]==='vault.json') await g; return r}; send(); await until(()=>demo.drive.files.get('vault.json').etag!=='v2' && demo.drive.history.get('vault.json').length>1); await demo.keeper.lock(); await until(()=>document.querySelector('form')); await unlock('marble-tundra-pickle'); b('Add a note').click(); put(0,'typing'); go(); await w(500); return [h(), document.querySelector('textarea')?.value]");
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
