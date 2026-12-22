import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = resolve("scripts/check-staged.sh");
// Inside a Git hook these point at the real repository; the test must use its own.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));

function run(name) {
  const dir = mkdtempSync(join(tmpdir(), "hr-guard-"));
  try {
    const git = (...a) => assert.equal(spawnSync("git", a, { cwd: dir, env }).status, 0, a.join(" "));
    git("init", "-q");
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), "invented");
    git("add", "-f", name);
    return spawnSync("sh", [SCRIPT], { cwd: dir, env, encoding: "utf8" });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("refuses documents and private files", () => {
  for (const f of ["a.pdf", "scan.JPG", "x.heic", "docs/spec.md", "private/a.json", "b.docx", "photo.png", "referto è.pdf", "icons/scan.pdf", "icons/My photo.png", "icons/IMG_1234.jpg"]) {
    const r = run(f);
    assert.equal(r.status, 1, f);
    assert.ok(r.stderr.includes(f), `names ${f}`);
  }
});

test("allows app files", () => {
  for (const f of ["js/app.js", "icons/icon-192.png", "tests/vectors.json"]) assert.equal(run(f).status, 0, f);
});
