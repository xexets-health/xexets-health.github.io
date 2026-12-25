// From the words of a document to a suggestion the user can check. Whatever isn't certain is marked, and says why.
import { readValue, readRange, rangeFor, bySex, readDate } from "./values.js";
import { matchTest, readUnit, isUnit, unitOf } from "./catalogue.js";
import { checkResult } from "./entries.js";

const plain = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const textOf = (words) => words.map((w) => w.t).join(" "), SURE = 80, FAR = 0.05;
const middle = (l) => l.words.length && l.words.reduce((n, w) => n + w.y + w.h / 2, 0) / l.words.length;

// ------------------------------------------------------------------ the page as a table
const ROLES = [["old", /\bprec(ed\p{L}*)?\b|previous|\bprior|storic[oi]|\blast\b|\bultim[oaie]\b/u], ["low", /^(min(im[oi])?\.?$|low(er)?\b|inferiore$|limite inf)/], ["high", /^(max\.?$|massim[oi]$|high\b|upper\b|superiore$|limite sup)/], ["skip", /^(metod[oi]|method|note?|comment[oi]?|codice|code|campione|specimen)\b/], ["range", /riferimento|intervall|\brange\b|reference|normal|limiti/], ["unit", /^(unita\b|u\.? ?m\.?$|units?\b)/], ["result", /^(risultat|misura(to)?$|esito|results?\b|valor[ei]$|values?$)/], ["mark", /^(flag|segno|asterisco|\*)$/], ["name", /^(esam[ei]\b|analisi|tests?\b|parametr|analit|determinazion|prova\b|investigation|analyte|descrizione|description|component)/]];
const DAY = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}(?: \d{1,2}[:.]\d{2})?$/;   // a date as a heading: results from another day
const LONE = /^[([]?(uomo|uomini|maschi[oe]?|donn[ae]|femmin[ae]|males?|females?|men|women|m|f)[)\]]?\s*[:.=]?$/i;
const both = (t) => rangeFor(t, { sex: "M" }) !== t && rangeFor(t, { sex: "F" }) !== t;
// Some PDFs have characters nobody sees stuck to a heading: ".Esame".
const roleOf = (t) => { const p = plain(t), bare = p.replace(/^[^\p{L}]+(?=\p{L}{2})/u, ""); return ROLES.find(([, re]) => re.test(bare))?.[0]; };
/** Which of these headings is the latest day? -1 if that isn't certain. */
function latest(cells) {
  const at = cells.map((c) => { if (!DAY.test(c.text)) return 0; const [d, m, y] = c.text.split(" ")[0].split(/[/.-]/).map(Number); return (y < 100 ? 2000 + y : y) * 10000 + m * 100 + d; }), top = Math.max(...at);
  return top && at.filter((x) => x === top).length === 1 ? at.indexOf(top) : -1;
}
const MARK = /^(\*+|[↑↓]+|H{1,2}|L{1,2})$/, NOTE = /^(metod[oi]|method|not[ae]\b|campione|sample|commento|comment)/, PAGE_NUMBER = /\b(pagina|page|pag\.?)[\s:]*\d/;

