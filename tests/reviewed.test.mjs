// What the independent review of 24 December 2026 found. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem, emptyRecords } from "../js/records.js";
import { writeVault, readVault } from "../js/vault.js";
import { matchTest, convert } from "../js/catalogue.js";
import { readValue, readRange } from "../js/values.js";
import { checkResult } from "../js/entries.js";
import { suggest } from "../js/suggest.js";
import { fitsEyes } from "../js/screens/eyes.js";
import { FakeDrive } from "./fake-drive.mjs";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./papers.mjs";

const P1 = "copper-lantern-orbit", P2 = "velvet-harbour-kiosk", ids = (m) => (m.options ? m.options.map((t) => t.id).sort() : [m.test?.id]);
const keepers = []; test.after(async () => { for (const k of keepers) await k.lock(); });
const device = async (extra = {}) => { const drive = new FakeDrive(Date.now), k = new Keeper({ drive, local: memoryLocal(), refreshWait: 50, ...extra }); keepers.push(k); await k.start(); await k.prepare(P1); await k.finishSetup(); return { drive, k }; };
const warn = (test, raw, unit = "") => checkResult(emptyRecords(), { id: "x", entry: "e", date: "2024", test, raw, unit, range: "" }).filter((w) => !w.info).map((w) => w.text).join(" ");

