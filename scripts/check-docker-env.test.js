const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { checkDockerExample } = require("./generate-env-examples.js");

test("reports missing and stale keys in a compose env file", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "env-")), ".env.docker.example");
  fs.writeFileSync(file, "POSTGRES_USER=x\nOLD_KEY=1\n");
  const result = checkDockerExample(file);
  assert.equal(result.ok, false);
  assert.ok(result.missing.includes("JWT_SECRET"));
  assert.deepEqual(result.stale, ["OLD_KEY"]);
});
