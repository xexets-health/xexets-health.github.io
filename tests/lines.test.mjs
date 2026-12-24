// Lines of a readable report that used to be left over. Invented data only.
import test from "node:test";
import assert from "node:assert/strict";
import { suggest } from "../js/suggest.js";
import { bin, page, start } from "./browser.mjs";
import { STUB } from "./papers.mjs";

const extra = { tests: [], names: {}, pins: new Set(), sex: "M" }, NOW = new Date(2026, 11, 24);
/** rows: lines of [x, text] on A4. */
const read = (rows) => suggest({ v: 1, reader: "pdf", sure: true, pages: [{ w: 595, h: 842, turn: 0, lines: rows.map((cells, i) => cells.flatMap(([x, t]) => { let at = x; return t.split(" ").map((w) => { const o = { t: w, x: at / 595, y: (60 + i * 16) / 842, w: (w.length * 5.6) / 595, h: 11 / 842, c: 100 }; at += w.length * 5.6 + 3; return o; }); })) }] }, extra, NOW);
const T = [["Colesterolo totale", "212", "mg/dL", "< 200"], ["Potassio", "4,3", "mmol/L", "3,5 - 5,1"], ["TSH", "2,10", "mUI/L", "0,27 - 4,20"], ["Ferritina", "88", "ng/mL", "30 - 400"]];
const on = (xs, ts) => ts.map((t, i) => [xs[i], t]), short = (s) => s.rows.map((r) => [r.name, r.raw, r.unit, r.range]);
const whole = (rows, what, want = T) => { const s = read(rows); assert.deepEqual(short(s), want, what); assert.ok(s.rows.every((r) => r.clear), `${what}: ${JSON.stringify(s.rows.map((r) => r.why))}`); assert.deepEqual(s.left, [], what); };

test("without headings, however the columns are set", () => {
  whole(T.map(([n, v, u, r]) => [[40, n], [220, `${v} ${u}`], [400, r]]), "value and unit together");
  whole(T.map((r) => [[40, r.join(" ")]]), "single spaces");
  whole(T.map((r) => on([40, 220, 310, 400], r)), "columns");
  whole(T.map(([n, v, u, r]) => on([40, 220, 310, 400], [n, v, r, u])), "range before unit");
  whole(T.map(([n, v, u, r]) => on([40, 220, 310], [n, v, `${r} ${u}`])), "range with its unit");
  whole(T.map(([n, v, u, r]) => [[40, `${n}:`], [220, `${v} ${u}`], [400, `(${r})`]]), "colon and brackets");
  whole(T.map(([n, ...r]) => on([40, 220, 310, 400], [`${n} ..........`, ...r])), "dots up to the value");
  whole(T.map((r) => on([40, 100, 250, 320, 420], ["0123", ...r])), "a code first");
});
test("with headings: a unit beside the value or the range, limits in two columns, another word for result", () => {
  whole([on([40, 220, 400], ["Esame", "Risultato", "Riferimento"]), ...T.map(([n, v, u, r]) => [[40, n], [220, `${v} ${u}`], [400, r]])], "value and unit");
  whole([on([40, 220, 310], ["Test", "Result", "Reference range"]), ...T.map(([n, v, u, r]) => [[40, n], [220, v], [310, `${r} ${u}`]])], "range and unit");
  whole([on([40, 220, 310, 400, 450], ["Test", "Result", "Units", "Low", "High"]), ...T.slice(1).map(([n, v, u, r]) => on([40, 220, 310, 400, 450], [n, v, u, ...r.split(" - ")]))], "low and high", T.slice(1));
  whole([on([40, 220, 310, 400], ["Esame", "Misura", "Unità", "Riferimento"]), ...T.map((r) => on([40, 220, 310, 400], r))], "misura");
});
test("results of several days: the latest one is taken, wherever its column is, and gives the date", () => {
  for (const days of [["12/03/2024", "10/09/2024", "11/03/2025"], ["11/03/2025", "10/09/2024", "12/03/2024"]]) {
    const at = days.indexOf("11/03/2025"), s = read([on([40, 200, 270, 340, 410, 480], ["Esame", ...days, "Unità", "Riferimento"]), ...T.map(([n, v, u, r]) => on([40, 200, 270, 340, 410, 480], [n, ...days.map((_, i) => (i === at ? v : "7")), u, r]))]);
    assert.deepEqual(short(s), T); assert.ok(s.rows.every((r) => r.clear)); assert.equal(s.date, "2025-03-11"); assert.deepEqual(s.left, []);
  }
  const gone = read([on([40, 200, 270, 340], ["Esame", "12/03/2024", "11/03/2025", "Unità"]), on([40, 200, 340], ["TSH", "2,10", "mUI/L"])]); assert.equal(gone.rows.length, 0, "an old value is never taken for the latest"); assert.equal(gone.left.length, 1);
});
test("two numbers that could both be the result are never clear, but come filled in", () => {
  const s = read(T.map(([n, v, u, r]) => on([40, 220, 280, 400, 460], [n, v, "7", u, r]))); assert.ok(s.rows.every((r) => !r.clear)); assert.equal(s.rows.length + s.left.length, 4);
  assert.deepEqual(s.left[0].parts, { name: "Colesterolo totale", raw: "212", unit: "mg/dL", range: "< 200" });
});
test("a name with a number in it stays whole", () => {
  const s = read([[[40, "CA 125 12 U/mL < 35"]], [[40, "Vitamina B12 412 pg/mL 200 - 900"]]]); assert.deepEqual(short(s), [["CA 125", "12", "U/mL", "< 35"], ["Vitamina B12", "412", "pg/mL", "200 - 900"]]);
});
test("sentences and addresses are kept apart from what may be a result", () => {
  const PROSE = ["Il paziente riferisce dolore da 3 settimane.", "Il colesterolo va tenuto sotto 100 secondo le linee guida.", "Rischio basso: inferiore a 116 mg/dL", "Controllo tra 6 mesi, 20 mg la sera.", "Via Roma 12, 00100 Roma, tel 06 1234567", "Referto del 12/03/2024 ore 10:30"].map((t) => [[40, t]]);
  const s = read([on([40, 220, 310, 400], ["Esame", "Risultato", "Unità", "Riferimento"]), ...T.map((r) => on([40, 220, 310, 400], r)), ...PROSE]);
  assert.deepEqual(short(s), T); assert.equal(s.left.length, PROSE.length, "nothing disappears"); assert.deepEqual(s.left.filter((l) => l.parts).map((l) => l.text), []);
  const only = read(PROSE); assert.deepEqual(only.rows, []); assert.equal(only.kind, "note");
});

