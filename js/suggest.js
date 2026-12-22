// From the words of a document to a suggestion the user can check. Whatever isn't certain is marked, and says why.
import { readValue, readRange, readDate } from "./values.js";
import { matchTest, readUnit, isUnit } from "./catalogue.js";
import { checkResult } from "./entries.js";

const plain = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const textOf = (words) => words.map((w) => w.t).join(" "), SURE = 80;
const middle = (l) => l.words.length && l.words.reduce((n, w) => n + w.y + w.h / 2, 0) / l.words.length;

// ------------------------------------------------------------------ the page as a table
const ROLES = [["old", /precedent|previous|prior|storico|\blast\b/], ["range", /riferimento|intervall|\brange\b|reference|normal|limiti/], ["unit", /^(unita\b|u\.? ?m\.?$|units?\b)/], ["result", /^(risultat|esito|results?\b|valor[ei]$|values?$)/], ["mark", /^(flag|segno|asterisco|\*)$/], ["name", /^(esam[ei]\b|analisi|tests?\b|parametr|analit|determinazion|prova\b|investigation|analyte|descrizione|description|component)/]];
const roleOf = (t) => ROLES.find(([, re]) => re.test(plain(t)))?.[0];
const MARK = /^(\*+|[↑↓]+|H{1,2}|L{1,2})$/, NOTE = /^(metod[oi]|method|not[ae]\b|campione|sample|commento|comment)/, PAGE_NUMBER = /\b(pagina|page|pag\.?)\s*\d/;

/** A line's words, parted where the space between them is as wide as between columns. */
function cellsOf(words, h, page) {
  const out = [];
  for (const w of words) {
    const last = out.at(-1), gap = last && (w.x - last.right) * page.w;
    if (last && gap < 0.75 * h * page.h) { last.words.push(w); last.right = w.x + w.w; } else out.push({ words: [w], x: w.x, right: w.x + w.w });
  }
  for (const c of out) c.text = textOf(c.words);
  return out;
}
/** The columns named by a heading line, in one or more groups side by side. */
function columnsOf(cells) {
  const cols = cells.map((c) => ({ role: roleOf(c.text), x: c.x, right: c.right })).filter((c) => c.role);
  if (cols.length < 2 || cols.length < cells.length / 2 || !cols.some((c) => c.role === "result")) return null;
  const groups = [];
  for (const c of cols) if (!groups.length || (c.role === "name" && groups.at(-1).some((x) => x.role === "result"))) groups.push([c]); else groups.at(-1).push(c);
  return groups;
}
const nearest = (cell, cols) => cols.reduce((best, c) => { const d = Math.min(Math.abs(c.x - cell.x), Math.abs(c.right - cell.right), Math.abs(c.x + c.right - cell.x - cell.right) / 2); return !best || d < best.d ? { d, c } : best; }, null).c;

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
    else if (readRange(c.text)) out.range = [...(out.range || []), c];
    else if (!out.result && WORDS.test(plain(c.text))) out.result = [c];
    else if (out.result && !out.unit && !/\s/.test(c.text)) out.unit = [c];
    else return null;
  }
  if (!out.result || !(out.unit || out.range || matchTest(name.text, "", extra).test || matchTest(name.text, "", extra).options)) return null;
  return numbers > 1 ? "unsure" : out;
}

// ------------------------------------------------------------------ one row
const BLOOD = /emocromo|ematolog|haematolog|hematolog|blood|sangue|siero|serum|plasma|chimica|chemistry/;
/** The heading above decides between blood and urine, where the name alone doesn't. */
function testFor(name, unit, section, extra) {
  const found = matchTest(name, unit, extra), urine = /urin/.test(section);
  if (!urine && !BLOOD.test(section)) return found.test || null;
  const any = matchTest(name, "", extra), fit = (any.options || [any.test]).filter((t) => t && (t.id.startsWith("test:") || (t.group === "Urine") === urine)), byUnit = fit.filter((t) => !t.units || readUnit(unit) in t.units);
  return fit.length === 1 ? fit[0] : byUnit.length === 1 ? byUnit[0] : null;
}
const decimals = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => (n.match(/[.,](\d+)/)?.[1] || "").length);
function judge(row, words, sure, extra) {
  const why = [], value = readValue(row.raw), known = { items: Object.fromEntries((extra.tests || []).map((t) => [t.id, { ...t, type: "test" }])) };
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
  if (!sure && words.some((w) => w.c < SURE)) why.push("Part of this row was hard to read.");
  return why;
}
/** Where words are on their page. parts: each column's stretch, so a picture of the row can leave out the space between. */
function around(words, page, size) {
  const x = Math.min(...words.map((w) => w.x)), y = Math.min(...words.map((w) => w.y));
  const parts = [], gap = (0.75 * Math.max(...words.map((w) => w.h)) * size.h) / size.w;
  for (const w of [...words].sort((a, b) => a.x - b.x)) { const last = parts.at(-1), end = w.x + w.w; if (last && w.x - last.x - last.w < gap) last.w = Math.max(last.w, end - last.x); else parts.push({ x: w.x, w: w.w }); }
  return { page, x, y, w: Math.max(...words.map((w) => w.x + w.w)) - x, h: Math.max(...words.map((w) => w.y + w.h)) - y, parts };
}

