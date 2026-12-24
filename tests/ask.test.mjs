// Face ID / Touch ID asks by itself when the app is opened, and only then.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

// focus: is this the window in use? A real one can't be moved in and out of use from here.
const BEFORE = "globalThis.focused=true; document.hasFocus=()=>focused;";
const SETUP = `let n=0, how='ok', during=()=>{}; const secret=await demo.keeper.passkeys.get(); demo.keeper.passkeys.get=async()=>{ n++; during(); if(how!=='ok'){ await w(60); throw Object.assign(new Error('Cancelled. You can try again.'),{name:'PasskeyError',code:how}); } return secret; };
  if (!await demo.keeper.hasPasskey()) await demo.keeper.addPasskey('Mac','demo-lantern-orbit-kiosk'); n=0;
  const leave=()=>{focused=false;dispatchEvent(new Event('blur'))}, back=()=>{focused=true;dispatchEvent(new Event('focus'))}, locked=()=>h()==='Locked'&&!!document.querySelector('form'), open=()=>until(()=>demo.keeper.unlocked&&h()!=='Locked');`;

test("asking by itself", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code, path = "/?demo=records", before = BEFORE) => (await page(tt, path, before))(SETUP + code);
  await Promise.all([
    t.test("a freshly opened app asks and opens, without a press", async (tt) => {
      const js = await page(tt, "/?demo=touch", BEFORE);
      assert.equal(await js("await until(()=>demo.keeper.unlocked&&h()!=='Locked'); return true"), true);
    }),
    t.test("opened behind another window, it waits until it is in use, even if no event says so", async (tt) => {
      const js = await page(tt, "/?demo=touch", "globalThis.focused=false; document.hasFocus=()=>focused;");
      assert.deepEqual(await js("await w(700); const a=demo.keeper.unlocked; focused=true; await until(()=>demo.keeper.unlocked); return [a]"), [false]);
    }),
    t.test("locking it yourself doesn't ask; coming back later does", async (tt) => {
      assert.deepEqual(await run(tt, "await demo.keeper.lock(); await until(locked); await w(600); const a=n; leave(); await w(50); const b=n; back(); await open(); return [a,b,n]"), [0, 0, 1]);
    }),
    t.test("locked while away: it asks on return, not before", async (tt) => {
      assert.deepEqual(await run(tt, "leave(); await demo.keeper.lock(); await until(locked); await w(600); const a=n; back(); await open(); return [a,n]"), [0, 1]);
    }),
    t.test("in sight again but another window is in use: locking then still asks on return", async (tt) => {
      assert.deepEqual(await run(tt, "leave(); document.dispatchEvent(new Event('visibilitychange')); await w(50); await demo.keeper.lock(); await until(locked); await w(300); const a=n; back(); await open(); return [a,n]"), [0, 1]);
    }),
    t.test("back before it locked, then locked by hand: it doesn't ask", async (tt) => {
      assert.deepEqual(await run(tt, "leave(); await w(50); back(); await w(50); await demo.keeper.lock(); await until(locked); await w(600); return n"), 0);
    }),
    t.test("cancelled: no message, no second prompt although the prompt itself took the focus, and the button works", async (tt) => {
      const r = await run(tt, "how='cancelled'; during=()=>{leave();setTimeout(back,90)}; leave(); await demo.keeper.lock(); await until(locked); back(); await w(1200); const o=[n,document.querySelector('.action .error').textContent]; b('Open with').click(); await w(1200); o.push(n,document.querySelector('.action .error').textContent); how='ok'; during=()=>{}; b('Open with').click(); await open(); return [...o,n]");
      assert.deepEqual(r, [1, "", 2, "Cancelled. You can try again.", 3]);
    }),
    t.test("somebody typing the password isn't interrupted", async (tt) => {
      assert.deepEqual(await run(tt, "await demo.keeper.lock(); await until(locked); document.querySelector('form input[type=password]').focus(); leave(); back(); await w(600); return n"), 0);
    }),
    t.test("a prompt that never comes leaves the button and the password usable", async (tt) => {
      const r = await run(tt, "const get=demo.keeper.passkeys.get; let first=true; demo.keeper.passkeys.get=()=>first?(first=false,new Promise(()=>{})):get(); leave(); await demo.keeper.lock(); await until(locked); back(); await w(400); const a=first; b('Open with').click(); await open(); return a");
      assert.equal(r, false);
    }),
  ]);
});