test("a report with characters nobody sees, names that go on below and ranges by class", () => {
  const X = [44, 262, 301, 474], junk = [[[28, "1"]], [[28, "."]]], s = read([on([28, 242, 301, 414], [".Esame", "Risultatoa", "Unità", "Valori di Riferimento"]), [[224, "Chimica Clinica"]], [[28, "b"]], ...junk,
    on(X, ["FERRITINA", "61.2", "ng/ml", "30 - 400"]), [[44, "................................"]], ...junk, on(X, ["TSH - TIREOTROPINA", "2.10", "uUI/ml", "0.27 - 4.20"]), [[44, "................................"]],
    on([44, 275, 310, 474], ["VITAMINA D 25-OH totale (D3 25-OH + D2 25-", "25.1 *", "ng/ml", "< 20 Carenza"]), on([44, 474], ["OH)", "21-29 Insufficienza"]), [[474, "> 30 Sufficienza"]], [[44, "................................"]], [],
    on(X, ["ZINCO Sierico", "655", "ug/L", "Popolazione generale:"]), [[474, "700 - 1200"]], [], [], [[446, "Metodica modificata dal"]], [[499, "18/03/21"]],
    on([44, 275, 310, 474], ["ANTICORPI ANTI ANTIGENI NUCLEARI", "0.4", "Ratio", "< 0.7 Negativo"]), on([44, 474], ["ESTRAIBILI (ENA)", "0.7 - 1.0 Dubbio"]), [[474, "> 1.0 Positivo"]], [], [], on([44, 262, 474], ["ANA - IFI", "Assenti", "Assenti"]), [], [], [[238, "Pagina: 1/2"]]].filter((l, i, a) => l.length || a[i]));
  assert.deepEqual(s.rows.map((r) => [r.name, r.raw, r.range, r.test, r.clear]), [["FERRITINA", "61.2", "30 - 400", "ferritin", true], ["TSH - TIREOTROPINA", "2.10", "0.27 - 4.20", "tsh", true], ["VITAMINA D 25-OH totale (D3 25-OH + D2 25-OH)", "25.1 *", "> 30", "vitamin-d", true], ["ZINCO Sierico", "655", "700 - 1200", "zinc", true], ["ANTICORPI ANTI ANTIGENI NUCLEARI ESTRAIBILI (ENA)", "0.4", "< 0.7", "ena", true], ["ANA - IFI", "Assenti", "Assenti", "ana", true]]);
  assert.deepEqual(s.left.map((l) => l.text), ["18/03/21"]);
});
test("a row without its value isn't taken for more of the row above", () => {
  const s = read([on([40, 220, 310, 400], ["Esame", "Risultato", "Unità", "Riferimento"]), on([40, 220, 310, 400], T[1]), on([40, 400], ["Ferritina", "30 - 400"])]); assert.deepEqual(short(s), [T[1]]); assert.deepEqual(s.left.map((l) => l.text), ["Ferritina 30 - 400"]);
});
test("a letter that mentions a value stays a letter", () => { const s = read([[[40, "Gentile collega,"]], [[40, "Emoglobina 14,1 g/dL nella norma."]], [[40, "Cordiali saluti"]]]); assert.equal(s.kind, "letter"); assert.equal(s.rows.length + s.left.length, 1); });

