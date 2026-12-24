// Invented data for trying the screens on localhost: ?demo starts empty, ?demo=records has records and the password below.
import { FakeDrive } from "./fake-drive.mjs";
import { Keeper } from "../js/keeper.js";
import { memoryLocal } from "../js/local.js";
import { putItem } from "../js/records.js";
import { saveEntry, saveHealth, pin } from "../js/entries.js";

export const PASSWORD = "demo-lantern-orbit-kiosk";
/** A small, valid PDF with one line on each page. */
export function samplePdf(...lines) {
  const kids = lines.map((_, i) => `${4 + i * 2} 0 R`).join(" "), body = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Kids [${kids}] /Count ${lines.length} >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  for (const l of lines) { const s = `BT /F1 24 Tf 60 700 Td (${l}) Tj ET`; body.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${body.length + 2} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); }
  let out = "%PDF-1.4\n"; const at = body.map((b, i) => { const n = out.length; out += `${i + 1} 0 obj\n${b}\nendobj\n`; return n; }), x = out.length;
  out += `xref\n0 ${body.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${body.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
export const samplePhoto = () => Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

const lab = (id, date, place, rows, more = {}) => ({ id, kind: "lab", date, dateIs: "sample", place, labels: [], title: "", person: "", text: "", files: [], results: rows.map(([name, raw, unit, range, test], i) => ({ id: `${id}-${i}`, name, raw, unit, range, note: "", test })), ...more });
const REPORTS = [
  lab("lab1", "14/3/2023", "Laboratorio Aurora", [["Emoglobina", "13,9", "g/dL", "13,0 - 17,5"], ["Piastrine", "221", "10^9/L", "150 - 400"], ["Glicemia", "91", "mg/dL", "70 - 100"], ["Colesterolo LDL", "121", "mg/dL", "< 130"], ["TSH", "1,90", "mUI/L", "0,40 - 4,00"], ["Vitamina D", "31", "ng/mL", "30 - 100", "vitamin-d"], ["Ferritina", "96", "ng/mL", "30 - 400"]], { labels: ["Controllo annuale"] }),
  lab("lab2", "2/5/2025", "Harbour Clinic", [["Haemoglobin", "14.4", "g/dL", "13.0 - 17.5"], ["Platelets", "240", "10^9/L", "150 - 400"], ["Fasting glucose", "5.2", "mmol/L", "3.9 - 5.6"], ["LDL cholesterol", "3.4", "mmol/L", "< 3.4"], ["TSH", "2.30", "mIU/L", "0.40 - 4.00"], ["CRP", "< 0.6", "mg/L", "< 5"]], { labels: ["Yearly check"] }),
  lab("lab3", "12/11/2026", "Laboratorio Aurora", [["Emoglobina", "14,2", "g/dL", "13,0 - 17,5"], ["Piastrine", "236", "10^9/L", "150 - 400"], ["Glicemia", "94", "mg/dL", "70 - 100"], ["Colesterolo LDL", "138", "mg/dL", "< 130"], ["TSH", "2,10", "mUI/L", "0,40 - 4,00"], ["Vitamina D", "18,6 *", "ng/mL", "30 - 100", "vitamin-d"], ["Proteine urine", "negativo", "", "negativo"]], { labels: ["Controllo annuale"], text: "Digiuno da 12 ore." }),
];
const OTHERS = [
  { id: "scan1", kind: "scan", date: "3/2024", place: "Harbour Clinic", person: "Dr Ellis", labels: ["Knee"], title: "Knee ultrasound", text: "No tear. Mild swelling under the kneecap." },
  { id: "visit1", kind: "visit", date: "20/5/2025", place: "Harbour Clinic", person: "Dr Ellis", labels: ["Knee", "Yearly check"], title: "", text: "Exercises twice a week, then see how it feels." },
  { id: "vacc1", kind: "vaccination", date: "9/5/2022", place: "", person: "", labels: [], title: "Tetanus", text: "" },
];
export async function demo(events, kind) {
  const drive = new FakeDrive(Date.now), local = memoryLocal(), prf = new Uint8Array(32).fill(9);
  const passkeys = { create: async () => ({ credentialId: new Uint8Array([1, 2, 3, 4]), prf }), get: async () => prf };
  const signin = { accountId: "demo", username: "demo@example.com", accountChanged: false, init: async () => true, signIn: async () => { drive.signedOut = false; location.reload(); }, signOut: async () => location.reload() };
  if (kind === "touch") { const k = new Keeper({ drive, local, passkeys }); await k.start(); await k.prepare(PASSWORD); await k.finishSetup(); await k.addPasskey("iPhone"); await k.lock(); }   // this device already opens with Face ID
  if (kind === "records") {
    const k = new Keeper({ drive, local: memoryLocal(), passkeys });
    await k.start(); await k.prepare(PASSWORD); await k.finishSetup();
    const files = [await k.attach({ name: "Referto novembre.pdf", bytes: samplePdf("Referto inventato", "Second page") }), await k.attach({ name: "Paper copy.png", bytes: samplePhoto() })];
    await k.save((r) => {
      for (const text of ["Dentist said to come back in six months.", "Vaccinazione antitetanica fatta il 3 marzo.\nProssimo richiamo tra 10 anni.", "Knee pain after long walks, better with the new shoes. Ask about it at the next visit."]) putItem(r, { type: "note", text });
      for (const d of [...REPORTS, ...OTHERS.map((o) => ({ dateIs: "", files: [], ...o }))]) saveEntry(r, d.id === "lab3" ? { ...d, files } : d);
      saveHealth(r, { type: "allergy", id: "h1", name: "Penicillin", reaction: "rash", text: "" });
      saveHealth(r, { type: "medication", id: "h2", name: "Vitamin D3", dose: "1000 IU", how: "daily", since: "11/2026", until: "", text: "" });
      pin(r, "tsh", true);
    });
    await k.lock();
  }
  const keeper = new Keeper({ drive, local, passkeys, ...events });
  globalThis.demo = { drive, local, keeper, signin, samplePdf, samplePhoto };
  return { keeper, signin, local };
}
