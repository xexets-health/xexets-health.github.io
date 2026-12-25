import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start } from "./browser.mjs";

const drawn = "await until(()=>document.querySelector('.doc canvas')?.dataset.drawn);", fetches = "let got=[]; const F=demo.keeper.openFile.bind(demo.keeper); demo.keeper.openFile=(f)=>{got.push(f.name);return F(f)}; go('Timeline'); got=[];";
test("documents inside the record", { skip: !bin && "no Chromium test browser found", concurrency: true }, async (t) => {
  await start(t);
  await Promise.all([
    ...[[390, 844], [1440, 900]].map(([w, h]) => t.test(`${w} wide: shown without a click, below the values; the next one only when it's near`, async (t) => {
      const js = await page(t); await js.size(w, h);
      const r = await js(`${fetches} go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); ${drawn} const y=(s)=>document.querySelector('.sheet '+s).getBoundingClientRect().top; const o=[h().startsWith('Blood test'), y('.results')<y('.doc'), y('.ends')<y('.doc'), document.querySelectorAll('.doc').length, got.join()]; [...document.querySelectorAll('.doc')].at(-1).scrollIntoView(); await until(()=>document.querySelector('.doc img')); return [...o, got.join()]`);
      assert.deepEqual(r, [true, true, true, 2, w > 1000 ? "Referto novembre.pdf" : r[4], r[5]]); assert.deepEqual(r[5].split(",").sort(), ["Paper copy.png", "Referto novembre.pdf"]);
    })),
    t.test("an update from another device leaves the open document alone", async (t) => {
      const js = await page(t); await js.size(1440, 900);
      const r = await js(`${fetches} go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); ${drawn} const c=document.querySelector('.doc canvas'), s=()=>document.querySelector('.sheet').scrollTop, at=s(), old=document.querySelector('.sheet'); (await import('/js/screens/frame.js')).refresh({force:true}); await w(200); return [old.isConnected, document.querySelector('.doc canvas')===c, c.dataset.drawn, c.width>400, at>0 && Math.abs(s()-at)<2, got.length]`);
      assert.deepEqual(r, [false, true, "1", true, true, 1]);
    }),
    t.test("nothing of it is left after leaving or locking", async (t) => {
      const js = await page(t);
      const open = `go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); ${drawn} c=document.querySelector('.doc canvas');`;
      const r = await js(`let c; const o=[]; ${open} go('Timeline'); o.push(c.width); ${open} o.push(c.width>400); await demo.keeper.lock(); return [...o, c.width, document.querySelectorAll('canvas').length]`);
      assert.deepEqual(r, [0, true, 0, 0]);
    }),
    t.test("a document that can't be fetched says so and can be tried again; the record stays", async (t) => {
      const js = await page(t);
      const r = await js(`const F=demo.keeper.openFile.bind(demo.keeper); demo.keeper.openFile=async()=>{throw new Error('No connection.')}; go('Overview'); go('Latest blood test'); await until(()=>document.querySelector('.doc')); document.querySelector('.doc').scrollIntoView(); await until(()=>text().includes('No connection.')); const o=[document.querySelectorAll('.results li').length>0]; demo.keeper.openFile=F; go('Try again'); ${drawn} return [...o, document.querySelector('.doc').textContent.includes('No connection.')]`);
      assert.deepEqual(r, [true, false]);
    }),
    t.test("a wide window is never half empty: Timeline opens the newest record, Overview the summary", async (t) => {
      const js = await page(t); await js.size(1440, 900);
      const r = await js("go('Timeline'); const o=[h()===document.querySelector('.side .entries .title').textContent]; go('Filters'); go('Vaccination'); go('Overview'); return [...o, h(), !!document.querySelector('.sheet .health')]");
      assert.deepEqual(r, [true, "Overview", true]);
    }),
    ...[[390, 844], [700, 900], [1000, 700], [1440, 900], [2200, 1200]].map(([w, h]) => t.test(`${w} wide: the page fills the window and never runs over`, async (t) => {
      const js = await page(t); await js.size(w, h);
      const r = await js("const o={}, look=(n)=>{const a=[...document.querySelectorAll('.side,.sheet')].map(x=>x.getBoundingClientRect()), used=Math.max(...a.map(x=>x.right))-Math.min(...a.map(x=>x.left)); if (used<innerWidth-32) o[n]=used; if (document.documentElement.scrollWidth>innerWidth) o[n+' over']=document.documentElement.scrollWidth; if (Math.min(...a.map(x=>x.top))>120) o[n+' top']=a[0].top}; look('overview'); go('Timeline'); look('timeline'); go('Overview'); go('Latest blood test'); look('record'); go('Overview'); go('Out of range'); look('range'); go('Overview'); fill('Search','tsh'); look('found'); go('TSH'); await w(50); look('test'); const c=document.querySelector('.chart')?.getBoundingClientRect(); if (c?.height>innerHeight*.7) o.chart=c.height; go('Add'); look('add'); go('Settings'); await until(()=>h()==='Settings'); look('settings'); note(); look('form'); return o");
      assert.deepEqual(r, {});
    })),
  ]);
});