const SETUP = `const P=await import('/tests/papers.mjs'), {saveEntry,textStates}=await import('/js/entries.js'); const rows=[['Potassio','4,3','7,1','mmol/L','3,5 - 5,1'],['TSH','2,10','7,2','mUI/L','0,27 - 4,20'],['Zonulina','12','9','ng/mL','2 - 20'],['Calprotettinina','31','30','ng/mL','2 - 50']], texts=[[40,60,'LABORATORIO AURORA'],[40,80,'Data prelievo: 12/11/2026'],[40,140,'Ferritina'],[220,140,'88'],[340,140,'ng/mL'],[430,140,'30 - 400'],...rows.flatMap((r,i)=>r.map((t,c)=>[[40,220,280,340,430][c],160+i*20,t])),[40,300,'Controllo tra 6 mesi, poi si vede']];
  const f=await demo.keeper.attach({name:'Referto.pdf',bytes:P.makePdf([{texts}])}); await demo.keeper.save((r)=>saveEntry(r,{id:'pdf1',kind:'lab',date:'',dateIs:'',title:'',labels:[],place:'',person:'',text:'',files:[f],results:[]})); await (await import('/js/screens/texts.js')).findText(); await until(()=>textStates(rec()).get(f.id)); const T=await import('/js/screens/tidy.js'); const saved=()=>Object.values(rec().items).filter(i=>i.type==='result'&&!i.deleted&&i.entry==='pdf1'), btn=(re)=>[...document.querySelectorAll('button')].find(x=>re.test(x.textContent));`;
test("lines left over, all together", { skip: !bin && "no Chromium test browser found" }, async (t) => {
  await start(t); const run = async (tt, code) => { const js = await page(tt, "/?demo=records", STUB); await js.size(1440, 900); return js(SETUP + code); };
  await Promise.all([
    t.test("Tidy up: added at once, filled in, and saved only after a yes", async (tt) => {
      const r = await run(tt, "T.tidyOne('pdf1'); await until(()=>document.querySelector('.save button')); const o=[btn(/^Save/).textContent, /4 lines may be results/.test(text()), /1 other line/.test(text())]; btn(/^Add all 4/).click(); await w(50); const vals=[...document.querySelectorAll('.found-row:not(.found-head)')].map(x=>['name','raw','unit'].map(k=>x.querySelector('[data-key='+k+']').value).join('|')); o.push(vals, btn(/^Save/).textContent); btn(/^Keep 2 unknown/).click(); await w(50); btn(/^Tick all/).click(); await w(50); o.push(btn(/^Save/).textContent); btn(/^Save/).click(); await until(()=>saved().length); return [...o, saved().map(x=>x.name+' '+x.raw).sort()]");
      assert.deepEqual(r, ["Save 1 value", true, true, ["Ferritina|88|ng/mL", "Potassio|4,3|mmol/L", "TSH|2,10|mUI/L", "Zonulina|12|ng/mL", "Calprotettinina|31|ng/mL"], "Save 1 value", "Save 5 values", ["Calprotettinina 31", "Ferritina 88", "Potassio 4,3", "TSH 2,10", "Zonulina 12"]]);
    }),
    t.test("the record's form: the same, and all of them can be put aside", async (tt) => {
      const r = await run(tt, "const {editEntry}=await import('/js/screens/edit.js'), {editable}=await import('/js/entries.js'); editEntry(editable(rec(),'pdf1')); await w(100); btn(/^Fill in values/).click(); await until(()=>btn(/^Add all 4/)); btn(/^Add all 4/).click(); await w(50); const o=[[...document.querySelectorAll('.result .cells')].map(x=>[...x.querySelectorAll('input')].slice(0,2).map(i=>i.value).join('|'))]; btn(/^Not a result/).click(); await w(50); o.push(/Not understood/.test(text())); go('Cancel'); await w(50); btn(/^(Discard|Leave|Don't save|Yes)/)?.click(); await w(50); editEntry(editable(rec(),'pdf1')); await w(100); btn(/^Fill in values/).click(); await until(()=>btn(/^None of these/)); btn(/^None of these/).click(); await w(50); return [...o, /Not understood/.test(text())]");
      assert.deepEqual(r[0].filter((x) => x !== "|"), ["Ferritina|88", "Potassio|4,3", "TSH|2,10", "Zonulina|12", "Calprotettinina|31"]); assert.deepEqual(r.slice(1), [false, false]);
    }),
  ]);
});
