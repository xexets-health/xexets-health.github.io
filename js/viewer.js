// Shows an attachment inside the app. Nothing decrypted is written to the device, and close() lets go of all of it.
import { el, p } from "./ui.js";

const LIB = "../vendor/pdf-6.5.438.min.mjs", WORKER = new URL("../vendor/pdf.worker-6.5.438.min.mjs", import.meta.url).href, DECODERS = new URL("../vendor/", import.meta.url).href;
const SHARP = 2.5, MAX_PIXELS = 12e6;   // iPhones refuse larger canvases

function image(bytes, kind, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: kind })), box = el("div", { class: "pages" });
  const img = el("img", { src: url, alt: name, onerror: () => box.replaceChildren(p(kind === "image/heic" ? "This browser can't show HEIC photos. Safari can." : "This photo can't be shown. It may be damaged.")) });
  box.append(img);
  return { node: box, close: () => { img.removeAttribute("src"); box.replaceChildren(); URL.revokeObjectURL(url); } };
}

async function pdf(bytes) {
  const lib = await import(LIB);
  lib.GlobalWorkerOptions.workerSrc = WORKER;
  // No scripts, no forms, no links: only the pages as pictures. useWasm: the page's own rules don't allow it.
  const task = lib.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, useWasm: false, wasmUrl: DECODERS, useSystemFonts: true, stopAtErrors: false });
  let closed = false, watch = null;
  const close = () => { closed = true; watch?.disconnect(); for (const c of box.querySelectorAll("canvas")) c.width = c.height = 0; box.replaceChildren(); return task.destroy().catch(() => {}); };
  const box = el("div", { class: "pages" });
  let doc;
  try { doc = await task.promise; } catch (e) { await close(); throw new Error(e?.name === "PasswordException" ? "This PDF has a password of its own, so the app can't show it." : "This PDF can't be shown. It may be damaged."); }
  const draw = async (canvas) => {
    if (canvas.dataset.drawn) return;
    canvas.dataset.drawn = "1";
    try {
      const page = await doc.getPage(Number(canvas.dataset.page)), size = page.getViewport({ scale: 1 }), wide = canvas.clientWidth || 600;
      const scale = Math.min((wide / size.width) * Math.min(SHARP, Math.max(2, devicePixelRatio || 1)), Math.sqrt(MAX_PIXELS / (size.width * size.height))), viewport = page.getViewport({ scale });
      if (closed || !canvas.dataset.drawn) return;
      canvas.width = viewport.width; canvas.height = viewport.height;
      await page.render({ canvas, viewport, annotationMode: lib.AnnotationMode.ENABLE }).promise;
    } catch { if (!closed) canvas.replaceWith(p(`Page ${canvas.dataset.page} can't be shown.`)); }
  };
  // Pages far from view are emptied again: a long scan would otherwise fill the phone's memory.
  watch = new IntersectionObserver((seen) => { for (const { target, isIntersecting } of seen) if (isIntersecting) draw(target); else if (target.dataset.drawn) { delete target.dataset.drawn; target.width = target.width; } }, { rootMargin: "100% 0px" });
  for (let n = 1; n <= doc.numPages; n++) {
    const v = (await doc.getPage(n)).getViewport({ scale: 1 }), canvas = el("canvas", { role: "img", "aria-label": `Page ${n} of ${doc.numPages}`, width: Math.round(v.width), height: Math.round(v.height) });
    if (closed) break;
    canvas.dataset.page = n; box.append(canvas); watch.observe(canvas);
  }
  return { node: box, close };
}

/** -> { node, close }. bytes are used up. */
export const view = async (bytes, { kind, name }) => (kind === "pdf" ? pdf(bytes) : image(bytes, kind, name));
