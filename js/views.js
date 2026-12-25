// What the screens show: records in, plain lists out. Nothing here changes a record.
import { items, entries, entryById, resultsOf, titleOf, extras, KINDS, kindsOf, HEALTH, lostResults, textStates, needsScan } from "./entries.js";
import { readValue, readRange, rangeFor, flagOf } from "./values.js";
import { testById, convert, readUnit, showConverted, GROUPS } from "./catalogue.js";

/** One result, read: what was typed, plus the number, flag and range worked out from it. The usual unit and range of an own test stand in where the report gives none. */
export function read(x, extra) {
  const own = extra?.tests.find((t) => t.id === x.test), sex = extra?.sex, unit = x.unit || own?.unit || "", usual = !x.range && own?.range && readUnit(unit) === readUnit(own.unit || unit);
  const value = readValue(x.raw, x), range = usual ? readRange(own.range, { sex }) : readRange(x.range, { decimal: x.decimal, sex }), rangeText = usual ? rangeFor(own.range, { sex }) : x.range && rangeFor(x.range, { sex, decimal: x.decimal });
  return { id: x.id, entry: x.entry, test: x.test, name: x.name, raw: x.raw, unit, rangeText, note: x.note, order: x.order, conflictOf: x.conflictOf, value, range, flag: flagOf({ value, range }).flag };
}
export const FLAGS = { low: "Low", high: "High", marked: "Marked" };

/** Newest last. For one date: by when the report was added, then its order. */
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created < b.created ? -1 : a.created > b.created ? 1 : a.order - b.order);
/** Results that count, by test. Second versions wait for the user to choose, and a result without a report has no date. */
function usable(r) {
  const extra = extras(r), all = new Map(), known = new Map(entries(r).map((e) => [e.id, e]));
  for (const x of items(r, "result")) {
    const e = known.get(x.entry);
    if (!e || x.conflictOf || e.conflictOf) continue;
    const p = { ...read(x, extra), date: e.date, dateIs: e.dateIs, created: e.created };
    if (all.has(x.test)) all.get(x.test).push(p); else all.set(x.test, [p]);
  }
  for (const l of all.values()) l.sort(byDate);
  return all;
}

function series(testId, list, wanted) {
  const numbers = list.filter((p) => p.value.kind === "number"), other = list.filter((p) => p.value.kind !== "number"), out = [];
  let left = numbers, unit = wanted ?? numbers.at(-1)?.unit ?? "";
  while (left.length) {
    const to = (n, p) => (n === null ? null : convert(testId, n, p.unit, unit)), points = [], rest = [];
    for (const p of left) {
      const number = to(p.value.number, p);
      if (number === null) { rest.push(p); continue; }
      const converted = readUnit(p.unit) !== readUnit(unit) && number !== p.value.number;
      points.push({ ...p, number, sign: p.value.sign, converted, from: p.unit, shown: converted ? p.value.sign + showConverted(number, p.raw) : p.raw, range: p.range && { ...p.range, low: to(p.range.low, p), high: to(p.range.high, p) } });
    }
    if (points.length) out.push({ unit, points, other: [], units: [...new Map(points.map((p) => [readUnit(p.from), p.from])).values()] });
    if (rest.length === left.length && !points.length && unit === rest.at(-1).unit) break;
    left = rest; unit = rest.at(-1)?.unit;
  }
  if (!out.length) return other.length ? [{ unit: "", points: [], other, units: [] }] : [];
  out[0].other = other;
  out[0].units.sort((a, b) => (readUnit(a) === readUnit(out[0].unit) ? -1 : readUnit(b) === readUnit(out[0].unit) ? 1 : 0));
  return out;
}
/** Every series of a test: first the one in the wanted or newest unit, then any that can't be converted to it. */
export const trends = (r, testId, unit) => series(testId, usable(r).get(testId) || [], unit);

const two = (n) => String(n).padStart(2, "0");
const day = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** Whole years since a date. A partial date counts from its end, so nothing is called older than it certainly is. */
function yearsSince(date, now) {
  const [y, m = 12, d = 31] = date.split("-").map(Number), n = now.getFullYear() - y;
  return Math.max(0, now.getMonth() + 1 > m || (now.getMonth() + 1 === m && now.getDate() >= d) ? n : n - 1);
}