// ------------------------------------------------------------------ the results
function results(reading, extra) {
  const rows = [], left = [];
  let columns = null, section = "", inTable = false;
  reading.pages.forEach((page, index) => {
    const heights = page.lines.flat().map((w) => w.h).sort((a, b) => a - b), h = heights[Math.floor(heights.length / 2)] || 0.012;
    const lines = page.lines.map((words) => ({ words, cells: cellsOf(words, h, page) })), first = lines.findIndex((l) => columnsOf(l.cells));
    let last = null, lone = null;   // the row just above, and a name still without a value
    lines.forEach((l, i) => {
      const heading = columnsOf(l.cells);
      if (heading) { columns = heading; inTable = true; last = lone = null; return; }
      const text = textOf(l.words), p = plain(text), y = middle(l), close = (o) => o && y - o.y < 1.9 * h;
      if (first > i) { if (/urin/.test(p) && !/\d/.test(p)) section = p; return; }   // the top of a page, before its table
      if (PAGE_NUMBER.test(p)) return;
      const groups = columns ? columns.map((cols, g) => ({ cols, cells: l.cells.filter((c) => (g === 0 || c.x >= cols[0].x - 0.02) && (g === columns.length - 1 || c.x < columns[g + 1][0].x - 0.02)) })) : [{ cells: l.cells }];
      for (const { cols, cells } of groups) {
        if (!cells.length) continue;
        const words = cells.flatMap((c) => c.words), all = textOf(words), low = plain(all), missed = () => { if (/\d/.test(all)) left.push({ text: all, at: around(words, index + 1, page) }); };
        let parts;
        if (cols) {
          parts = {};
          for (const c of cells) { let role = nearest(c, cols).role; if (MARK.test(c.text) && parts.result && !parts.range) role = "result"; (parts[role] ??= []).push(c); }
          if (parts.mark && parts.result) parts.result.push(...parts.mark);
        } else parts = guess(cells, extra);
        if (parts === "unsure") { missed(); inTable = true; continue; }
        if (!parts) { if (cells.length === 1) parts = { name: cells }; else { if (inTable) missed(); continue; } }
        const say = (role) => (parts[role] || []).map((c) => c.text).join(" ");
        let name = say("name"); const raw = say("result"), unit = say("unit"), range = say("range");
        if (raw && !name && close(lone) && lone.group === cols) { name = lone.name; words.push(...lone.words); }
        if (raw && /\p{L}/u.test(name)) {
          last = { row: { name, raw, unit, range }, words: words.filter((w) => !(parts.old || []).some((c) => c.words.includes(w))), y, section, page: index + 1, group: cols }; lone = null; inTable = true;
          rows.push(last); continue;
        }
        const above = close(last) && last.group === cols ? last : null;
        if (!raw && !unit && !parts.old && name && !isNumber(name)) {   // only a name: more of the row above, a note, or a heading
          if (range && above) { above.row.range += `; ${range}`; above.words.push(...words); above.y = y; continue; }
          if (range) { missed(); continue; }
          if (NOTE.test(low)) continue;
          const joined = above && `${above.row.name} ${name}`;
          if (joined && (/^[(\p{Ll}]/u.test(name) || (!matchTest(above.row.name, "", extra).test && matchTest(joined, "", extra).test))) { above.row.name = joined; above.words.push(...words); above.y = y; continue; }
          lone = { name, words, y, group: cols };
          if (/\d/.test(name) && inTable) missed(); else if (!/\d/.test(name)) section = low;
          continue;
        }
        if (!raw && !name && range && above) { above.row.range = above.row.range ? `${above.row.range}; ${range}` : range; above.words.push(...words); above.y = y; continue; }
        if (inTable || matchTest(name, "", extra).test) missed();
      }
    });
  });
  return { left, rows: rows.map(({ row, words, section: s, page }) => {
    const test = testFor(row.name, row.unit, s, extra)?.id || null, why = judge({ ...row, test }, words, reading.sure, extra);
    return { ...row, test, clear: !why.length, why, at: around(words, page, reading.pages[page - 1]) };
  }) };
}

// ------------------------------------------------------------------ dates, place, patient, kind
const DATE = /\b\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2})\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s\p{L}{3,9}\.?\s\d{4}\b/gu;
const LABELS = [["no", /nat[oa]\b|nascita|birth|\bborn\b|\bdob\b|stamp|print|precedent|previous|scaden|expir|richiest|request|prescri|tessera/], ["sample", /preliev|campion|raccolt|collect|sampl|drawn|taken|accettaz|esame|exam|eseguit|visita\b/], ["report", /refert|report|emess|issued|validat/]];
function dateOf(lines, now) {
  const found = { sample: new Set(), report: new Set(), plain: new Set() };
  for (const cells of lines) cells.forEach((c, i) => {
    let from = 0;
    for (const m of c.text.matchAll(DATE)) {
      const before = c.text.slice(from, m.index).trim() || (from === 0 && i > 0 && !cells[i - 1].text.match(DATE) ? cells[i - 1].text : ""), label = plain(before), after = c.text.slice(m.index + m[0].length).trim();
      from = m.index + m[0].length;
      const kind = LABELS.find(([, re]) => re.test(label))?.[0] || ((!label && !after) || /^[\p{L}' ]{2,30},$/u.test(before) ? "plain" : "no");
      try { if (kind !== "no") found[kind].add(readDate(m[0], now)); } catch { /* not a date after all, or in the future */ }
    }
  });
  for (const [set, is] of [[found.sample, "sample"], [found.report, "report"], [found.plain, "report"]]) if (set.size) return set.size === 1 ? [[...set][0], is] : ["", ""];   // two different ones: the user decides
  return ["", ""];
}
const PLACE = /laborator|clinic|ospedal|hospital|\bcentro\b|\bcentre\b|studio|casa di cura|irccs|poliambulator|medical/;
const KINDS = [["letter", /^(dear|gentile|egregi)|cordiali saluti|distinti saluti|yours (sincerely|faithfully)|kind regards/m], ["scan", /risonanza|\brmn?\b|\btac\b|\btc\b|radiografi|ecografi|\brx\b|\bmri\b|x-?ray|ultrasound|\bct scan|mammogra|densitometr/], ["vaccination", /vaccin/], ["visit", /\bvisita\b|\bvisit\b|anamnesi|outpatient/]];

/** extra: what the user has taught the app, from extras(records). Nothing here is saved. */
export function suggest(reading, extra, now = new Date()) {
  const pages = reading.pages.map((page) => { const hs = page.lines.flat().map((w) => w.h).sort((a, b) => a - b), h = hs[Math.floor(hs.length / 2)] || 0.012; return page.lines.map((l) => cellsOf(l, h, page)); });
  const lines = pages.flat(), text = pages.map((p) => p.map((cells) => cells.map((c) => c.text).join("  ")).join("\n")).join("\n\n"), { rows, left } = results(reading, extra);
  const kind = rows.length || left.length ? "lab" : KINDS.find(([, re]) => re.test(plain(text)))?.[0] || "note", [date, is] = dateOf(lines, now);
  const patient = lines.flat().map((c) => c.text.match(/^(?:paziente|patient|cognome e nome|nome e cognome|name|sig\.?(?:ra)?)\s*:?\s+(.+)$/i)?.[1]).find(Boolean)?.split(/\s(?:nat[oa]|born|dob|data|date|sesso|sex|c\.?f|cod)\b/i)[0].trim() || "";
  return { kind, date, dateIs: kind === "lab" ? is : "", place: (pages[0] || []).slice(0, 6).flat().find((c) => PLACE.test(plain(c.text)))?.text || "", patient, title: "", rows, left, text };
}
