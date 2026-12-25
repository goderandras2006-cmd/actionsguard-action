#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const workflowsDir = process.env.AG_WORKFLOWS_DIR || ".github/workflows";
const runsPerDay = Number(process.env.AG_RUNS_PER_DAY || "12") || 12;
const avgMinutesPerJob = Number(process.env.AG_AVG_MINS || "8") || 8;
const apiUrl =
  process.env.AG_API_URL ||
  "https://actionsguard-app.goder-andras2006.workers.dev/api/analyze";
const failThreshold = Number(process.env.AG_FAIL_THRESHOLD || "0") || 0;

if (!fs.existsSync(workflowsDir)) {
  console.log(`No workflows directory found at ${workflowsDir}. Skipping audit.`);
  process.exit(0);
}

const files = fs
  .readdirSync(workflowsDir)
  .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
  .sort();

if (files.length === 0) {
  console.log(`No .yml/.yaml files found in ${workflowsDir}.`);
  process.exit(0);
}

let totalCurrent = 0;
let totalSavings = 0;
let totalFindings = 0;
const rows = [];

for (const file of files) {
  const fullPath = path.join(workflowsDir, file);
  const yaml = fs.readFileSync(fullPath, "utf8");
  const resp = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ yaml, runsPerDay, avgMinutesPerJob }),
  });
  const data = await resp.json();
  if (!resp.ok || !data.ok) {
    console.warn(`[ActionsGuard] Could not analyze ${file}: ${data.error || resp.status}`);
    continue;
  }
  const cur = Number(data.currentMonthlyCost || 0);
  const sav = Number(data.monthlySavings || 0);
  const fCount = Array.isArray(data.issues) ? data.issues.length : 0;
  totalCurrent += cur;
  totalSavings += sav;
  totalFindings += fCount;
  rows.push({ file, cur, sav, fCount });
}

const summaryLines = [
  "## ActionsGuard — GitHub Actions Cost Audit",
  "",
  "| Workflow | Est. Monthly Cost | Potential Savings | Findings |",
  "| :--- | ---: | ---: | ---: |",
  ...rows.map(
    (r) =>
      "| `" + r.file + "` | $" + r.cur.toFixed(2) + " | **$" + r.sav.toFixed(2) + "** | " + r.fCount + " |"
  ),
  `| **Total** | **$${totalCurrent.toFixed(2)}/mo** | **$${totalSavings.toFixed(2)}/mo** | **${totalFindings}** |`,
  "",
  "Optimize your workflows in 1 click at [ActionsGuard Optimizer](https://actionsguard-app.goder-andras2006.workers.dev/optimizer).",
];

const summary = summaryLines.join("\n");
console.log(summary);

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
}
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `monthly_cost_usd=${totalCurrent.toFixed(2)}\npotential_savings_usd=${totalSavings.toFixed(2)}\nfindings_count=${totalFindings}\n`
  );
}

if (failThreshold > 0 && totalCurrent > failThreshold) {
  console.error(
    `[ActionsGuard] Estimated monthly cost ($${totalCurrent.toFixed(2)}) exceeds threshold ($${failThreshold.toFixed(2)}).`
  );
  process.exit(1);
}