export function overview(r, now = new Date()) {
  const extra = extras(r), today = day(now), flagged = [], pinned = [], groups = new Map(GROUPS.map((g) => [g, []]));
  for (const [id, list] of usable(r)) {
    const test = testById(id, extra) || { id, name: list.at(-1).name, group: "Other" }, latest = list.at(-1), row = { test, latest, years: yearsSince(latest.date, now), pinned: extra.pins.has(id), points: series(id, list)[0]?.points || [] };
    if (latest.flag) flagged.push(row); else if (row.pinned) pinned.push(row); else (groups.get(test.group) || groups.get("Other")).push(row);
  }
  const order = new Map(GROUPS.map((g, i) => [g, i])), sort = (l) => l.sort((a, b) => order.get(a.test.group) - order.get(b.test.group) || a.test.name.localeCompare(b.test.name));
  const current = (i) => !i.until || i.until >= today.slice(0, i.until.length), byName = (a, b) => a.name.localeCompare(b.name), all = entries(r).sort(byDate).reverse();
  const meds = items(r, "medication"), conditions = items(r, "condition"), lab = all.find((e) => e.kind === "lab");
  return {
    health: { allergies: items(r, "allergy").sort(byName), medications: meds.filter(current).sort(byName), conditions: conditions.filter(current).sort(byName), vaccinations: all.filter((e) => kindsOf(e).includes("vaccination")), past: [...meds, ...conditions].filter((i) => !current(i)).length },
    latest: lab ? summary(r, lab) : null, flagged: sort(flagged), pinned: sort(pinned),
    groups: [...groups].filter(([, l]) => l.length).map(([name, l]) => ({ name, tests: l.sort((a, b) => a.test.name.localeCompare(b.test.name)) })),
  };
}

const tally = (list, extra) => ({ results: list.length, flagged: list.filter((x) => read(x, extra).flag).length });
const summary = (r, entry) => ({ entry: { ...entry, title: titleOf(entry) }, ...tally(resultsOf(r, entry.id), extras(r)) });

// ------------------------------------------------------------------ finding
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (t) => plain(t).split(/\s+/).filter(Boolean);
/** Without accents and capitals, letter for letter, so a place in it is the same place in the text. */
const fold = (s) => s.toLowerCase().replace(/[^\x00-\x7f]/g, (c) => c.normalize("NFD")[0]);
/** Documents ready for searching. Kept per item, so typing stays quick; words split at the end of a line are added whole. */
const folded = new WeakMap();
const lowText = (t) => { let x = folded.get(t); if (!x) { const low = fold(t.text || ""); x = { low, all: [low, ...[...low.matchAll(/([a-z\u00df-\uffff]+)-\s*\n\s*([a-z\u00df-\uffff]+)/g)].map((m) => m[1] + m[2])].join(" ") }; folded.set(t, x); } return x; };
const BEFORE = 40, AFTER = 90;
/** The words around the first match in one of the texts. sources: [{ from, text, low }] */
function around(sources, want) {
  const longest = [...want].sort((a, b) => b.length - a.length), many = (s) => want.filter((w) => s.low.includes(w)).length, s = sources.reduce((a, b) => (many(b) > many(a) ? b : a), { low: "" }), w = longest.find((x) => s.low.includes(x));
  if (!w) return undefined;
  const at = s.low.indexOf(w), end = at + w.length, clean = (x) => x.replace(/\s+/g, " "), from = Math.max(0, at - BEFORE), to = Math.min(s.text.length, end + AFTER);
  return { from: s.from, before: `${from ? "…" : ""}${clean(s.text.slice(from, at).replace(from ? /^\S*\s/ : /^/, ""))}`, hit: s.text.slice(at, end), after: `${clean(s.text.slice(end, to))}${to < s.text.length ? "…" : ""}` };
}
const namesOf = (t) => (t ? [t.name, ...(t.names || [])] : []);

