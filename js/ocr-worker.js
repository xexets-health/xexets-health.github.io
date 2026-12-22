// Reads text in pictures, with Tesseract, on this device. Everything it needs is loaded first; after that it has no way to reach the network.
"use strict";
let ready = null;

async function start() {
  const at = (f) => new URL(`../vendor/${f}`, self.location.href).href;
  importScripts(at("tesseract-core-simd-lstm-7.0.0.js"));
  const unpack = async (f) => { const r = await fetch(at(f)); if (!r.ok) throw new Error("missing"); return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); };
  const [core, ita, eng] = await Promise.all([self.TesseractCore({ locateFile: () => at("tesseract-core-simd-lstm-7.0.0.wasm"), TesseractProgress: (p) => postMessage({ type: "progress", at: p / 100 }), print() {}, printErr() {} }), unpack("ita.traineddata.gz"), unpack("eng.traineddata.gz")]);
  for (const n of ["fetch", "XMLHttpRequest", "WebSocket", "WebTransport", "EventSource", "importScripts", "Worker"]) try { Object.defineProperty(self, n, { value: undefined, configurable: false, writable: false }); } catch { self[n] = undefined; }
  core.FS.writeFile("./ita.traineddata", ita); core.FS.writeFile("./eng.traineddata", eng);
  const api = new core.TessBaseAPI();
  if (api.Init(null, "ita+eng", 1) === -1) throw new Error("init");
  for (const [k, v] of Object.entries({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1", user_defined_dpi: "300", thresholding_method: "2" })) api.SetVariable(k, v);
  return { core, api };
}

self.onmessage = async ({ data }) => {
  let loading = true;
  try {
    const { core, api } = await (ready ??= start()); loading = false;
    if (data.type === "start") return postMessage({ type: "ready", ...(data.check && { network: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts"].filter((n) => self[n]) }) });
    const { w, h, grey } = data, head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`), file = new Uint8Array(head.length + grey.byteLength);
    file.set(head); file.set(new Uint8Array(grey), head.length);
    core.FS.writeFile("/input", file);
    if (api.SetImageFile(1, 0) === 1) throw new Error("image");
    api.Recognize(null);
    const words = [];
    for (const row of api.GetTSVText(0).split("\n")) {
      const [level, , block, par, line, , x, y, width, height, sure, ...text] = row.split("\t"), t = text.join("\t").trim();
      if (level === "5" && t) words.push({ line: `${block}.${par}.${line}`, t, x: x / w, y: y / h, w: width / w, h: height / h, c: Math.round(Number(sure)) });
    }
    api.Clear(); core.FS.unlink("/input");
    postMessage({ type: "words", words });
  } catch { postMessage({ type: "failed", loading }); }   // the reason could quote the document
};
