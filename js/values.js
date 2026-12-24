// Reads what a lab report says: numbers, ranges, marks and dates, in English and Italian. When it isn't certain, it doesn't guess.
export class DateError extends Error { constructor(text) { super(text); this.name = "DateError"; } }

const MARKS = [[/^(\*+|\(\*\))$/, "marked"], [/^\(?(H{1,2}|↑+|alto|high)\)?$/i, "high"], [/^\(?(L{1,2}|↓+|basso|low)\)?$/i, "low"]];
const markOf = (t) => MARKS.find(([r]) => r.test(t))?.[1] || "";
const SIGNS = { "<=": "≤", "=<": "≤", ">=": "≥", "=>": "≥" };
const NUMBER = String.raw`[-+]?\d[\d.,' ]*`;

/** Splits a mark off either end: "5,2 *", "H 5,2". A word alone, such as "alto", is the result itself. */
function splitMark(text) {
  const [t, mark] = oneMark(text), [rest, other] = mark ? oneMark(t) : [t, ""];   // "182 H*" has two
  return other ? [rest, mark === "marked" ? other : mark] : [t, mark];
}
function oneMark(text) {
  const t = text.trim();
  // A letter or word counts as a mark only straight after a number: "tipo L" is text.
  const end = t.match(/^(.*\d)\s*(\(?(?:HH?|LL?|[Aa]lto|[Bb]asso|[Hh]igh|[Ll]ow|ALTO|BASSO|HIGH|LOW)\)?)$/) || t.match(/^(.*[^\s*↑↓(])\s*(\*+|\(\*\)|\(?(?:↑+|↓+)\)?)$/);
  const start = t.match(/^(\*+|↑+|↓+|(?:HH?|LL?)(?=\s))\s*(\S.*)$/);
  if (end) return [end[1].trim(), markOf(end[2])];
  if (start && markOf(start[1]) && (/^[<>≤≥=\d+\-−]/.test(start[2]) || /[*↑↓]/.test(start[1]))) return [start[2].trim(), markOf(start[1])];
  return [t, ""];
}

/** The possible readings of a plain number: none, one, or two when a separator could mean either thing. */
function readings(raw, decimal) {
  const t = raw.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\u2212/g, "-").trim(), m = t.match(/^([-+]?)([0-9][0-9., ]*)$/);
  if (!m || /[., ]$/.test(m[2]) || /^\+\d$/.test(t)) return [];   // "+1" on a urine test is a grade
  const sign = m[1] === "-" ? -1 : 1, grouped = (s, sep) => { const g = s.split(sep); return g.length > 1 && /^[1-9]\d{0,2}$/.test(g[0]) && g.slice(1).every((x) => /^\d{3}$/.test(x)); };
  let body = m[2];
  if (body.includes(" ")) {   // spaces may only separate thousands
    const [whole, ...rest] = body.split(/(?=[.,])/);
    if (rest.length > 1 || !grouped(whole, " ") || (rest[0] || "").includes(" ")) return [];
    return [sign * Number(whole.replaceAll(" ", "") + (rest[0] || "").replace(",", "."))];
  }
  const dots = body.split(".").length - 1, commas = body.split(",").length - 1;
  const plain = (s) => (/^\d+(\.\d+)?$/.test(s) ? [sign * Number(s)] : []);
  if (!dots && !commas) return plain(body);
  if (dots && commas) {
    const dec = body.lastIndexOf(".") > body.lastIndexOf(",") ? "." : ",", other = dec === "." ? "," : ".", parts = body.split(dec);
    return parts.length === 2 && grouped(parts[0], other) ? plain(`${parts[0].replaceAll(other, "")}.${parts[1]}`) : [];
  }
  const sep = dots ? "." : ",", n = dots + commas;
  if (n > 1) return grouped(body, sep) ? plain(body.replaceAll(sep, "")) : [];
  const small = plain(body.replace(sep, "."));
  if (!grouped(body, sep)) return small;
  const big = plain(body.replace(sep, ""));
  return decimal ? (decimal === sep ? small : big) : [...small, ...big];
}

