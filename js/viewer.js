// Shows an attachment inside the app. Nothing decrypted is written to the device, and close() lets go of all of it.
import { el, p } from "./ui.js";
import { openPdf } from "./pages.js";

/** For IntersectionObserver: up to a screen away, whether the window or a part of it scrolls. */
export const NEAR = { rootMargin: "50% 0px", scrollMargin: "50% 0px" };
const SHARP = 2.5, MAX_PIXELS = 12e6;   // iPhones refuse larger canvases

function image(bytes, kind, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: kind })), box = el("div", { class: "pages" });
  const img = el("img", { src: url, alt: name, onerror: () => box.replaceChildren(p(kind === "image/heic" ? "This browser can't show HEIC photos. Safari can." : "This photo can't be shown. It may be damaged.")) });
  box.append(img);
  return { node: box, close: () => { img.removeAttribute("src"); box.replaceChildren(); URL.revokeObjectURL(url); } };
}

async function pdfPages(bytes, alive) {
  let closed = false, watch = null, pdf = null;
  const pages = new Map();   // canvas -> { n, w, h, want, shown, busy, task }
  const close = () => { closed = true; watch?.disconnect(); for (const x of pages.values()) x.task?.cancel(); for (const c of box.querySelectorAll("canvas")) c.width = c.height = 0; box.replaceChildren(); return pdf?.close(); };
  const box = el("div", { class: "pages" });
  const { lib, doc } = pdf = await openPdf(bytes);
  /** Brings one page to the state wanted, however often that changes meanwhile: PDF.js can't draw twice on one canvas at once. */
  async function settle(canvas) {
    const s = pages.get(canvas);
    if (s.busy) return;
    s.busy = true;
    try {
      while (!closed && s.want !== s.shown) {
        if (!s.want) { canvas.width = s.w; canvas.height = s.h; s.shown = false; delete canvas.dataset.drawn; continue; }
        const page = await doc.getPage(s.n), size = page.getViewport({ scale: 1 }), wide = canvas.clientWidth || 600;
        const scale = Math.min((wide / size.width) * Math.min(SHARP, Math.max(2, devicePixelRatio || 1)), Math.sqrt(MAX_PIXELS / (size.width * size.height))), viewport = page.getViewport({ scale });
        if (closed || !s.want) continue;
        canvas.width = viewport.width; canvas.height = viewport.height;
        s.task = page.render({ canvas, viewport, annotationMode: lib.AnnotationMode.ENABLE });
        try { await s.task.promise; s.shown = true; canvas.dataset.drawn = "1"; }
        catch (e) { if (e?.name !== "RenderingCancelledException") throw e; if (!s.want && !closed) { canvas.width = s.w; canvas.height = s.h; } }
        finally { s.task = null; }
      }
    } catch { if (!closed) canvas.replaceWith(p(`Page ${s.n} can't be shown.`)); }
    s.busy = false;
  }
  // Pages far from view are emptied again: a long scan would otherwise fill the phone's memory.
  watch = new IntersectionObserver((seen) => { for (const { target, isIntersecting } of seen) { const s = pages.get(target); s.want = isIntersecting; if (!isIntersecting) s.task?.cancel(); settle(target); } }, { rootMargin: "100% 0px", scrollMargin: "100% 0px" });
  for (let n = 1; n <= doc.numPages; n++) {
    if (!alive()) { await close(); break; }
    const v = (await doc.getPage(n)).getViewport({ scale: 1 }), w = Math.round(v.width), h = Math.round(v.height), canvas = el("canvas", { role: "img", "aria-label": `Page ${n} of ${doc.numPages}`, width: w, height: h });
    pages.set(canvas, { n, w, h, want: false, shown: false, busy: false, task: null }); box.append(canvas); watch.observe(canvas);
  }
  return { node: box, close };
}

/** -> { node, close }. bytes are used up. alive() is false once nobody is waiting for it any more. */
export const view = async (bytes, { kind, name }, alive = () => true) => (kind === "pdf" ? pdfPages(bytes, alive) : image(bytes, kind, name));
