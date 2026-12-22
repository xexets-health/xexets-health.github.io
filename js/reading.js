// Turns a PDF or a photo into words with their places. Nothing here decides what the words mean.
// Reading: { v: 1, reader: "pdf" | "tesseract", sure, pages: [{ w, h, turn, lines: [[{ t, x, y, w, h, c }]] }] }
// Places are fractions of the page, from its top left, after turning. sure: real text only, so every character is what the document says.
import { openPages } from "./pages.js";

const LONG = 3300, MAX_PAGES = 30, FEW_WORDS = 20;
/** passing: nothing is wrong with the document; trying again may work. */
export class ReadError extends Error { constructor(text, passing = false) { super(text); this.name = "ReadError"; this.passing = passing; } }
/** Nobody is waiting for the result any more. */
export class StopError extends Error { constructor() { super("Stopped."); this.name = "StopError"; } }

/** Words in any order -> lines from top to bottom, words from left to right. A raised digit becomes a power. */
export function toLines(words) {
  const lines = [], middle = (x) => x.y + x.h / 2;
  for (const word of [...words].sort((a, b) => middle(a) - middle(b))) {
    const line = lines.findLast((l) => l.some((x) => Math.abs(middle(x) - middle(word)) < 0.5 * Math.max(x.h, word.h)));
    if (line) line.push(word); else lines.push([word]);
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x).reduce((out, x) => {
    const last = out.at(-1), touches = last && x.x - (last.x + last.w) < 0.12 * Math.max(last.h, x.h);
    if (!touches) return [...out, { ...x }];
    const power = x.h < 0.8 * last.h && x.y + x.h < last.y + 0.9 * last.h && /^[-−]?\d+$/.test(x.t) && /\d$/.test(last.t);
    last.t += power ? `^${x.t}` : x.t; last.w = x.x + x.w - last.x; last.c = Math.min(last.c, x.c);
    if (!power) { const top = Math.min(last.y, x.y); last.h = Math.max(last.y + last.h, x.y + x.h) - top; last.y = top; }
    return out;
  }, [])).sort((a, b) => middle(a[0]) - middle(b[0]));
}

const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const PICTURE = 0.15, SOME = 0.03;
/** How much of the page is pictures, 0 to 1. Hidden text means a scanner guessed it, so the whole page counts as one. */
async function pictures(lib, page, area) {
  const { fnArray, argsArray } = await page.getOperatorList(), { OPS } = lib, stack = [];
  const size = (x) => Math.abs(x[0] * x[3] - x[1] * x[2]);
  let m = [1, 0, 0, 1, 0, 0], covered = 0;
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i], a = argsArray[i];
    if (f === OPS.save || f === OPS.paintFormXObjectBegin) { stack.push(m); if (f !== OPS.save && a?.[0]) m = times(m, a[0]); }
    else if (f === OPS.restore || f === OPS.paintFormXObjectEnd) m = stack.pop() || m;
    else if (f === OPS.transform) m = times(m, a);
    else if (f === OPS.setTextRenderingMode && a[0] === 3) return 1;   // hidden text
    else if ([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject].includes(f)) covered += size(m);
    // Many small pictures are drawn in one go, each with its own place.
    else if (f === OPS.paintImageXObjectRepeat) covered += size(m) * Math.abs(a[1] * a[2]) * (a[3].length / 2);
    else if (f === OPS.paintImageMaskXObjectRepeat) covered += size(m) * Math.abs(a[1] * a[4] - a[2] * a[3]) * (a[5].length / 2);
    else if (f === OPS.paintInlineImageXObjectGroup || f === OPS.paintImageMaskXObjectGroup) for (const x of f === OPS.paintInlineImageXObjectGroup ? a[1] : a[0]) covered += size(m) * size(x.transform);
  }
  return covered / area;
}
/** The words of a page with real text, or null when it has to be read as a picture. */
async function realText(lib, page) {
  const { items } = await page.getTextContent(), words = [], ways = [0, 0, 0, 0], plain = page.getViewport({ scale: 1 });
  // Which way does most of the text run on the screen? Turn the page so that it runs to the right.
  for (const { str, transform: [a, b] } of items) { const [x0, y0] = plain.convertToViewportPoint(0, 0), [x1, y1] = plain.convertToViewportPoint(a, b); ways[(Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 2)) + 4) % 4] += str.trim().length; }
  const turn = (360 - 90 * ways.indexOf(Math.max(...ways))) % 360, view = page.getViewport({ scale: 1, rotation: (page.rotate + turn) % 360 });
  for (const { str, transform, width } of items) {
    if (!str.trim()) continue;
    const [a, b, , , e, f] = transform, size = Math.hypot(transform[2], transform[3]) || Math.hypot(a, b), along = Math.hypot(a, b) || 1;
    // From the start to the end of the baseline, then up by the height of the letters.
    const place = (from, to) => { const p = [[from, -0.2], [to, -0.2], [from, 0.8], [to, 0.8]].map(([d, up]) => view.convertToViewportPoint(e + (a / along) * d - (b / along) * up * size, f + (b / along) * d + (a / along) * up * size)), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys); return { x: x / view.width, y: y / view.height, w: (Math.max(...xs) - x) / view.width, h: (Math.max(...ys) - y) / view.height }; };
    for (const m of str.matchAll(/\S+/g)) words.push({ t: m[0].replaceAll("\u03bc", "\u00b5"), ...place((m.index / str.length) * width, ((m.index + m[0].length) / str.length) * width), c: 100 });
  }
  const part = words.length < FEW_WORDS ? 1 : await pictures(lib, page, view.width * view.height);
  if (part > PICTURE) return null;
  return { ...(part > SOME && { picture: true }), w: Math.round(view.width), h: Math.round(view.height), turn, lines: toLines(words) };
}