/** Eye tests: "+2" and "- 0,75" are strengths, "8/10" is a share, "plano" is none, and nothing goes into the thousands. */
function eyeNumber(text, test) {
  const t = text.trim().replace(/[\u2212–]/g, "-"), share = /^eye-(vision|corrected)/.test(test) && t.match(/^(\d{1,3})\s*\/\s*(\d{1,3})$/);
  if (share) return Number(share[2]) ? Math.round((share[1] / share[2]) * 1000) / 1000 : null;
  if (/^eye-(sphere|cylinder)/.test(test) && /^(plano?|neutro|piano)$/i.test(t)) return 0;
  const m = t.match(/^([-+]?)\s*(\d{1,3}(?:[.,]\d{1,3})?)$/);
  return m ? (m[1] === "-" ? -1 : 1) * Number(m[2].replace(",", ".")) || 0 : null;
}
/** decimal: "," or "." settles a number that can be read two ways. test: which test it is, as eye tests are written differently. */
export function readValue(text, { decimal, test } = {}) {
  const eye = test?.startsWith("eye-") ? eyeNumber(String(text), test) : null;
  if (eye !== null) return { kind: "number", number: eye, sign: "", mark: "" };
  if (test === "urine-volume" && /\d\s*l\s*$/i.test(text)) return { kind: "text", mark: "" };   // litres, not the mark for low
  const [t, mark] = splitMark(String(text)), m = t.match(/^(<=|=<|>=|=>|[<>≤≥])?\s*(.*)$/s), sign = SIGNS[m[1]] || m[1] || "", found = readings(m[2], decimal);
  if (!found.length) return { kind: "text", mark };
  return found.length === 1 ? { kind: "number", number: found[0], sign, mark } : { kind: "ask", options: found, sign, mark };
}

