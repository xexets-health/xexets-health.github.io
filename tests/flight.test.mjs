// Flight mode: the app is opened once with a connection, then everything is cut off, its own website included.
import test from "node:test";
import assert from "node:assert/strict";
import { bin, page, start, cutOff, sleep } from "./browser.mjs";
import { makePdf, REPORT } from "./papers.mjs";

/** A page that is one fax-compressed picture, all black, as some older scanners make them. */
function faxPdf() {
  const data = "\xff".repeat(8) + "\x00\x10\x01", draw = "595 0 0 842 0 0 cm /I Do", body = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>",
    `<< /Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 1 /Decode [1 0] /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 64 /Rows 64 >> /Length ${data.length} >>\nstream\n${data}\nendstream`, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`];
  let out = "%PDF-1.4\n"; const at = body.map((b, i) => { const n = out.length; out += `${i + 1} 0 obj\n${b}\nendobj\n`; return n; }), x = out.length;
  return Buffer.from(`${out}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, "latin1");
}

test("in flight mode the app opens and still shows documents", { skip: !bin && "no Chromium test browser found" }, async (t) => { await start(t); await t.test("reopened", async (t) => {
  const js = await page(t, "/"), address = await js("return location.origin");
  await js("await navigator.serviceWorker.ready; for (let i=0;i<100&&!navigator.serviceWorker.controller;i++) await new Promise(r=>setTimeout(r,50))");
  await cutOff(); await assert.rejects(fetch(address)); await js.cmd("Network.enable"); await js.cmd("Network.clearBrowserCache"); await js.cmd("Page.enable"); await js.cmd("Page.reload"); await sleep(1500);
  const dark = (pdf) => js(`const {openPages}=await import('/js/pages.js'); const book=await openPages(Uint8Array.from(atob('${Buffer.from(pdf).toString("base64")}'),c=>c.charCodeAt(0)),'pdf'), c=await book.draw(1,{long:600}), px=c.getContext('2d').getImageData(0,0,c.width,c.height).data; await book.close(); return px.filter((v,i)=>i%4===0&&v<128).length/(px.length/4)`);
  assert.ok(await js("return !!document.querySelector('h1')"));
  const words = await dark(makePdf([{ texts: REPORT }])); assert.ok(words > 0.001 && words < 0.5, `words: ${words}`);
  const fax = await dark(faxPdf()); assert.ok(fax > 0.95, `fax: ${fax}`);
  assert.ok(await js("return import('/vendor/openjpeg_nowasm_fallback.js').then(()=>true)"));   // the decoder for JPEG 2000 pictures
}); });

test("a document that couldn't be fetched opens by itself once the connection is back", { skip: !bin && "no Chromium test browser found" }, async (t) => { await start(t); await t.test("same record", async (t) => {
  const js = await page(t);
  const r = await js(`const e=all('entry').find(x=>x.files?.some(f=>f.kind==='pdf')); go('Timeline'); demo.drive.offline=true; await w(200);
    const {openEntry}=await import('/js/screens/rows.js'); openEntry(e.id); await until(()=>document.querySelector('.viewer .error'));
    demo.drive.offline=false; await w(400); const before=!!document.querySelector('.viewer .error'); dispatchEvent(new Event('online'));
    await until(()=>document.querySelector('.viewer canvas')); return [before, !!document.querySelector('.viewer .error')]`);
  assert.deepEqual(r, [true, false]);
}); });