/** A line's words, parted where the space between them is as wide as between columns. */
function cellsOf(words, h, page) {
  const out = [];
  for (const w of words) {
    const last = out.at(-1), gap = last && (w.x - last.right) * page.w;
    if (last && gap < 0.75 * h * page.h) { last.words.push(w); last.right = w.x + w.w; } else out.push({ words: [w], x: w.x, right: w.x + w.w });
  }
  for (const c of out) c.text = textOf(c.words);
  // "Uomo:" and its range belong together, and so do the ranges for men and for women beside each other.
  for (let i = 0; i < out.length; i++) while (out[i + 1] && ((LONE.test(out[i].text) && readRange(out[i + 1].text)) || (LONE.test(out[i + 1].text) && readRange(out[i].text)) || (bySex(out[i].text) && bySex(out[i + 1].text)) || (bySex(out[i].text) && LONE.test(out[i + 1].text) && out[i + 2] && readRange(out[i + 2].text)))) {
    const [next] = out.splice(i + 1, 1); out[i].words.push(...next.words); out[i].right = next.right; out[i].text = textOf(out[i].words);
  }
  return out;
}
/** The columns named by a heading line, in one or more groups side by side. A heading the app doesn't know is kept as "other". */
function columnsOf(cells) {
  const cols = cells.map((c) => ({ role: roleOf(c.text) || (DAY.test(c.text) ? "old" : "other"), x: c.x, right: c.right, text: c.text })), known = cells.filter((c) => roleOf(c.text));
  // Results of several days beside each other: the latest day's are this report's.
  const days = cells.filter((c) => DAY.test(c.text)).length, now = days && cols[0].role === "name" && days + known.length === cells.length && cells.length > 2 && !cols.some((c) => c.role === "result") ? latest(cells) : -1;
  if (now >= 0) Object.assign(cols[now], { role: "result", day: cells[now].text.split(" ")[0] });
  else if (known.length < 2 || known.length < cells.length / 2 || !cols.some((c) => c.role === "result")) return null;
  if (!cols.some((c) => c.role === "name") && cols[0].role === "other" && cols[1].role !== "other") cols[0].role = "name";   // the tests' names, whatever that column is called
  const groups = [];
  for (const c of cols) if (!groups.length || (c.role === "name" && groups.at(-1).some((x) => x.role === "result"))) groups.push([c]); else groups.at(-1).push(c);
  return groups;
}
const over = (a, b) => a.x < b.right && b.x < a.right;
/** Is this line, just above or below the headings, a part of them that names an old result? Then the columns are corrected. */
function secondLine(groups, cells) {
  if (!cells.some((c) => roleOf(c.text) === "old") || cells.some((c) => isNumber(c.text) && !DAY.test(c.text))) return false;
  for (const c of cells) {
    const col = groups.flat().find((x) => over(x, c)), role = roleOf(c.text);
    if (col) { if (role === "old") col.role = "old"; col.text += ` ${c.text}`; continue; }
    const g = groups.findLast((x) => x[0].x <= c.x) || groups[0]; g.push({ role: role || "other", x: c.x, right: c.right, text: c.text }); g.sort((a, b) => a.x - b.x);
  }
  return true;
}
const nearest = (cell, cols) => cols.reduce((best, c) => { const d = Math.min(Math.abs(c.x - cell.x), Math.abs(c.right - cell.right), Math.abs(c.x + c.right - cell.x - cell.right) / 2); return !best || d < best.d ? { d, c } : best; }, null);

const isNumber = (t) => ["number", "ask"].includes(readValue(t).kind), WORDS = /^(assent|negativ|positiv|present|tracc|trace|normal|nella norma|non rilev|not detected|absent|limpid|clear|giall|yellow|paglierin)/;
/** Without headings: name, value, unit, range. null if this line can't be a result, "unsure" if it could be read in two ways. */
function guess(cells, extra) {
  const [name, ...rest] = cells;
  if (rest.length < 1 || !/\p{L}{2}/u.test(name.text) || isNumber(name.text) || /:$/.test(name.text)) return null;
  const out = { name: [name] };
  let numbers = 0;
  for (const c of rest) {
    if (out.result && MARK.test(c.text)) out.result.push(c);
    else if (isNumber(c.text)) { numbers++; if (out.result) out.old = [c]; else out.result = [c]; }
    else if (readRange(c.text) || bySex(c.text)) out.range = [...(out.range || []), c];
    else if (!out.result && WORDS.test(plain(c.text))) out.result = [c];
    else if (out.result && !out.unit && !/\s/.test(c.text)) out.unit = [c];
    else return null;
  }
  if (!out.result || !(out.unit || out.range || matchTest(name.text, "", extra).test || matchTest(name.text, "", extra).options)) return null;
  return numbers > 1 ? "unsure" : out;
}

