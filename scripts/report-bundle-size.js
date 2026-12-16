#!/usr/bin/env node
"use strict";

/**
 * First Load JS per prerendered route: the gzipped size of every script the
 * route's HTML references. Budget comes from BUNDLE_BUDGET_KB.
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const nextDir = path.resolve(process.argv[2] || "frontend/.next");
const budgetKb = Number(process.env.BUNDLE_BUDGET_KB || 600);
const routes = ["/", "/achievements", "/rewards", "/sessions", "/recovery"];

function firstLoadKb(route) {
  const html = path.join(nextDir, "server", "app", `${route === "/" ? "index" : route.slice(1)}.html`);
  if (!fs.existsSync(html)) return null;
  const sources = new Set(
    [...fs.readFileSync(html, "utf8").matchAll(/src="\/_next\/(static\/[^"?]+\.js)/g)].map((m) => m[1]),
  );
  let bytes = 0;
  for (const source of sources) {
    bytes += zlib.gzipSync(fs.readFileSync(path.join(nextDir, decodeURIComponent(source)))).length;
  }
  return bytes / 1024;
}

const rows = ["| Route | First Load JS (kB, gzip) | Budget |", "| --- | --- | --- |"];
let measured = 0;
let failed = false;
for (const route of routes) {
  const kb = firstLoadKb(route);
  if (kb === null) {
    rows.push(`| ${route} | not prerendered | ${budgetKb} |`);
    continue;
  }
  measured += 1;
  if (kb > budgetKb) failed = true;
  rows.push(`| ${route} | ${kb.toFixed(1)}${kb > budgetKb ? " (over)" : ""} | ${budgetKb} |`);
}

const table = rows.join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n`);

if (measured === 0) {
  console.error(`No prerendered route HTML found under ${nextDir}`);
  process.exit(1);
}
if (failed) process.exit(1);