/** filter: { text, kind, labels, year, place }, all optional, all of them must hold. */
export function timeline(r, { text = "", kind = "", labels = [], year = "", place = "" } = {}) {
  const extra = extras(r), want = words(text), tags = labels.map(plain), of = new Map(), years = new Map(), names = new Map(), inside = new Map(want.length ? items(r, "text").map((t) => [t.id.slice(5), t]) : []), states = textStates(r);
  for (const x of items(r, "result")) if (of.has(x.entry)) of.get(x.entry).push(x); else of.set(x.entry, [x]);
  const testNames = (id) => { if (!names.has(id)) names.set(id, plain(namesOf(testById(id, extra)).join(" "))); return names.get(id); };
  for (const e of entries(r).sort(byDate).reverse()) {
    if ((kind && !kindsOf(e).includes(kind)) || (year && e.date.slice(0, 4) !== year) || (place && plain(e.place) !== plain(place))) continue;
    if (tags.length) { const has = e.labels.map(plain); if (!tags.every((t) => has.includes(t))) continue; }
    const list = of.get(e.id) || []; let found;
    if (want.length) {
      const all = `${plain([titleOf(e), ...kindsOf(e).map((k) => KINDS[k]), ...e.labels, e.place, e.person, e.text, e.folder, ...(e.files || []).flatMap((f) => [f.name, inside.has(f.id) && lowText(inside.get(f.id)).all]), ...list.map((x) => `${x.name} ${x.raw} ${x.note}`)].join(" "))} ${list.map((x) => testNames(x.test)).join(" ")}`;
      if (!want.every((w) => all.includes(w))) continue;
      const seen = plain([titleOf(e), ...kindsOf(e).map((k) => KINDS[k]), ...e.labels].join(" "));
      if (!want.every((w) => seen.includes(w))) found = around([...(e.text ? [{ from: "", text: e.text, low: fold(e.text) }] : []), ...(e.folder ? [{ from: "Folder", text: e.folder, low: fold(e.folder) }] : []), ...(e.files || []).filter((f) => inside.has(f.id)).map((f) => ({ from: f.name, text: inside.get(f.id).text, low: lowText(inside.get(f.id)).low }))], want.filter((w) => !seen.includes(w)));
    }
    const y = e.date.slice(0, 4);
    if (!years.has(y)) years.set(y, []);
    years.get(y).push({ entry: { ...e, title: titleOf(e) }, ...tally(list, extra), scan: (e.files || []).some((f) => needsScan(f, states)), ...(found && { found }) });
  }
  return [...years].map(([year, entries]) => ({ year, entries }));
}
export function search(r, text) {
  const want = words(text);
  if (!want.length) return { tests: [], entries: [], health: [] };
  const extra = extras(r), used = new Set(items(r, "result").map((x) => x.test)), hit = (s) => { const t = plain(s); return want.every((w) => t.includes(w)); };
  return {
    tests: [...used].map((id) => testById(id, extra)).filter((t) => t && hit(namesOf(t).join(" "))).sort((a, b) => a.name.localeCompare(b.name)),
    entries: timeline(r, { text }).flatMap((y) => y.entries),
    health: Object.keys(HEALTH).flatMap((type) => items(r, type)).filter((i) => hit([i.name, HEALTH[i.type], i.dose, i.how, i.reaction, i.text].join(" "))),
  };
}
/** Records with any of these words, newest first. Commas between them; * at the end stands for any ending. named: it is in the title, a tag, the doctor, the place or a file's name, not only in the text. */
export function matching(r, text) {
  const terms = fold(String(text ?? "")).split(",").map((t) => t.trim()).filter((t) => /[\p{L}\p{N}]/u.test(t)).map((t) => t.replace(/\*+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (t.endsWith("*") ? "[\\p{L}\\p{N}]*" : "")); if (!terms.length) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${terms.join("|")})(?![\\p{L}\\p{N}])`, "u"), inside = new Map(items(r, "text").map((t) => [t.id.slice(5), t]));
  return timeline(r).flatMap((y) => y.entries).flatMap((x) => {
    const e = x.entry, named = re.test(fold([e.title, ...e.labels, e.person, e.place, ...(e.files || []).map((f) => f.name.replace(/_/g, " "))].join("\n"))); if (named) return [{ ...x, named }];
    for (const s of [{ from: "", text: e.text || "", low: fold(e.text || "") }, ...(e.files || []).filter((f) => inside.has(f.id)).map((f) => ({ from: f.name, text: inside.get(f.id).text || "", low: lowText(inside.get(f.id)).low }))]) { const m = re.exec(s.low); if (m) return [{ ...x, named, found: around([s], [m[0]]) }]; }
    return [];
  });
}
const EYE = /\b(eyes?|eyesight|ocul\w*|oftal\w*|oph?th?al\w*|ottic[aoih]\w*|optic\w*|optom\w*|orthopt\w*|ortott\w*|occhi\w*|visus|retin(a|e|ic\w*|op\w*)|cornea\w*|glaucom\w*|catara\w*|glasses|spectacles)\b/;
/** Newest first: the latest eye test, and everything else whose title, tags, doctor, place or file names speak of eyes. */
export function eyesight(r) {
  const all = timeline(r).flatMap((y) => y.entries), measured = all.find((x) => kindsOf(x.entry).includes("eye") && !x.entry.conflictOf) || null;
  const about = (e) => kindsOf(e).includes("eye") || EYE.test(plain([e.title, ...e.labels, e.person, e.place, ...(e.files || []).map((f) => f.name)].join(" ").replace(/_/g, " "))) || /\b(della|esame|controllo|test) vista\b/.test(plain([e.title, ...e.labels].join(" ")));
  return { measured, others: all.filter((x) => x !== measured && about(x.entry)) };
}
/** As the user set it. Otherwise word for word from the newest report, never worked out. -> { text, set, report, from } or null */
export function bloodType(r) {
  const set = r.items.blood && !r.items.blood.deleted ? r.items.blood.value || "" : "", all = usable(r), group = all.get("blood-group")?.at(-1), rh = group && all.get("rh-factor")?.findLast((x) => x.entry === group.entry), report = group ? [group.raw, rh && `Rh ${rh.raw}`].filter(Boolean).join(", ") : "";
  return set || report ? { text: set || report, set, report, from: group ? entryById(r, group.entry) : null } : null;
}
/** Every file that still has to be scanned before its words can be found: [{ file, entry }]. */
export function toScan(r) { const states = textStates(r), seen = new Set(); return entries(r).flatMap((e) => (e.files || []).filter((f) => needsScan(f, states) && !seen.has(f.id) && seen.add(f.id)).map((file) => ({ file, entry: e.id }))); }
export const years = (r) => [...new Set(entries(r).map((e) => e.date.slice(0, 4)))].sort().reverse();
export const places = (r) => [...new Map(entries(r).filter((e) => e.place).map((e) => [plain(e.place), e.place])).values()].sort((a, b) => a.localeCompare(b));
export { entryById, lostResults };
