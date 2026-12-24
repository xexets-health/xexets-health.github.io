// What the user has taught the app about tests: own tests with their other names, unit and range, and which test an unknown name stands for. All of it can be changed or undone.
import { putItem, deleteItem } from "./records.js";
import { items, extras, setSetting, pin } from "./entries.js";
import { TESTS, matchTest, testById, plainName, readUnit } from "./catalogue.js";
import { readRange, bySex } from "./values.js";

const clean = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const resultsFor = (r, id) => items(r, "result").filter((x) => x.test === id);
const namesOf = (t) => [t.name, ...(t.names || [])];

/** [{ test, count, known }]; known: the test on the list that this now is, if its name and every unit used say so. */
export function ownTests(r) {
  return items(r, "test").map((test) => {
    const list = resultsFor(r, test.id), units = [...new Set([test.unit, ...list.map((x) => x.unit)].filter(Boolean))];
    const known = namesOf(test).map((n) => matchTest(n, units[0] || "").test).find((t) => t && units.every((u) => !t.units || readUnit(u) in t.units)) || null;
    return { test, count: list.length, known };
  }).sort((a, b) => a.test.name.localeCompare(b.test.name));
}

/** fields: { name, names: "one, two", unit, range, group }. Throws a sentence for the user. */
export function saveTest(r, id, fields) {
  const was = r.items[id], name = clean(fields.name), seen = new Set([plainName(name)]), names = String(fields.names ?? "").split(/[,;\n]/).map(clean).filter((n) => n && !seen.has(plainName(n)) && seen.add(plainName(n)));
  if (!plainName(name)) throw new Error("Give the test a name.");
  const before = new Set(namesOf(was).map(plainName)), others = items(r, "test").filter((t) => t.id !== id);
  for (const n of [name, ...names]) {
    const found = matchTest(n), there = found.test || found.options?.[0] || others.find((t) => namesOf(t).some((x) => plainName(x) === plainName(n)));
    if (there && !before.has(plainName(n))) throw new Error(`“${n}” is already there, as ${there.name}. If it's the same test, join them instead.`);
  }
  const range = clean(fields.range), unit = clean(fields.unit);
  if (range && !readRange(range) && !bySex(range)) throw new Error("The app can't read this range. Write it like 4,0 - 10,0 or < 50, or like M: 13 - 17; F: 12 - 16.");
  putItem(r, { ...was, name, names, unit, range, group: fields.group || "Other" });
}
/** Every result and name of an own test goes to another one. The names on the reports stay as they are. */
export function joinTest(r, id, to) {
  const was = r.items[id], extra = extras(r);
  if (id === to || !testById(to, extra)) throw new Error("Choose which test it is.");
  const names = new Map([...namesOf(was), ...resultsFor(r, id).map((x) => x.name)].map((n) => [plainName(n), n]));
  for (const x of resultsFor(r, id)) putItem(r, { ...x, test: to });
  for (const [n, t] of Object.entries(extra.names)) if (t === id) setSetting(r, `name:${n}`, to);
  if (extra.pins.has(id)) { pin(r, id, false); pin(r, to, true); }
  deleteItem(r, id);
  for (const [n, name] of names) if (matchTest(name, "", { tests: items(r, "test") }).test?.id !== to) setSetting(r, `name:${n}`, to);
}
export function deleteTest(r, id) {
  if (resultsFor(r, id).length) throw new Error("This test still has results.");
  deleteItem(r, id);
}

/** Names that stand for a test only because the user said so: [{ key, name, test, count }]. */
export function matches(r) {
  const extra = extras(r), spelled = new Map(items(r, "result").map((x) => [plainName(x.name), x.name]));
  return Object.entries(extra.names).map(([key, id]) => ({ key, name: spelled.get(key) || key, test: testById(id, extra), count: resultsFor(r, id).filter((x) => plainName(x.name) === key).length })).filter((m) => m.test).sort((a, b) => a.name.localeCompare(b.name));
}
/** Also moves the results saved under this name. */
export function changeMatch(r, key, to) {
  const extra = extras(r), was = extra.names[key];
  if (!testById(to, extra)) throw new Error("Choose which test it is.");
  for (const x of resultsFor(r, was)) if (plainName(x.name) === key) putItem(r, { ...x, test: to });
  setSetting(r, `name:${key}`, to);
}
/** The app asks again next time. Results saved before stay where they are. */
export const forgetMatch = (r, key) => setSetting(r, `name:${key}`, null);
export const allTests = (r) => [...TESTS, ...items(r, "test")];
