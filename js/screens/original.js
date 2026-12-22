// The original document beside what was read: a picture of each row, and the whole pages.
import { el, p, onLeave, guard } from "../ui.js";
import { openPages } from "../pages.js";
import { view } from "../viewer.js";
import { app } from "./frame.js";

const LONG = 2200;
const strip = (canvas, at) => {
  const { width: w, height: h } = canvas, y = Math.max(0, (at.y - at.h * 0.5) * h), sh = Math.min(h - y, at.h * 2 * h), pad = 0.008 * w;
  const parts = (at.parts || [at]).map((q) => { const x = Math.max(0, q.x * w - pad); return { x, w: Math.min(w - x, q.w * w + 2 * pad) }; }), wide = parts.reduce((n, q) => n + q.w, 0) + (parts.length - 1) * pad;
  const c = el("canvas", { role: "img", "aria-label": "This row in the original" }); c.width = Math.max(1, Math.round(wide)); c.height = Math.max(1, Math.round(sh));
  const g = c.getContext("2d"); let to = 0; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  for (const q of parts) { g.drawImage(canvas, q.x, y, q.w, sh, to, 0, q.w, c.height); to += q.w + pad; }
  return c;
};
/**
 * d: an open form with d.review. whole: the box for whole pages, filled when it is first needed.
 * Fills every .strip in the form; ends when the page is left.
 */
export function original(d, form, whole) {
  const { turn, shown } = guard, alive = () => turn === guard.turn && shown === guard.shown, open = [];
  let bytes = null, drawn = false;
  onLeave(() => { for (const x of open) x.close(); for (const c of form.querySelectorAll(".strip canvas")) c.width = c.height = 0; for (const b of bytes?.values() || []) b.fill(0); });
  const ready = (async () => {
    const all = new Map();
    for (const f of d.files) if (d.review.files.includes(f.id)) { const b = await app.keeper.openFile(f); if (!alive()) return void b.fill(0); all.set(f.id, b); }
    bytes = all;
  })();
  (async () => {
    try {
      await ready;
      for (const f of d.files) {
        if (!bytes?.has(f.id) || !alive()) continue;
        const rows = d.results.filter((x) => x.at?.file === f.id), left = d.review.left.filter((x) => x.at.file === f.id), wanted = [...rows.map((x) => [x.id, x.at]), ...left.map((x) => [x.id, x.at])];
        if (!wanted.length) continue;
        const book = await openPages(bytes.get(f.id).slice(), f.kind);
        try {
          for (const n of [...new Set(wanted.map(([, at]) => at.page))].sort((a, b) => a - b)) {
            if (!alive()) return;
            const canvas = await book.draw(n, { long: LONG, turn: d.review.turns[`${f.id}:${n}`] || 0 });
            if (alive()) for (const [id, at] of wanted) if (at.page === n) form.querySelector(`.strip[data-row="${id}"]`)?.replaceChildren(strip(canvas, at));
            canvas.width = canvas.height = 0;
          }
        } finally { await book.close(); }
      }
    } catch (e) { if (alive()) for (const s of form.querySelectorAll(".strip:empty")) s.replaceChildren(p("The original can't be shown now. Compare with the paper, or try again later.")); }
  })();
  return { async show() {
    if (drawn) return; drawn = true; whole.replaceChildren(p("Opening…"));
    try {
      await ready;
      const nodes = [];
      for (const f of d.files) { if (!bytes?.has(f.id) || !alive()) continue; const v = await view(bytes.get(f.id).slice(), f, alive); if (!alive()) return void v.close(); open.push(v); nodes.push(v.node); }
      if (alive()) whole.replaceChildren(...nodes);
    } catch (e) { if (alive()) whole.replaceChildren(el("p", { class: "error" }, e.message)); }
  } };
}
