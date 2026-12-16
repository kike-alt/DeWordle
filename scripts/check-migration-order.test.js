const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { checkMigrations } = require("./check-migration-order.js");

function fixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  for (const [name, className] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), `export class ${className} {}\n`);
  }
  return dir;
}

test("accepts valid migrations", () => {
  const dir = fixture({ "1700000000000-A.ts": "A1700000000000", "1700000000001-B.ts": "B1700000000001" });
  assert.deepEqual(checkMigrations(dir), []);
});

test("reports collisions, bad names and class mismatches", () => {
  const dir = fixture({
    "1700000000000-A.ts": "A1700000000000",
    "1700000000000-B.ts": "B1700000000000",
    "bad-name.ts": "Bad",
    "1700000000002-C.ts": "C",
  });
  const errors = checkMigrations(dir).join("\n");
  assert.match(errors, /also used by/);
  assert.match(errors, /bad-name\.ts/);
  assert.match(errors, /1700000000002-C\.ts: no exported class/);
});
