// The trend chart. layout() works out where things go; the rest draws it as SVG.
import { showDate } from "./values.js";

const time = (date) => { const [y, m = 1, d = 1] = date.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const clean = (n) => Number(n.toPrecision(12));
/** About three round numbers covering low to high. */
export function ticks(low, high) {
  const rough = (high - low) / 3 || Math.abs(high) || 1, mag = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((s) => s >= rough), out = [];
  for (let v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-9; v += step) out.push(clean(v));
  return out;
}

/** points: from trends(). -> { dots, lines, bands, ticks, dates }, in a box w by h with the margins given. */
export function layout(points, { w, h, left = 0, right = 0, top = 0, bottom = 0 }) {
  if (!points.length) return { dots: [], lines: [], bands: [], ticks: [], dates: [] };
  const all = points.flatMap((p) => [p.number, p.range?.low, p.range?.high]).filter((n) => n !== null && n !== undefined);
  let low = Math.min(...all), high = Math.max(...all);
  const pad = (high - low || Math.abs(high) || 1) * 0.12; low = low >= 0 && low - pad < 0 ? 0 : low - pad; high += pad;
  const t = points.map((p) => time(p.date)), t0 = Math.min(...t), t1 = Math.max(...t), wide = w - left - right, tall = h - top - bottom;
  const x = (v) => (t1 === t0 ? left + wide / 2 : left + ((v - t0) / (t1 - t0)) * wide), y = (v) => top + (1 - (v - low) / (high - low)) * tall;
  const dots = points.map((p, i) => ({ x: x(t[i]), y: y(p.number), flag: p.flag, open: !!p.sign, point: p })), lines = [], bands = [];
  // "<0.3" isn't a known value, so the line doesn't pass through it.
  for (let i = 1; i < dots.length; i++) if (!dots[i].open && !dots[i - 1].open) lines.push([dots[i - 1], dots[i]]);
  // Each range covers its own result, up to halfway to its neighbours.
  dots.forEach((d, i) => { const r = d.point.range; if (!r) return; const a = i ? (dots[i - 1].x + d.x) / 2 : left, b = i < dots.length - 1 ? (d.x + dots[i + 1].x) / 2 : w - right, up = r.high === null ? top : y(r.high), down = r.low === null ? h - bottom : y(r.low); if (b > a) bands.push({ x: a, y: up, w: b - a, h: Math.max(1, down - up) }); });
  const ends = points.length > 1 && t1 > t0 ? [points[0], points.at(-1)] : [points[0]];
  return { dots, lines, bands, ticks: ticks(low, high).map((v) => ({ v, y: y(v) })), dates: ends.map((p) => ({ x: x(time(p.date)), text: showDate(p.date) })) };
}

const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids.flat(Infinity)); return n; };
const r1 = (n) => Math.round(n * 10) / 10;
/** Shape as well as colour tells a flag: down for low, up for high, a diamond for marked, hollow for "<" and ">". */
function mark({ x, y, flag, open }, s) {
  const cls = `dot${flag ? " flagged" : ""}${open ? " open" : ""}`, pts = { low: [[-s, -s * 0.8], [s, -s * 0.8], [0, s]], high: [[-s, s * 0.8], [s, s * 0.8], [0, -s]], marked: [[-s, 0], [0, -s], [s, 0], [0, s]] }[flag];
  return pts ? svg("polygon", { class: cls, points: pts.map(([a, b]) => `${r1(x + a)},${r1(y + b)}`).join(" ") }) : svg("circle", { class: cls, cx: r1(x), cy: r1(y), r: s * 0.8 });
}
const drawing = (l, s, only) => [...l.bands.map((b) => svg("rect", { class: "band", x: r1(b.x), y: r1(b.y), width: r1(b.w), height: r1(b.h) })), ...l.lines.map(([a, b]) => svg("line", { class: "trend", x1: r1(a.x), y1: r1(a.y), x2: r1(b.x), y2: r1(b.y) })), ...(only ? l.dots.slice(-1) : l.dots).map((d) => mark(d, s))];

/** The small one beside a result. It repeats what is written next to it, so screen readers skip it. */
export function spark(points) {
  const some = points.slice(-12);
  return svg("svg", { class: "spark", viewBox: "0 0 72 32", width: 72, height: 32, "aria-hidden": "true" }, drawing(layout(some, { w: 72, h: 32, left: 6, right: 6, top: 5, bottom: 5 }), 5, true));
}
/** The big one. The table under it holds the same values. */
export function chart(points, width = 560) {
  const w = Math.max(280, Math.min(720, width)), h = 220, l = layout(points, { w, h, left: 46, right: 14, top: 14, bottom: 28 });
  return svg("svg", { class: "chart", viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" },
    l.ticks.map((t) => [svg("line", { class: "grid", x1: 46, x2: w - 14, y1: r1(t.y), y2: r1(t.y) }), svg("text", { x: 40, y: r1(t.y + 4), "text-anchor": "end" }, String(t.v))]), drawing(l, 6),
    l.dates.map((d, i) => svg("text", { x: r1(d.x), y: h - 6, "text-anchor": l.dates.length === 1 ? "middle" : i ? "end" : "start" }, d.text)));
}
