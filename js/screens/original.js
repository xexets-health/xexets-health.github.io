// The original document beside what was read: a picture of each row, and the whole pages.
import { el, p, onLeave, guard } from "../ui.js";
import { openPages } from "../pages.js";
import { view } from "../viewer.js";
import { app } from "./frame.js";

const LONG = 2200;
const strip = (canvas, at) => {
  const { width: w, height: h } = canvas, y = Math.max(0, (at.y - at.h * 0.5) * h), sh = Math.min(h - y, at.h * 2 * h), pad = 0.008 * w;
  const small = Math.round(sh * 0.32), g0 = document.createElement("canvas").getContext("2d"); g0.font = `${small}px system-ui, sans-serif`;
  // The heading of each column goes with it, since the space between columns is left out.
  const parts = (at.parts || [at]).map((q) => { const x = Math.max(0, q.x * w - pad), own = Math.min(w - x, q.w * w + 2 * pad); return { x, own, head: q.head || "", w: Math.max(own, g0.measureText(q.head || "").width + 2 * pad) }; }), top = parts.some((q) => q.head) ? Math.round(small * 1.5) : 0, wide = parts.reduce((n, q) => n + q.w, 0) + (parts.length - 1) * pad;
  const c = el("canvas", { role: "img", "aria-label": "This row in the original" }); c.width = Math.max(1, Math.round(wide)); c.height = Math.max(1, Math.round(sh)) + top;
  const g = c.getContext("2d"); let to = 0; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  for (const q of parts) { g.fillStyle = "#4a5a60"; g.font = g0.font; g.fillText(q.head, to + pad, small); g.drawImage(canvas, q.x, y, q.own, sh, to, top, q.own, c.height - top); to += q.w + pad; }
  return c;
};
/**
 * d: an open form with d.review. whole: the box for whole pages, filled when it is first needed.
 * Fills every .strip in the form; ends when the page is left.
 */
export function original(d, form, whole) {
  const { turn, shown } = guard, alive = () => turn === guard.turn && shown === guard.shown, open = [], files = d.files.filter((f) => d.review.files.includes(f.id));
  let drawn = false;
  onLeave(() => { for (const x of open) x.close(); for (const c of form.querySelectorAll(".strip canvas")) c.width = c.height = 0; });
  /** Fetched again each time: a large document isn't kept in a phone's memory. */
  const fetched = async (f) => { const b = await app.keeper.openFile(f); if (alive()) return b; b.fill(0); return null; };
  const strips = (async () => {
    try {
      for (const f of files) {
        const rows = d.results.filter((x) => x.at?.file === f.id), left = d.review.left.filter((x) => x.at.file === f.id), wanted = [...rows.map((x) => [x.id, x.at]), ...left.map((x) => [x.id, x.at])];
        if (!wanted.length) continue;
        const b = await fetched(f); if (!b) return;
        const book = await openPages(b, f.kind);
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
      await strips;
      const nodes = [];
      for (const f of files) { const b = await fetched(f); if (!b) return; const v = await view(b, f, alive); if (!alive()) return void v.close(); open.push(v); nodes.push(v.node); }
      if (alive()) whole.replaceChildren(...nodes);
    } catch (e) { if (alive()) whole.replaceChildren(el("p", { class: "error" }, e.message)); }
  } };
}