test("red cells counted per mm³ may be blood or urine, so it is asked", () => {
  assert.deepEqual(ids(matchTest("Globuli rossi", "/mmc")), ["red-cells", "urine-red-cells"]); assert.equal(convert("red-cells", 4850000, "/mmc", "10^6/µL"), 4.85);
  assert.match(warn("urine-red-cells", "4.850.000", "/µL"), /blood/); assert.equal(warn("urine-red-cells", "12", "/µL"), "");
});
test("TG is triglycerides or thyroglobulin; the unit tells which", () => { assert.deepEqual(ids(matchTest("TG", "mg/dL")), ["triglycerides"]); assert.deepEqual(ids(matchTest("TG", "ng/mL")), ["thyroglobulin"]); assert.deepEqual(ids(matchTest("TG")), ["thyroglobulin", "triglycerides"]); });
test("litres aren't a lab's mark for low", () => {
  const v = readValue("1,5 L", { test: "urine-volume" }); assert.equal(v.kind, "text"); assert.equal(v.mark, ""); assert.match(warn("urine-volume", "1,5 L"), /own box/); assert.equal(readValue("3,1 L", { test: "potassium" }).mark, "low"); assert.equal(readValue("1,5", { test: "urine-volume" }).number, 1.5);
});
test("m² isn't a word for men", () => { for (const sex of ["M", "F"]) for (const m of ["m²", "m2", "m^2"]) assert.equal(readRange(`> 60 mL/min/1.73 ${m}`, { sex })?.low, 60, `${sex} ${m}`); assert.equal(readRange("M: 13 - 17 F: 12 - 16", { sex: "F" }).low, 12); });
test("pupillary distance has limits too", () => { assert.match(warn("eye-pd", "640", "mm"), /possible/); assert.match(warn("eye-pd", "6,4", "mm"), /possible/); assert.equal(warn("eye-pd", "63,5", "mm"), ""); });
test("a report with only eye values is an eye test", () => {
  const word = (t, x, y) => ({ t, x, y, w: 0.05, h: 0.012, c: 100 }), line = (y, ...c) => c.flatMap((t, i) => t.split(" ").map((s, n) => word(s, 0.05 + i * 0.3 + n * 0.055, y)));
  const of = (...rows) => suggest({ v: 1, reader: "pdf", sure: true, pages: [{ w: 1, h: 1, turn: 0, lines: rows }] }, { tests: [], names: {}, pins: new Set() });
  const s = of(line(0.1, "Visita oculistica"), line(0.2, "Tono oculare OD", "15", "mmHg"), line(0.25, "Tono oculare OS", "16", "mmHg")); assert.equal(s.rows.length, 2); assert.equal(s.kind, "eye"); assert.equal(s.dateIs, "");
  assert.equal(of(line(0.2, "Glicemia", "94", "mg/dL"), line(0.25, "Tono oculare OS", "16", "mmHg")).kind, "lab");
});
test("an eye result with a range or a note is shown where both can be seen", () => { const x = { test: "eye-pressure-r", raw: "15", name: "n", unit: "mmHg", range: "", note: "" }; assert.equal(fitsEyes([x]), true); assert.equal(fitsEyes([{ ...x, range: "10 - 21" }]), false); assert.equal(fitsEyes([{ ...x, note: "after drops" }]), false); });
test("a discarded form doesn't come back", async () => {
  let d = null, back = 0; const { k } = await device({ draft: () => d });
  k.draft = () => d;
  for (let i = 0; i < 10; i++) { d = { form: "entry", text: "invented" }; const s = k.saveDraft(); d = null; await k.dropDraft(); await s; if (await k.loadDraft()) back++; }
  assert.equal(back, 0);
});
test("after an exposed password, what was set aside is mentioned", async () => {
  const { drive, k } = await device(); await k.save((r) => { putItem(r, { type: "note", text: "x" }); }); assert.equal(await k.setAside(), 0);
  await drive.write("vault.json", writeVault({ ...readVault((await drive.read("vault.json")).bytes), revision: 1 }), (await drive.read("vault.json")).etag); await k.putVaultBack();
  await k.prepareReset(P1, P2); await k.commitReset(); assert.equal(await k.setAside(), 1);
});
test("one document that can't be fetched doesn't hold up the others", async () => {
  const drive = new FakeDrive(Date.now), make = async (extra) => { const k = new Keeper({ drive, local: memoryLocal(), refreshWait: 50, ...extra }); keepers.push(k); return k; };
  const mac = await make({}); await mac.start(); await mac.prepare(P1); await mac.finishSetup(); const files = [];
  for (const n of [1, 2, 3]) { const f = await mac.attach({ name: `${n}.jpg`, bytes: new Uint8Array([0xff, 0xd8, 0xff, n]) }); files.push(f); await mac.save((r) => { putItem(r, { type: "entry", id: `e${n}`, kind: "note", date: `2026-01-0${n}`, title: "", labels: [], text: "", files: [f] }); }); }
  const was = drive.fault; let bad = files.map((f) => f.id).slice(2), tries = 0; drive.fault = (op, p, n) => { if (op === "read" && bad.some((x) => p.includes(x))) { tries++; return "before"; } return was(op, p, n); };
  const phone = await make({ keep: { room: async () => Infinity } }); await phone.start(); await phone.unlockPassword(P1); await phone.fillKept(); assert.equal((await phone.kept.status()).count, 2);
  bad = files.map((f) => f.id); await phone.kept.clear?.(); assert.ok(tries < 6);
});
test("on the screen", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t);
  await t.test("a page that scrolls itself doesn't count as use; the wheel does", async (tt) => {
    const js = await page(tt, "/?demo=records", STUB); await js.size(1440, 500);
    const r = await js("const F=await import('/js/screens/frame.js'),{putItem}=await import('/js/records.js'); await until(()=>!/Scanning/.test(text())); go('Overview'); document.querySelector('.sheet').scrollTop=150; await w(300); let n=0; const s=demo.keeper.session, real=s.activity.bind(s); s.activity=()=>{n++; return real()}; for(let i=0;i<3;i++){ await demo.keeper.save(r=>{putItem(r,{type:'text',id:'text:x'+i,entry:'lab1',text:'a'})}); F.refresh(); await w(150)} const o=[n, document.querySelector('.sheet').scrollTop>100]; for (const e of ['wheel','touchmove']) document.querySelector('.sheet').dispatchEvent(new Event(e,{bubbles:true})); return [...o,n]");
    assert.deepEqual(r, [0, true, 2]);
  });
  await t.test("the last page of a reset names the aside folder when there is one", async (tt) => {
    const js = await page(tt), r = await js("await demo.drive.write('aside/x.json',new Uint8Array(3)); b('Settings').click(); await w(100); go('My password was exposed'); await w(50); const f=[...document.querySelectorAll('.sheet input[type=password]')]; for(const [i,v] of ['demo-lantern-orbit-kiosk','velvet-harbour-kiosk-nine','velvet-harbour-kiosk-nine'].entries()) if(f[i]){f[i].value=v; f[i].dispatchEvent(new Event('input',{bubbles:true}))} send(); await until(()=>/recovery/i.test(h())); const code=[...document.querySelectorAll('.code li')].map(x=>x.textContent); go('I have it on paper'); await w(50); for (const l of [...document.querySelectorAll('.sheet label')]) { const m=l.textContent.match(/Group (\\d+) of/); if (m) fill(l.textContent, code[m[1]-1]); } send(); await until(()=>h()==='Your new password is on'); return document.querySelector('.sheet').innerText");
    assert.match(r, /named aside/); assert.match(r, /Version history/);
  });
});