/** One worker for a whole document; it holds the page being read, so it always ends with it. */
function reader(alive) {
  let worker = null, waiting = null;
  const settle = (how, value) => { const w = waiting; waiting = null; w?.[how](value); };
  const watch = setInterval(() => { if (!alive()) stop(); }, 100);
  function stop() { clearInterval(watch); worker?.terminate(); worker = null; settle("no", new StopError()); }
  return { stop, read: (canvas, onProgress) => new Promise((ok, no) => {
    const { width: w, height: h } = canvas, px = canvas.getContext("2d").getImageData(0, 0, w, h).data, grey = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    if (!alive()) { grey.fill(0); return no(new StopError()); }
    waiting = { ok, no };
    if (!worker) {
      worker = new Worker(new URL("./ocr-worker.js", import.meta.url));
      worker.onerror = () => settle("no", new ReadError("The text reader couldn't start. Check the connection and try again.", true));
    }
    worker.onmessage = ({ data }) => { if (data.type === "progress") onProgress(data.at); else if (data.type === "words") settle("ok", data.words); else { const loading = data.loading; worker?.terminate(); worker = null; settle("no", new ReadError(loading ? "The text reader couldn't be loaded. Check the connection and try again." : "This page couldn't be read this time. Try again, or fill it in yourself.", true)); }; };
    worker.postMessage({ type: "read", w, h, grey: grey.buffer }, [grey.buffer]);
  }) };
}
const sureOf = (words) => words.reduce((n, x) => n + (x.t.length > 1 && x.c > 60 ? x.t.length : 0), 0);

/** onProgress gets 0 to 1. alive() turns false when the reading is no longer wanted. */
export async function readFile(bytes, { kind, onProgress = () => {}, alive = () => true }) {
  let book, ocr = null, best = 0;
  const progress = (x) => { if (x > best) { best = Math.min(1, x); onProgress(best); } }, need = () => { if (!alive()) throw new StopError(); };
  try { book = await openPages(bytes, kind); } catch (e) { throw new ReadError(e.message, /HEIC/.test(e.message)); }
  try {
    if (book.count > MAX_PAGES) throw new ReadError(`This document has ${book.count} pages. The app reads up to ${MAX_PAGES}.`);
    const pages = []; let sure = true;
    for (let n = 1; n <= book.count; n++) {
      need();
      const text = kind === "pdf" ? await realText(book.lib, await book.page(n)) : null;
      if (text) { pages.push(text); progress(n / book.count); continue; }
      sure = false; ocr ??= reader(alive);
      const look = async (turn, long, from, to) => {
        need();
        const canvas = await book.draw(n, { turn, long }), size = { w: canvas.width, h: canvas.height };
        try { return { ...size, turn, words: await ocr.read(canvas, (p) => progress((n - 1 + from + (to - from) * p) / book.count)) }; } finally { canvas.width = canvas.height = 0; }
      };
      let page = await look(0, LONG, 0, 0.6);
      if (sureOf(page.words) < 60) {   // hardly anything was understood: perhaps it's on its side
        let turned = null;
        for (const turn of [270, 90, 180]) { const p = await look(turn, LONG / 2, 0.6, 0.8); if (sureOf(p.words) > sureOf((turned || page).words) * 1.5 + 10) turned = p; }
        if (turned) page = await look(turned.turn, LONG, 0.8, 1);
      }
      const lines = new Map();
      for (const { line, ...x } of page.words) lines.set(line, [...(lines.get(line) || []), x]);
      pages.push({ w: page.w, h: page.h, turn: page.turn, lines: [...lines.values()] }); progress(n / book.count);
    }
    need(); progress(1);
    return { v: 1, reader: sure ? "pdf" : "tesseract", sure, pages };
  } catch (e) {
    if (e instanceof ReadError || e instanceof StopError) throw e;
    throw alive() ? new ReadError("This document couldn't be read this time. Try again, or fill it in yourself.", true) : new StopError();
  } finally { ocr?.stop(); await book.close(); }
}