const UP_TO = /^(?:fino a|up to|max\.?|massimo|≤|<=)\s*/i, UNDER = /^(?:<|inferiore a|minore di|meno di|less than|below|under)\s*/i, FROM = /^(?:≥|>=|almeno|at least|min\.?|minimo)\s*/i, OVER = /^(?:>|superiore a|maggiore di|più di|more than|above|over)\s*/i;
const SEXES = /(?<![\p{L}\d])(?:(uomo|uomini|maschi[oe]?|maschile|males?|men|man|m|♂)|(donn[ae]|femmin[ae]|femminile|females?|women|woman|f|♀)|(bambin[aieo]|children|child|ragazz[aieo]|neonat[aieo]|gravidanza|pregnan\p{L}+|menopausa))(?![\p{L}\d²³^])/giu;
const JOINT = /^(?:[\s,;/&+.]|\be\b|\band\b|\bo\b|\bor\b)*$/i;
const bare = (s) => s.replace(/^[\s:;=.,|/)\]]+/, "").replace(/^(?:adult[aei]?|adults?)(?![\p{L}])[\s:]*/iu, "").replace(/^[-–—]\s+/, "").replace(/(?:[\s:;,.|/([]|\s[-–—])+$/, "").replace(/(\d)\s*(?:%|[\p{L}µ\d^³⁶]*\/\S+)$/u, "$1");
/** What a text such as "Uomo: 13 - 17 Donna: 12 - 16" says for one sex, or "" if it says nothing clear. sex: "M" | "F" */
function partFor(text, sex, decimal) {
  const t = String(text), marks = [...t.matchAll(SEXES)].map((m) => ({ who: m[1] ? "M" : m[2] ? "F" : "other", from: m.index, to: m.index + m[0].length })), found = new Set();
  if (!marks.length) return "";
  // The labels stand before their ranges, or all of them after.
  const before = !/\d/.test(t.slice(0, marks[0].from)), gaps = marks.map((m, i) => (before ? t.slice(m.to, marks[i + 1]?.from) : t.slice(marks[i - 1]?.to ?? 0, m.from)));
  if (!before && /\d/.test(t.slice(marks.at(-1).to))) return "";
  if (before && !/\d/.test(gaps.at(-1))) return "";
  const from = (i) => { let n = i; while (gaps[n] !== undefined && JOINT.test(bare(gaps[n]))) n += before ? 1 : -1; return bare(gaps[n] || ""); };   // "uomini e donne: 4 - 10"
  marks.forEach((m, i) => { if (m.who === sex) found.add(from(i)); });
  return found.size === 1 && plainRange([...found][0], decimal) ? [...found][0] : "";
}
/** Does this give a range for men or for women? */
export const bySex = (text) => !!(partFor(text, "M") || partFor(text, "F"));
/** The range as written, only this sex's part of it if there are several. */
export const rangeFor = (text, { sex, decimal } = {}) => (sex && !plainRange(text, decimal) && partFor(text, sex, decimal)) || String(text);
/** { low, high, lowOpen, highOpen }; an open end isn't itself in range. null if the text isn't one clear range. decimal: as settled for the value beside it. sex: whose range counts where there are two. */
export const readRange = (text, { decimal, sex } = {}) => plainRange(rangeFor(text, { sex, decimal }), decimal);
function plainRange(text, decimal) {
  const t = String(text).trim().replace(/^[([]\s*(.*?)\s*[)\]]$/s, "$1").replace(/\u2212/g, "-").replace(/(\d)\s*[\p{L}µ][\p{L}µ\d]*\/\S*\d*(?:\s*m(?:²|\^?2))?$/u, "$1"), one = (s) => { const r = readings(s, decimal); return r.length === 1 ? r[0] : null; };
  for (const [words, end, open] of [[UP_TO, "high", false], [UNDER, "high", true], [FROM, "low", false], [OVER, "low", true]]) {
    if (!words.test(t)) continue;
    const n = one(t.replace(words, ""));
    return n === null ? null : { low: null, high: null, lowOpen: false, highOpen: false, [end]: n, [`${end}Open`]: open };
  }
  const m = t.match(new RegExp(`^(?:da\\s+|from\\s+)?(${NUMBER}?)\\s*(?:-|–|—|\\ba\\b|\\bto\\b)\\s*(${NUMBER})$`, "i"));
  if (!m) return null;
  const low = one(m[1]), high = one(m[2]);
  return low === null || high === null || low >= high ? null : { low, high, lowOpen: false, highOpen: false };
}

/** Where a value certainly lies. "<5" against 2–10 isn't certain, so it gives null. */
function against({ number: n, sign }, r) {
  const below = r.low !== null && (sign === "<" ? n <= r.low : sign === ">" || sign === "≥" ? false : n < r.low || (r.lowOpen && n === r.low));
  const above = r.high !== null && (sign === ">" ? n >= r.high : sign === "<" || sign === "≤" ? false : n > r.high || (r.highOpen && n === r.high));
  return below ? "low" : above ? "high" : null;
}
/** Is it certainly inside? Only then does a mark contradict the range. */
const inside = (v, r) => v.sign === "" && against(v, r) === null;

/** flag: "low" | "high" | "marked" | null. The lab's own mark wins over its range. */
export function flagOf({ value, range, mark = value.mark }) {
  const by = value.kind === "number" && range ? against(value, range) : null;
  if (!mark) return { flag: by, disagrees: false };
  const flag = mark === "marked" ? by || "marked" : mark;
  return { flag, disagrees: value.kind === "number" && !!range && (inside(value, range) || (by !== null && by !== flag)) };
}

const MONTHS = ["jan gen", "feb", "mar", "apr", "may mag", "jun giu", "jul lug", "aug ago", "sep set", "oct ott", "nov", "dec dic"].map((m) => m.split(" "));
const FULL = ["january gennaio", "february febbraio", "march marzo", "april aprile", "may maggio", "june giugno", "july luglio", "august agosto", "september settembre sept", "october ottobre", "november novembre", "december dicembre"].map((m) => m.split(" "));
const monthNumber = (w) => { const x = w.toLowerCase().replace(/\.$/, ""), i = MONTHS.findIndex((m, n) => m.includes(x) || FULL[n].includes(x)); return i < 0 ? NaN : i + 1; };
const two = (n) => String(n).padStart(2, "0");

/** Day first, as both countries write it. Years and months alone are allowed. */
export function readDate(text, now = new Date(), { future = false } = {}) {
  const t = String(text).trim().replace(/\s+/g, " "); let y, m, d, x;
  if ((x = t.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/))) [, y, m, d] = x;
  else if ((x = t.match(/^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})$/))) [, d, , m, y] = x;
  else if ((x = t.match(/^(\d{1,2})[/.-](\d{4})$/))) [, m, y] = x;
  else if ((x = t.match(/^(?:(\d{1,2})\s)?([a-z]+\.?)\s(\d{4})$/i))) { [, d, , y] = x; m = monthNumber(x[2]); }
  else throw new DateError("Write the date as day/month/year, for example 3/2/2024. A year or month alone is fine too.");
  const shortYear = String(y).length === 2;
  [y, m, d] = [y, m, d].map((v) => (v === undefined ? null : Number(v)));
  if (shortYear) { y += 2000; if (y > now.getFullYear()) throw new DateError(`Write the year in full, for example ${y} or ${y - 100}.`); }
  if (m !== null && !(m >= 1 && m <= 12)) throw new DateError("That month doesn't exist. Dates are day first: 3/2/2024 is 3 February.");
  if (d !== null && !(d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate())) throw new DateError("That day doesn't exist.");
  if (y < 1900) throw new DateError("That year is too long ago.");
  const date = [y, m && two(m), d && two(d)].filter(Boolean).join("-"), today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  if (!future && date > today.slice(0, date.length)) throw new DateError("That date is in the future.");
  return date;
}
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function showDate(date) {
  if (!date) return "No date";
  const [y, m, d] = date.split("-");
  return [d && Number(d), m && SHORT[m - 1], y].filter(Boolean).join(" ");
}
