#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MIGRATION_NAME = /^(\d{13})-[A-Za-z0-9_]+\.ts$/;

/** Returns a list of problems with the migration files in `dir`. */
function checkMigrations(dir) {
  const errors = [];
  const seen = new Map();
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".ts") && !/\.(spec|test|d)\.ts$/.test(name))
    .sort();

  for (const file of files) {
    const match = MIGRATION_NAME.exec(file);
    if (!match) {
      errors.push(`${file}: expected <13-digit timestamp>-<Name>.ts`);
      continue;
    }
    const timestamp = match[1];
    if (seen.has(timestamp)) {
      errors.push(`${file}: timestamp ${timestamp} is also used by ${seen.get(timestamp)}`);
    }
    seen.set(timestamp, file);

    const source = fs.readFileSync(path.join(dir, file), "utf8");
    if (!new RegExp(`export\\s+class\\s+[A-Za-z0-9_]+${timestamp}\\b`).test(source)) {
      errors.push(`${file}: no exported class ending in ${timestamp}`);
    }
  }
  return errors;
}

if (require.main === module) {
  const dir = process.argv[2] || path.join(__dirname, "..", "backend", "src", "migrations");
  const errors = checkMigrations(dir);
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log("Migration timestamps and class names are valid.");
}

module.exports = { checkMigrations };
