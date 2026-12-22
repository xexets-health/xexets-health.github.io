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
  for (const f of ["a.pdf", "scan.JPG", "x.heic", "docs/spec.md", "private/a.json", "b.docx", "photo.png", "referto è.pdf", "icons/scan.pdf",
    "icons/My photo.png", "icons/IMG_1234.jpg", "icons/blood-test.png", 'referto "2024".pdf', "referto.pdf.p7m", "esami.txt", "import.json", "tests/esami.json",
    "a.pages", "a.eml", "a.tar.gz", "00000001", "js/note.txt", "mac/Sources/a.pdf"]) {
    const r = run(f);
    assert.equal(r.status, 1, f);
    assert.ok(r.stderr.includes(f), `names ${f}`);
  }
});

test("allows app files", () => {
  for (const f of ["js/app.js", "icons/icon-192.png", "tests/vectors.json", "index.html", "mac/Sources/VaultCore/Vault.swift", ".githooks/pre-commit"]) assert.equal(run(f).status, 0, f);
});

test("everything already in the repository is allowed", () => {
  const r = spawnSync("sh", [SCRIPT, "--all"], { env, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});

test("the guard is switched on in this copy", () => {
  assert.equal(spawnSync("git", ["config", "core.hooksPath"], { env, encoding: "utf8" }).stdout.trim(), ".githooks");
});
