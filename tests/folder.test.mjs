// Large scans that stay in a folder on the Mac: the record keeps the path and gets a tag. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { saveEntry, editable, entryById, cleanFolder, FOLDER_TAG } from "../js/entries.js";
import { timeline } from "../js/views.js";
import { readable } from "../js/export.js";
import { connect } from "../js/mac.js";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./papers.mjs";

const draft = (more) => ({ id: "a1", kind: "scan", date: "3/2/2024", title: "Knee MRI", labels: [], place: "", person: "", text: "", files: [], results: [], ...more }), PATH = "~/Library/CloudStorage/OneDrive-Personal/Scans/Knee 2024";

test("the ways a path is pasted", () => {
  for (const [a, b] of [[PATH, PATH], [` "${PATH}" `, PATH], ["'/Volumes/P7/My CD'", "/Volumes/P7/My CD"], ["/Volumes/P7/My\\ CD/", "/Volumes/P7/My CD"], ["file:///Volumes/P7/My%20CD%20%C3%A8/", "/Volumes/P7/My CD è"], ["file:///bad%", "/bad%"], ["CD in the drawer", "CD in the drawer"], ["  ", ""], [undefined, ""], ["/", "/"]]) assert.equal(cleanFolder(a), b);
});
test("it is kept, found by searching, changed and taken out", () => {
  const r = { items: {} }; saveEntry(r, draft({ folder: PATH })); assert.equal(entryById(r, "a1").folder, PATH);
  assert.equal(timeline(r, { text: "cloudstorage" })[0].entries[0].entry.id, "a1"); assert.equal(timeline(r, { text: "nowhere" }).length, 0);
  const d = editable(r, "a1"); assert.equal(d.folder, PATH); const { changed } = r.items.a1; saveEntry(r, d, d.seen); assert.equal(r.items.a1.changed, changed, "nothing changed");
  saveEntry(r, { ...d, folder: "" }, d.seen); assert.equal("folder" in r.items.a1, false); assert.equal(Object.keys(r.items).length, 1);
});
test("two devices changing it keep both", () => {
  const r = { items: {} }; saveEntry(r, draft({ folder: PATH })); const d = editable(r, "a1"); r.items.a1 = { ...r.items.a1, folder: "/other", changed: "2099-01-01T00:00:00.000Z" };
  saveEntry(r, { ...d, folder: "/mine" }, d.seen); assert.deepEqual(Object.values(r.items).map((i) => i.folder).sort(), ["/mine", "/other"]);
});
test("the readable copy names it, safely", () => {
  const r = { items: {} }; saveEntry(r, draft({ folder: "/a/<b>" })); const html = readable(r, { names: {}, failed: [], older: [], now: new Date() }); assert.match(html, /Folder on the Mac: \/a\/&#60;b&#62;/);
});
test("the Mac's answers", async () => {
  const sent = [], m = connect(async (q) => { sent.push(q); if (q.do === "chooseFolder") return PATH; if (q.path === "/gone") throw new Error("missing"); return null; }, {});
  assert.equal(await m.chooseFolder("/x"), PATH); assert.deepEqual(sent.at(-1), { do: "chooseFolder", path: "/x" }); await m.openFolder(PATH); assert.deepEqual(sent.at(-1), { do: "openFolder", path: PATH });
  await assert.rejects(m.openFolder("/gone"), /isn't there/);
});

test("the folder on the screen", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const TAGS = "const tags=()=>[...document.querySelectorAll('fieldset .tags .tag')].map(x=>x.firstChild.textContent);", SCAN = "go('Add'); go('Scan report'); await until(()=>h()==='New scan report');";
  const run = async (tt, code, before = "", w = 1300) => { const js = await page(tt, "/?demo=records", before); await js.size(w, 900); return js(TAGS + code); };
  const MAC = `${STUB} { const h = webkit.messageHandlers.mac, old = h.postMessage; h.postMessage = async (m) => { if (m.do === "chooseFolder") return ${JSON.stringify(PATH)}; if (m.do === "openFolder") { if (globalThis.gone) throw new Error("missing"); globalThis.opened = m.path; return null; } return old(m); }; }`;
  await Promise.all([
    t.test("Mac: chosen, tagged, saved, opened; a folder that has gone is said", async (tt) => {
      const r = await run(tt, `${SCAN} go('Choose'); await until(()=>find('Folder on the Mac').value); const o=[find('Folder on the Mac').value, tags()]; find('Title').value='Knee MRI'; find('Title').dispatchEvent(new Event('input',{bubbles:true})); send(); await until(()=>h()==='Knee MRI'); o.push(all('entry').find(e=>e.title==='Knee MRI').labels, document.querySelector('.facts').innerText.includes('Knee 2024')); go('Open in Finder'); await w(50); o.push(opened); globalThis.gone=true; go('Open in Finder'); await w(50); o.push(/isn.t there/.test(document.querySelector('#say').textContent)); return o`, MAC);
      assert.deepEqual(r, [PATH, [FOLDER_TAG], [FOLDER_TAG], true, PATH, true]);
    }),
    t.test("Mac: the tag comes and goes with the path, and one that was removed stays away", async (tt) => {
      const r = await run(tt, `${SCAN} const o=[]; fill('Folder on the Mac','/a'); o.push(tags()); fill('Folder on the Mac',''); o.push(tags()); fill('Folder on the Mac','/a'); document.querySelector('fieldset .tags .tag').click(); fill('Folder on the Mac','/ab'); o.push(tags()); return o`, MAC);
      assert.deepEqual(r, [[FOLDER_TAG], [], []]);
    }),
    t.test("Mac: words that aren't a path get no button", async (tt) => {
      const r = await run(tt, `${SCAN} fill('Folder on the Mac','CD in the drawer'); send(); await until(()=>document.querySelector('.facts')); return [document.querySelector('.facts').innerText.includes('CD in the drawer'), document.body.innerText.includes('Open in Finder')]`, MAC);
      assert.deepEqual(r, [true, false]);
    }),
    t.test("iPhone: the path is shown and can be changed, but not offered on new records", async (tt) => {
      const r = await run(tt, `${SCAN} const o=[document.body.innerText.includes('Folder on the Mac')]; await demo.keeper.save((x)=>{ x.items.zz={type:'entry',id:'zz',kind:'scan',date:'2026-12-01',dateIs:'',title:'CD of scans',labels:['${FOLDER_TAG}'],place:'',person:'',text:'',files:[],folder:${JSON.stringify(PATH)},created:'2026-12-01T00:00:00.000Z',changed:'2026-12-01T00:00:00.000Z'}; }); const {openEntry}=await import('/js/screens/rows.js'); openEntry('zz'); await until(()=>document.querySelector('.facts')); o.push(document.querySelector('.facts').innerText.includes('Knee 2024'), document.body.innerText.includes('Open in Finder'), document.documentElement.scrollWidth<=innerWidth); go('Edit'); o.push(find('Folder on the Mac').value, document.body.innerText.includes('Choose a folder')); return o`, "", 390);
      assert.deepEqual(r, [false, true, false, true, PATH, false]);
    }),
  ]);
});
