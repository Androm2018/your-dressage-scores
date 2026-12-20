#!/usr/bin/env node
// Run a folder of score sheets through the deployed extractor and report how
// many reconcile first time. Writes results/batch-<timestamp>.csv.
//
// Usage:
//   node scripts/batch-test.mjs ./sheets --url https://your-dressage-scores.<you>.workers.dev --key <PILOT_KEY>

import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join, extname, basename } from "node:path";

const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".pdf": "application/pdf" };

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith("--"));
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const baseUrl = (opt("url") ?? process.env.HUB_URL ?? "").replace(/\/$/, "");
const key = opt("key") ?? process.env.PILOT_KEY;

if (!folder || !baseUrl || !key) {
  console.error("Usage: node scripts/batch-test.mjs <folder> --url <worker url> --key <pilot key>");
  process.exit(1);
}

const csvCell = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
const files = (await readdir(folder)).filter((f) => TYPES[extname(f).toLowerCase()]).sort();
if (!files.length) { console.error(`No JPEG, PNG, WebP or PDF files in ${folder}`); process.exit(1); }

const header = [
  "file_name", "upload_id", "status", "movement_count", "collective_count", "flagged_row_count",
  "total_check", "percentage_check", "computed_percentage", "printed_percentage", "test_name", "duration_s", "error",
];
const rows = [header.join(",")];
const tally = { reconciled: 0, needs_review: 0, failed: 0 };

for (const [n, file] of files.entries()) {
  process.stdout.write(`[${n + 1}/${files.length}] ${file} … `);
  const started = Date.now();
  const type = TYPES[extname(file).toLowerCase()];
  const form = new FormData();
  form.append("file", new Blob([await readFile(join(folder, file))], { type }), basename(file));

  let data;
  try {
    const res = await fetch(`${baseUrl}/api/sheets`, { method: "POST", headers: { "x-pilot-key": key }, body: form });
    data = await res.json();
    if (!res.ok && !data.status) data = { status: "failed", error: data.error ?? `HTTP ${res.status}` };
  } catch (err) {
    data = { status: "failed", error: err.message };
  }

  const v = data.validation;
  const check = (name) => v?.checks.find((c) => c.name === name)?.pass ?? "";
  tally[data.status] = (tally[data.status] ?? 0) + 1;
  rows.push([
    file, data.id, data.status, data.sheet?.movements?.length, data.sheet?.collectives?.length,
    v?.flagged_rows.length, check("total_matches"), check("percentage_matches"),
    v?.computed.percentage, data.sheet?.totals?.printed_percentage, data.sheet?.test?.test_name,
    ((Date.now() - started) / 1000).toFixed(1), data.error,
  ].map(csvCell).join(","));
  console.log(data.status);
}

await mkdir("results", { recursive: true });
const out = join("results", `batch-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`);
await writeFile(out, rows.join("\n") + "\n");

const total = files.length;
const pct = (k) => `${tally[k] ?? 0} (${(((tally[k] ?? 0) / total) * 100).toFixed(0)}%)`;
console.log(`\nSheets: ${total}`);
console.log(`Reconciled first time: ${pct("reconciled")}`);
console.log(`Needs review:          ${pct("needs_review")}`);
console.log(`Failed:                ${pct("failed")}`);
console.log(`CSV: ${out}`);
