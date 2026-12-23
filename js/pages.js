// A PDF or a photo as pages that can be drawn or searched for text. Everything stays in memory; close() lets go of it.
const LIB = "../vendor/pdf-6.5.438.min.mjs", WORKER = new URL("../vendor/pdf.worker-6.5.438.min.mjs", import.meta.url).href, DECODERS = new URL("../vendor/", import.meta.url).href;
const MAX_PIXELS = 12e6;   // iPhones refuse larger canvases

/** -> { lib, doc, close }. bytes are used up. */
export async function openPdf(bytes) {
  const lib = await import(LIB);
  lib.GlobalWorkerOptions.workerSrc = WORKER;
  // No scripts, no forms, no links: only the pages as pictures. useWasm: the page's own rules don't allow it.
  const task = lib.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useWasm: false, wasmUrl: DECODERS, useSystemFonts: true, stopAtErrors: false }), close = () => task.destroy().catch(() => {});
  try { return { lib, doc: await task.promise, close }; }
  catch (e) { await close(); throw Object.assign(new Error(e?.name === "PasswordException" ? "This PDF has a password of its own, so the app can't open it." : "This PDF can't be opened. It may be damaged."), { bad: ["PasswordException", "InvalidPDFException"].includes(e?.name) }); }
}

const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.round(w); c.height = Math.round(h); return c; };
const free = (c) => { c.width = c.height = 0; };
/** The scale that makes the long side `long`, within what a phone can hold. */
const scaleFor = (w, h, long) => Math.min(long / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));

/** -> { count, draw(n, { long, turn }) -> canvas, page(n), close }. Pages count from 1; turn is clockwise, in degrees. */
export async function openPages(bytes, kind) {
  if (kind === "pdf") {
    const { lib, doc, close } = await openPdf(bytes);
    return { count: doc.numPages, lib, page: (n) => doc.getPage(n), close, draw: async (n, { long, turn = 0 }) => {
      const page = await doc.getPage(n), rotation = (page.rotate + turn) % 360, size = page.getViewport({ scale: 1, rotation }), viewport = page.getViewport({ scale: scaleFor(size.width, size.height, long), rotation }), canvas = canvasOf(viewport.width, viewport.height);
      try { await page.render({ canvas, viewport, annotationMode: lib.AnnotationMode.ENABLE }).promise; return canvas; } catch (e) { free(canvas); throw e; }
    } };
  }
  let img;
  try { img = await createImageBitmap(new Blob([bytes], { type: kind }), { imageOrientation: "from-image" }); }
  catch { throw Object.assign(new Error(kind === "image/heic" ? "This browser can't open HEIC photos. Safari can." : "This photo can't be opened. It may be damaged."), { bad: kind !== "image/heic" }); }
  return { count: 1, close: async () => img.close(), draw: async (n, { long, turn = 0 }) => {
    const side = turn % 180 !== 0, k = scaleFor(img.width, img.height, long), w = img.width * k, h = img.height * k, canvas = canvasOf(side ? h : w, side ? w : h), g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high"; g.translate(canvas.width / 2, canvas.height / 2); g.rotate((turn * Math.PI) / 180); g.drawImage(img, -w / 2, -h / 2, w, h);
    return canvas;
  } };
}
