// Invented reports as files: a PDF with real text, a scan inside a PDF (with or without hidden text), and photos.
export const ROWS = [["Leucociti", "5,20", "10^3/µL", "4,00 - 10,00"], ["Eritrociti", "4,71", "10^6/µL", "4,50 - 5,90"], ["Emoglobina", "14,1", "g/dL", "13,0 - 17,5"], ["Ematocrito", "42,3", "%", "40,0 - 52,0"], ["Piastrine", "231", "10^3/µL", "150 - 400"], ["Glicemia", "92", "mg/dL", "70 - 100"], ["Creatinina", "0,93", "mg/dL", "0,70 - 1,20"], ["Colesterolo totale", "212 *", "mg/dL", "< 200"], ["Ferritina", "1.234 *", "ng/mL", "30 - 400"], ["PCR", "<0,1", "mg/dL", "< 0,5"], ["TSH", "1,82", "mUI/L", "0,27 - 4,20"]];
const HEAD = [[40, 60, "LABORATORIO AURORA (inventato)"], [40, 90, "Paziente: PROVA INVENTATA"], [300, 90, "Nato il: 01/01/1970"], [40, 108, "Data prelievo: 12/11/2026"], [300, 108, "Data referto: 14/11/2026"], [40, 140, "Esame"], [220, 140, "Risultato"], [310, 140, "Unità"], [400, 140, "Valori di riferimento"], [40, 164, "EMOCROMO"]];
/** Every piece of text on the page: [x, y from the top, text], in points on A4. */
export const REPORT = [...HEAD, ...ROWS.flatMap((r, i) => r.map((t, c) => [[40, 220, 310, 400][c], 186 + i * 22, t]))];

const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
/** pages: [{ texts, jpeg: { data, w, h }, hidden, rotate }] */
export function makePdf(pages) {
  const body = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"], kids = [], obj = (s) => { body.push(s); return body.length; };
  for (const { texts = [], jpeg, hidden, rotate = 0, box = [595, 842, 0, 0], strips = 1 } of pages) {
    const img = jpeg && obj(`<< /Type /XObject /Subtype /Image /Width ${jpeg.w} /Height ${jpeg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.data.length} >>\nstream\n${Array.from(jpeg.data, (b) => String.fromCharCode(b)).join("")}\nendstream`);
    const draw = `${img ? Array.from({ length: strips }, (_, i) => `q ${box[0]} 0 0 ${box[1] / strips} ${box[2]} ${box[3] + (i * box[1]) / strips} cm /I Do Q\n`).join("") : ""}${texts.map(([x, y, t]) => `BT /F1 11 Tf ${hidden ? "3 Tr " : ""}${x} ${842 - y} Td (${t.replace(/[\\()]/g, "\\$&")}) Tj ET`).join("\n")}`, c = obj(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    kids.push(obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Rotate ${rotate} /Resources << /Font << /F1 3 0 R >> ${img ? `/XObject << /I ${img} 0 R >>` : ""} >> /Contents ${c} 0 R >>`));
  }
  body[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n"; const at = body.map((b, i) => { const n = out.length; out += `${i + 1} 0 obj\n${b}\nendobj\n`; return n; }), x = out.length;
  return bytes(`${out}xref\n0 ${body.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${body.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
}
/** In a browser: the report as a JPEG, as a phone or a scanner would give it. long: pixels on the long side. */
export async function makePhoto({ long = 3300, tilt = 0, turn = 0, blur = 0, shade = false, texts = REPORT, quality = 0.7 } = {}) {
  const k = long / 842, w = Math.round(595 * k), h = long, side = turn % 180 !== 0, c = document.createElement("canvas"); c.width = side ? h : w; c.height = side ? w : h;
  const g = c.getContext("2d"); g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2); g.rotate(((turn + tilt) * Math.PI) / 180); g.translate(-w / 2, -h / 2); g.scale(k, k); if (blur) g.filter = `blur(${blur}px)`;
  g.fillStyle = "#222"; g.font = "11px Helvetica, Arial"; for (const [x, y, t] of texts) g.fillText(t, x, y);
  if (shade) { g.setTransform(1, 0, 0, 1, 0, 0); g.filter = "none"; const s = g.createLinearGradient(0, 0, c.width, c.height); s.addColorStop(0, "rgba(0,0,0,0)"); s.addColorStop(1, "rgba(0,0,0,.55)"); g.fillStyle = s; g.fillRect(0, 0, c.width, c.height); }
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", quality)); return { data: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}

const COLS = [0.067, 0.37, 0.521, 0.672], words = (cells, y) => cells.flatMap((t, c) => t.split(" ").map((w, i) => ({ t: w, x: COLS[c] + i * 0.05, y, w: 0.045, h: 0.012, c: 95 })));
/** What Apple's scanner would give for the paper copy: one unit misread, one row hard to read. */
export const SCAN = { w: 1000, h: 1400, turn: 0, lines: [words(["LABORATORIO AURORA"], 0.05), words(["Data prelievo: 12/11/2026"], 0.118), words(["Esame", "Risultato", "Unità", "Riferimento"], 0.156), words(["EMOCROMO"], 0.184), ...ROWS.slice(0, 7).map(([a, b, u, r], i) => words([a, b, a === "Piastrine" ? "10^3/pL" : u, r], 0.21 + i * 0.02613).map((w) => (a === "Ematocrito" ? { ...w, c: 40 } : w)))] };
export const STUB = `globalThis.sent = []; globalThis.webkit = { messageHandlers: { mac: { postMessage: async (m) => { sent.push(m.do); if (m.do === "scanPage") return ${JSON.stringify(JSON.stringify(SCAN))}; return { info: { version: "abc1234", touch: true } }[m.do] ?? null; } } } }; const F = fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith("/mac/")) { sent.push(u); if (u === "/mac/scan") return globalThis.noScan ? new Response("", { status: 422 }) : new Response(JSON.stringify({ id: 1, count: 1 })); return new Response(""); } return F(u, o); };`;