// ------------------------------------------------------------------ a line by its words alone
const VALUE = /^(?:<=|>=|[<>≤≥])?[-+]?\d(?:[\d.,]*\d)?$/, SIGN = /^(?:<=|>=|[<>≤≥])$/, NOT_A_NAME = /(?:^|\s)(?:inferiore|superiore|minore|maggiore|sotto|sopra|oltre|fino|almeno|tra|fra|da|a|al|di|del|circa|n\.?|tel\.?|fax|than|to|below|above|under|over|least|about|for|of)$/i;
/** Name, value, unit and range in one line, whatever the space between them. rest: what wasn't understood. null if it doesn't look like a result. */
function byWords(text, extra) {
  const t = text.replace(/[.…_]{3,}/g, " ").trim().replace(/^\d{3,8}\s+(?=\p{L})/u, "").split(/\s+/), size = (i) => (VALUE.test(t[i]) ? 1 : SIGN.test(t[i]) && /^\d/.test(t[i + 1] || "") && VALUE.test(t[i + 1]) ? 2 : 0);
  let at = null;
  for (let i = 1; i < t.length; i++) {   // "CA 125 12": the longest name the app knows
    if (!size(i)) continue;
    const name = t.slice(0, i).join(" ").replace(/[\s:]+$/, ""), m = matchTest(name, "", extra), known = !!(m.test || m.options);
    if (/\p{L}{2}/u.test(name) && (!at || known)) at = { i, name, known };
  }
  if (!at || at.i > 10 || NOT_A_NAME.test(at.name)) return null;
  let n = at.i + size(at.i); const raw = t.slice(at.i, n), rest = [], out = { unit: "", range: "" };
  while (n < t.length) {
    const upTo = (k) => t.slice(n, n + k).join(" "), room = Math.min(t.length - n, 24), ks = Array.from({ length: room }, (_, k) => k + 1);
    let k = MARK.test(t[n]) && !rest.length && !out.unit && !out.range ? 1 : 0;
    if (k) { raw.push(t[n]); n++; continue; }
    if (!out.unit && (k = [2, 1].find((x) => x <= room && isUnit(upTo(x))) || (/^[\p{L}µ][^\s\d]*\/\p{L}+$/u.test(t[n]) ? 1 : 0))) { out.unit = upTo(k); n += k; continue; }
    if (!out.range && (k = ks.findLast((x) => bySex(upTo(x))) || ks.find((x) => readRange(upTo(x))))) { out.range = upTo(k).replace(/^[([]\s*(.*?)\s*[)\]]$/, "$1"); n += k; continue; }
    rest.push(t[n++]);
  }
  return at.known || isUnit(out.unit) || (out.range && out.unit) ? { name: at.name, raw: raw.join(" "), ...out, known: at.known, rest: rest.join(" ") } : null;
}
/** The same as columns, if nothing in the line is left open. */
function asColumns(x) {
  if (!x || /\d/.test(x.rest) || !(x.known ? x.unit || x.range : isUnit(x.unit) && x.range)) return null;
  return { name: [{ text: x.name }], result: [{ text: x.raw }], ...(x.unit && { unit: [{ text: x.unit }] }), ...(x.range && { range: [{ text: x.range }] }) };
}
/** "92 mg/dL" as a value, or "70 - 100 mg/dL" as a range, when the unit has no column of its own. */
function takeUnit(row) {
  if (row.unit) return row;
  const v = row.raw.match(/^((?:<=|>=|[<>≤≥])?\s*[-+]?\d[\d.,]*(?:\s*\*+)?)\s*([^\d\s*.,].*?)(\s*\*+)?$/);
  if (v && isUnit(v[2])) return { ...row, raw: v[1] + (v[3] || ""), unit: v[2] };
  const w = row.range.split(" "), k = [2, 1].find((x) => w.length > x && isUnit(w.slice(-x).join(" ")) && readRange(w.slice(0, -x).join(" ")));
  return k ? { ...row, range: w.slice(0, -k).join(" "), unit: w.slice(-k).join(" ") } : row;
}
const FINE = /^(negativ|normal|assent|absent|sufficien|ottimal|optimal|desiderabil|desirable)/;
/** "< 7 Negativo; 7 - 10 Dubbio; > 10 Positivo": the part that is normal. Otherwise the text as it is. */
function normalPart(text) {
  const t = text.replace(/^(?:popolazione generale|general population|valori normali|normal values)\s*:?[\s;]*/i, "");
  if (readRange(t)) return t;
  const parts = t.split(";").map((x) => x.trim().match(/^(.*\d)\s*(\p{L}[\p{L}\s]*)$/u)), good = parts.filter((m) => m && FINE.test(plain(m[2])));
  return parts.length > 1 && parts.every((m) => m && readRange(m[1])) && good.length === 1 ? good[0][1] : text;
}
/** A name that goes on below: "ANTICORPI ANTI ANTIGENI" and "NUCLEARI", "(D3 25-" and "OH)". null if this is another name. */
function joinName(a, b, extra) {
  const both = /\p{L}-$|\d-$/u.test(a) ? a + b : `${a} ${b}`, open = (a.match(/\(/g) || []).length > (a.match(/\)/g) || []).length;
  return /-$/.test(a) || open || /^[(\p{Ll}]/u.test(b) || (!matchTest(a, "", extra).test && !matchTest(b, "", extra).test && matchTest(both, "", extra).test) ? both : null;
}

// ------------------------------------------------------------------ one row
const BLOOD = /emocromo|ematolog|haematolog|hematolog|blood|sangue|siero|serum|plasma|chimica|chemistry/;
const sectionOf = (low) => (/urin/.test(low) ? "urine" : BLOOD.test(low) ? "blood" : ""), HEADING_WORDS = 5;
/** Is this test done in blood and in urine, under the same name? */
const shared = (name, extra) => { const g = (matchTest(name, "", extra).options || []).map((t) => t.group === "Urine"); return g.includes(true) && g.includes(false); };
/** The heading above decides between blood and urine, where the name alone doesn't. */
function testFor(name, unit, section, extra) {
  const found = matchTest(name, unit, extra), urine = section === "urine";
  if (!section) return found.test || null;
  const any = matchTest(name, "", extra), fit = (any.options || [any.test]).filter((t) => t && (t.id.startsWith("test:") || (t.group === "Urine") === urine)), byUnit = fit.filter((t) => !t.units || readUnit(unit) in t.units);
  return byUnit.length === 1 ? byUnit[0] : fit.length === 1 && !(isUnit(unit) && fit[0].units) ? fit[0] : null;
}
/** Were the value or the range hard to read? A name and a unit the app knows were read well enough, and a dash alone says nothing. */
function inDoubt(row, words) {
  const left = [...words], drop = (text) => { for (const t of text.split(/\s+/)) { const i = left.findIndex((w) => w.t === t); if (i >= 0) left.splice(i, 1); } };
  if (row.test) { drop(row.name); if (isUnit(row.unit)) drop(row.wrote); }
  return left.some((w) => w.c < SURE && /[\p{L}\d]/u.test(w.t));
}
/** What the scanner often gives for the dash of a range, or leaves out: "70 • 400", "9.3 17.0". -> [range, was it left out?] */
function mendRange(text) {
  const m = text.match(/^(\d[\d.,]*)\s*[•·.]?\s+(\d[\d.,]*)$/), t = m && `${m[1]} - ${m[2]}`, r = m && !readRange(text) && readRange(t);
  return r && r.low < r.high ? [t, !/[•·]/.test(text)] : [text, false];
}
const decimals = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => (n.match(/[.,](\d+)/)?.[1] || "").length);
function judge(row, words, sure, extra, doubt) {
  const why = [...doubt], value = readValue(row.raw, { test: row.test || undefined }), known = { items: { ...Object.fromEntries((extra.tests || []).map((t) => [t.id, { ...t, type: "test" }])), sex: { type: "setting", id: "sex", value: extra.sex || "" } } };
  if (!row.test) why.push("Choose which test this is.");
  if (!row.test && row.unit && !isUnit(row.unit)) why.push(`The app doesn't know the unit “${row.unit}”.`);
  if (value.kind === "ask") why.push(`“${row.raw}” can be read two ways.`);
  if (value.kind === "text" && !/^[\p{L}\s.']+$/u.test(row.raw)) why.push("The value isn't a plain number.");
  if (/(^|[^\d.,])0\d/.test(row.raw)) why.push("The value may have lost its decimal comma.");
  if (/(^|[^\d.,])0\d/.test(row.range)) why.push("The range may have lost a decimal comma.");
  if (readRange(row.range)) {
    const ends = decimals(row.range), own = decimals(row.raw)[0];
    if (new Set(ends).size > 1 && ends.includes(0)) why.push("The two ends of the range are written differently. Check the decimal comma.");
    else if (value.kind === "number" && own === 0 && Math.min(...ends) > 0) why.push("The range has decimals and the value doesn't. Check the decimal comma.");
  }
  for (const w of checkResult(known, { id: "new", entry: "new", date: "", note: "", ...row, test: row.test || "none" })) if (!why.includes(w.text)) why.push(w.text);
  if (!sure && inDoubt(row, words)) why.push("Part of this row was hard to read.");
  return why;
}
/** Where words are on their page. parts: each column's stretch, so a picture of the row can leave out the space between. */
function around(words, page, size, cols) {
  const x = Math.min(...words.map((w) => w.x)), y = Math.min(...words.map((w) => w.y));
  const parts = [], gap = (0.75 * Math.max(...words.map((w) => w.h)) * size.h) / size.w;
  for (const w of [...words].sort((a, b) => a.x - b.x)) { const last = parts.at(-1), end = w.x + w.w; if (last && w.x - last.x - last.w < gap) last.w = Math.max(last.w, end - last.x); else parts.push({ x: w.x, w: w.w }); }
  if (cols) for (const q of parts) { const n = nearest({ x: q.x, right: q.x + q.w }, cols); if (n.d < FAR || over(n.c, { x: q.x, right: q.x + q.w })) q.head = n.c.text; }
  return { page, x, y, w: Math.max(...words.map((w) => w.x + w.w)) - x, h: Math.max(...words.map((w) => w.y + w.h)) - y, parts };
}

// ------------------------------------------------------------------ the results
function results(reading, extra) {
  const rows = [], left = [], days = new Set();
  const urine = reading.pages.some((q) => q.lines.some((l) => /urin/.test(plain(textOf(l)))));
  let columns = null, section = { kind: "", firm: false }, inTable = false;   // firm: a heading on this page says so
  reading.pages.forEach((page, index) => {
    const heights = page.lines.flat().map((w) => w.h).sort((a, b) => a - b), h = heights[Math.floor(heights.length / 2)] || 0.012;
    const lines = page.lines.map((words) => ({ words, cells: cellsOf(words, h, page) })), first = lines.findIndex((l) => columnsOf(l.cells));
    section = { ...section, firm: false };
    let last = null, lone = null, headed = null, early = null;   // the row just above, and a name still without a value
    lines.forEach((l, i) => {
      const heading = columnsOf(l.cells);
      if (heading) { columns = heading; inTable = true; last = lone = null; headed = middle(l); if (i && headed - middle(lines[i - 1]) < 1.9 * h) secondLine(columns, lines[i - 1].cells); return; }
      const text = textOf(l.words), p = plain(text), y = middle(l), close = (o) => o && y - o.y < 1.9 * h;
      if (headed !== null && y - headed < 1.9 * h && secondLine(columns, l.cells)) { headed = null; return; }
      headed = null;
      if (first > i) {   // above a page's first headings: its top, or rows that go on from before
        const [n, ...rest] = l.cells, found = matchTest(n.text, "", extra), row = rest.length && /\p{L}{2}/u.test(n.text) && !/:$/.test(n.text) && (found.test || found.options || (rest.some((c) => isNumber(c.text)) && (columns || rest.some((c) => isUnit(c.text) || readRange(c.text)))));
        if (!row) { const kind = !/\d/.test(p) && l.words.length <= HEADING_WORDS ? sectionOf(p) : "", near = middle(lines[first]) - y < 3 * h; if (kind && (near || kind === "urine")) section = { kind, firm: near }; return; }
      }
      if (PAGE_NUMBER.test(p)) return;
      const groups = columns ? columns.map((cols, g) => ({ cols, cells: l.cells.filter((c) => (g === 0 || c.x >= cols[0].x - 0.02) && (g === columns.length - 1 || c.x < columns[g + 1][0].x - 0.02)) })) : [{ cells: l.cells }];
      for (const { cols, cells } of groups) {
        if (!cells.length) continue;
        if (cols && cells.length === 1 && /^\S$/.test(cells[0].text) && nearest(cells[0], cols).c.role === "name") continue;   // a single character: not a name, and often one that nobody sees
        const words = cells.flatMap((c) => c.words), all = textOf(words), low = plain(all), line = byWords(all, extra);
        let parts, loose = false; const doubt = [];
        const missed = () => {
          if (!/\d/.test(all)) return;
          const x = line && { name: line.name, raw: line.raw, unit: line.unit, range: line.range };
          if (x && cols && parts?.old && !parts.result) x.raw = "";   // only an earlier result is there
          left.push({ text: all, at: around(words, index + 1, page, cols), ...(x && { parts: x }) });
        };
        if (cols) {
          parts = {};
          for (const c of cells) { const near = nearest(c, cols); let role = near.c.role; if (role !== "name" && near.d > FAR && !over(near.c, c)) { doubt.push(`“${c.text}” isn't below any heading.`); if (role === "result") role = "other"; } if (MARK.test(c.text) && parts.result && !parts.range) role = "result"; (parts[role] ??= []).push(c); }
          if (parts.mark && parts.result) parts.result.push(...parts.mark);
          const unknown = cols.find((c) => c.role === "other"), numbers = (parts.result || []).filter((c) => isNumber(c.text));
          if (unknown) doubt.push(`The table has a column the app doesn't know: “${unknown.text}”.`);
          if (numbers.length > 1) { doubt.push(`There's another number beside this one: “${numbers[1].text}”. Check which is the new result.`); parts.result = parts.result.slice(0, parts.result.indexOf(numbers[1])); }
          if (parts.low || parts.high) { const [a, b] = ["low", "high"].map((k) => (parts[k] || []).map((c) => c.text).join(" ")); parts.range ??= [{ text: a && b ? `${a} - ${b}` : a ? `>= ${a}` : `<= ${b}` }]; }
        } else {
          parts = guess(cells, extra);
          if (!parts || parts === "unsure") {
            const other = asColumns(line);
            if (other) { parts = other; loose = cells.length < 3; if (line.rest) doubt.push(`“${line.rest}” wasn't understood.`); if (!line.range && /^[<>≤≥]/.test(line.raw)) doubt.push("This may be a limit and not a result."); }
          }
        }
        if (parts === "unsure") { missed(); inTable = true; continue; }
        if (!parts) { if (cells.length === 1) parts = { name: cells }; else { if (inTable || line) missed(); continue; } }
        const say = (role) => (parts[role] || []).map((c) => c.text).join(" ");
        let name = say("name").replace(/\s*[.…_]{3,}$/, ""); const raw = say("result"), unit = say("unit"); let range = say("range");
        // A line with only the range for men or for women: more of the row above, or, if that has its own, the start of the next.
        if (!raw && bySex(all)) {
          const row = close(last) && last.group === cols ? last : null;
          if (row && (!row.row.range || (bySex(row.row.range) && !both(row.row.range)))) { row.row.range = [row.row.range, all].filter(Boolean).join("; "); row.words.push(...words); row.y = y; } else { early?.missed(); early = { range: all, words, y, group: cols, missed }; }
          continue;
        }
        if (raw && !name && close(lone) && lone.group === cols) { name = lone.name; words.push(...lone.words); section = lone.before; }
        if (raw && /\p{L}/u.test(name)) {
          if (early) { if (close(early) && early.group === cols && (!range || bySex(range))) { range = [early.range, range].filter(Boolean).join("; "); words.push(...early.words); } else early.missed(); early = null; }
          last = { row: { name, raw, unit, range }, words: words.filter((w) => !(parts.old || []).some((c) => c.words.includes(w))), y, section, doubt, loose, page: index + 1, group: cols }; lone = null; { const day = cols?.find((c) => c.day)?.day; if (day) days.add(day); } inTable = true;
          rows.push(last); continue;
        }
        const above = close(last) && last.group === cols ? last : null;
        if (!raw && !unit && !parts.old && name && !isNumber(name)) {   // only a name: more of the row above, a note, or a heading
          const joined = above && joinName(above.row.name, name, extra);
          if (range && joined) { above.row.name = joined; above.row.range += `; ${range}`; above.words.push(...words); above.y = y; continue; }
          if (range) { missed(); continue; }
          if (NOTE.test(low)) continue;
          if (joined) { above.row.name = joined; above.words.push(...words); above.y = y; continue; }
          lone = { name, words, y, group: cols, before: section };
          if (/\d/.test(name) && (inTable || line)) missed(); else if (!/\d/.test(name)) { if (words.length <= HEADING_WORDS) { const kind = sectionOf(low); section = { kind, firm: !!kind }; } else if (/urin/.test(low)) section = { ...section, firm: section.kind === "blood" }; }
          continue;
        }
        if (!raw && !name && range && above) { above.row.range = above.row.range ? `${above.row.range}; ${range}` : range; above.words.push(...words); above.y = y; continue; }
        if (inTable || matchTest(name, "", extra).test) missed();
      }
    });
    early?.missed();
  });
  return { left, day: days.size === 1 ? [...days][0] : "", loose: rows.filter((x) => x.loose).length, rows: rows.map(({ row: cells, words, section: s, doubt, page, group }) => {
    const split = takeUnit(cells), range = rangeFor(normalPart(split.range), { sex: extra.sex }), [mended, lost] = reading.sure ? [range] : mendRange(range), test = testFor(split.name, split.unit, s.kind, extra)?.id || null, row = { ...split, range: mended, unit: (!reading.sure && unitOf(split.unit, test)) || split.unit };
    if (lost) doubt.push("The dash of the range couldn't be seen. Check the range.");
    const unsure = urine && !s.firm && shared(row.name, extra) ? ["This test is done in blood and in urine. Check which one this is."] : [], why = judge({ ...row, test, wrote: split.unit }, words, reading.sure, extra, [...doubt, ...unsure]);
    return { ...row, test, clear: !why.length, why, at: around(words, page, reading.pages[page - 1], group) };
  }) };
}

// ------------------------------------------------------------------ dates, place, patient, kind
const DATE = /\b\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2})\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s\p{L}{3,9}\.?\s\d{4}\b/gu;
const LABELS = [["no", /nat[oa]\b|nascita|birth|\bborn\b|\bdob\b|stamp|print|precedent|previous|scaden|expir|richiest|request|prescri|tessera/], ["sample", /preliev|campion|raccolt|collect|sampl|drawn|taken|esame|exam|eseguit|visita\b/], ["report", /refert|report|emess|issued|validat/], ["accept", /accettaz|received|registra/]];
function dateOf(lines, now, lab) {
  const found = { sample: new Set(), report: new Set(), accept: new Set(), plain: new Set() }, kindOf = (t) => LABELS.find(([, re]) => re.test(plain(t)))?.[0];
  lines.forEach((cells, n) => cells.forEach((c, i) => {
    let from = 0;
    for (const m of c.text.matchAll(DATE)) {
      const beside = c.text.slice(from, m.index).trim(), after = c.text.slice(m.index + m[0].length).trim(), alone = !beside && from === 0, dated = (x) => x?.text.match(DATE);
      const left = alone && i > 0 && !dated(cells[i - 1]) ? cells[i - 1].text : "", above = alone ? (lines[n - 1] || []).find((x) => over(x, c) && !dated(x))?.text || "" : "";
      from = m.index + m[0].length;
      // On a lab report a date that nothing explains may be the printing date.
      const kind = kindOf(beside) || kindOf(left) || kindOf(above) || (/^[\p{L}' ]{2,30},$/u.test(beside) || (!lab && !beside && !left && !after) ? "plain" : "no");
      try { if (kind !== "no") found[kind].add(readDate(m[0], now)); } catch { /* not a date after all, or in the future */ }
    }
  }));
  for (const [set, is] of [[found.sample, "sample"], [found.report, "report"], [found.plain, "report"], [found.accept, ""]]) if (set.size) return set.size === 1 ? [[...set][0], is] : ["", ""];   // two different ones: the user decides
  return ["", ""];
}
/** The name printed on the document, or "". */
function patientOf(lines) {
  const clean = (t) => { const x = (t || "").split(/\s(?:nat[oa]|born|dob|data|date|sesso|sex|et[aà]|age|c\.?f|cod)\b/i)[0].replace(/^[:\s]+|[\s,;]+$/g, ""); return /^[\p{L}][\p{L}'’. -]{1,60}$/u.test(x) && x.split(/\s+/).length <= 6 && !/^(id|name|nome|cognome|sesso|codice|data)\b/i.test(x) ? x : ""; };
  const after = (re) => { for (const [n, cells] of lines.entries()) for (const [i, c] of cells.entries()) { const m = c.text.match(re); if (!m) continue; const name = m[1].trim() ? clean(m[1]) : clean(cells[i + 1]?.text) || clean((lines[n + 1] || []).find((x) => over(x, c))?.text); if (name) return name; } return ""; };
  const whole = after(/^(?:paziente|patient(?:'s)?(?: name)?|assistit[oa]|cognome e nome|nome e cognome|name|sig\.?(?:ra)?)(?=[\s:]|$)\s*:?(.*)$/i), last = after(/^(?:cognome|surname|last name)(?=[\s:]|$)\s*:?(.*)$/i), first = after(/^(?:nome|first name)(?=[\s:]|$)\s*:?(.*)$/i);
  return whole || (last && first ? `${last} ${first}` : "");
}
const PLACE = /laborator|clinic|ospedal|hospital|\bcentro\b|\bcentre\b|studio|casa di cura|irccs|poliambulator|medical/;
const KINDS = [["letter", /^(dear|gentile|egregi)|cordiali saluti|distinti saluti|yours (sincerely|faithfully)|kind regards/m], ["eye", /\bvisus\b|optometri|\besam[ei] (?:della )?vista\b|\brefrazione\b|\beye ?(?:test|exam)|\bsight test|prescrizione (?:degli |di |delle )?(?:occhiali|lenti)|visual acuity|acuita visiva/], ["scan", /risonanza|\brmn?\b|\btac\b|\btc\b|radiografi|ecografi|\brx\b|\bmri\b|x-?ray|ultrasound|\bct scan|mammogra|densitometr/], ["vaccination", /vaccin/], ["visit", /\bvisita\b|\bvisit\b|anamnesi|outpatient/]];

export const kindOfText = (text) => KINDS.find(([, re]) => re.test(plain(text)))?.[0] || "note";
/** extra: what the user has taught the app, from extras(records). Nothing here is saved. */
export function suggest(reading, extra, now = new Date()) {
  const pages = reading.pages.map((page) => { const hs = page.lines.flat().map((w) => w.h).sort((a, b) => a - b), h = hs[Math.floor(hs.length / 2)] || 0.012; return page.lines.map((l) => cellsOf(l, h, page)); });
  const lines = pages.flat(), text = pages.map((p) => p.map((cells) => cells.map((c) => c.text).join("  ")).join("\n")).join("\n\n"), { rows, left, day, loose } = results(reading, extra);
  const eyes = rows.length > 0 && rows.every((x) => x.test?.startsWith("eye-")), likely = left.filter((l) => l.parts).length, words = kindOfText(text);
  // A letter may mention a value or two without being a lab report.
  const lab = rows.length > loose || rows.length + likely > 2 || (rows.length > 0 && words === "note"), kind = eyes ? "eye" : lab ? "lab" : words, own = () => { try { return day && [readDate(day, now), "sample"]; } catch { return null; } }, [date, is] = own() || dateOf(lines, now, kind === "lab"), patient = patientOf(lines);
  return { kind, date, dateIs: kind === "lab" ? is : "", place: (pages[0] || []).slice(0, 6).flat().find((c) => PLACE.test(plain(c.text)))?.text || "", patient, title: "", rows, left, text, texts: pages.map((p) => p.map((cells) => cells.map((c) => c.text).join("  ")).join("\n")) };
}
