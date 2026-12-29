#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_API_URL = "https://getactionsguard.pages.dev/api/analyze";
export const OPTIMIZER_URL = "https://getactionsguard.pages.dev/optimizer";
export const DEFAULT_TIMEOUT_MS = 15000;

export function parsePositiveNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function parseNonNegativeNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function escapeMarkdownCell(value) {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

export function deriveAuditUrl(apiUrl) {
  return apiUrl.replace(/\/api\/analyze\/?$/, "/api/audit");
}

function writeGithubOutputs(outputFile, outputs) {
  if (!outputFile) return;
  const lines = [
    `monthly_cost_usd=${outputs.monthlyCostUsd.toFixed(2)}`,
    `potential_savings_usd=${outputs.potentialSavingsUsd.toFixed(2)}`,
    `findings_count=${outputs.findingsCount}`,
    `guard_findings_count=${outputs.guardFindingsCount}`,
    `security_score=${outputs.securityScore}`,
    "",
  ].join("\n");
  fs.appendFileSync(outputFile, lines);
}

function writeSarifFile(sarifFile, runs) {
  if (!sarifFile) return;
  const dir = path.dirname(sarifFile);
  if (dir && dir !== ".") {
    fs.mkdirSync(dir, { recursive: true });
  }
  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs,
  };
  fs.writeFileSync(sarifFile, JSON.stringify(sarif, null, 2));
}

async function fetchJsonWithTimeout(fetchImpl, url, body, timeoutMs) {
  const resp = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await resp.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response (HTTP ${resp.status})`);
  }
  return { resp, data };
}

export async function runAudit({
  env = process.env,
  fetchImpl = globalThis.fetch,
  logger = console,
} = {}) {
  const workflowsDir = env.AG_WORKFLOWS_DIR || ".github/workflows";
  const runsPerDay = parsePositiveNumber(env.AG_RUNS_PER_DAY, 12);
  const avgMinutesPerJob = parsePositiveNumber(env.AG_AVG_MINS, 8);
  const apiUrl = env.AG_API_URL || DEFAULT_API_URL;
  const failThreshold = parseNonNegativeNumber(env.AG_FAIL_THRESHOLD, 0);
  const sarifFile = env.AG_SARIF_FILE || "";
  const timeoutMs = parsePositiveNumber(env.AG_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const auditUrl = deriveAuditUrl(apiUrl);

  const emptyResult = {
    exitCode: 0,
    monthlyCostUsd: 0,
    potentialSavingsUsd: 0,
    findingsCount: 0,
    guardFindingsCount: 0,
    securityScore: 100,
    summary: "",
  };

  if (!fs.existsSync(workflowsDir)) {
    logger.log(`No workflows directory found at ${workflowsDir}. Skipping audit.`);
    writeGithubOutputs(env.GITHUB_OUTPUT, emptyResult);
    writeSarifFile(sarifFile, []);
    return emptyResult;
  }

  const files = fs
    .readdirSync(workflowsDir)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .sort();

  if (files.length === 0) {
    logger.log(`No .yml/.yaml files found in ${workflowsDir}.`);
    writeGithubOutputs(env.GITHUB_OUTPUT, emptyResult);
    writeSarifFile(sarifFile, []);
    return emptyResult;
  }

  let totalCurrent = 0;
  let totalSavings = 0;
  let totalFindings = 0;
  const rows = [];
  const sarifRuns = [];
  const guardRows = [];
  const securityScores = [];

  for (const file of files) {
    const fullPath = path.join(workflowsDir, file);
    const yaml = fs.readFileSync(fullPath, "utf8");

    try {
      const { resp, data } = await fetchJsonWithTimeout(
        fetchImpl,
        apiUrl,
        { yaml, runsPerDay, avgMinutesPerJob },
        timeoutMs
      );
      if (!resp.ok || !data.ok) {
        logger.warn(`[ActionsGuard] Could not analyze ${file}: ${data.error || resp.status}`);
      } else {
        const cur = Number(data.currentMonthlyCost || 0);
        const sav = Number(data.monthlySavings || 0);
        const fCount = Array.isArray(data.issues) ? data.issues.length : 0;
        totalCurrent += cur;
        totalSavings += sav;
        totalFindings += fCount;
        rows.push({ file, cur, sav, fCount });
      }
    } catch (err) {
      logger.warn(`[ActionsGuard] Cost analysis failed for ${file}: ${err?.message || err}`);
    }

    try {
      const { resp: aResp, data: audit } = await fetchJsonWithTimeout(
        fetchImpl,
        auditUrl,
        { yaml, runsPerDay, file: path.posix.join(workflowsDir.replace(/\\/g, "/"), file) },
        timeoutMs
      );
      if (aResp.ok && audit.ok) {
        if (Array.isArray(audit.sarif?.runs)) {
          sarifRuns.push(...audit.sarif.runs);
        }
        if (typeof audit.securityScore === "number" && Number.isFinite(audit.securityScore)) {
          securityScores.push(audit.securityScore);
        }
        if (Array.isArray(audit.findings)) {
          for (const f of audit.findings) guardRows.push({ file, ...f });
        }
      } else {
        logger.warn(`[ActionsGuard] Security audit returned an error for ${file}: ${audit.error || aResp.status}`);
      }
    } catch (err) {
      logger.warn(`[ActionsGuard] Security audit unavailable for ${file}: ${err?.message || err}`);
    }
  }

  const avgSecurityScore =
    securityScores.length > 0
      ? Math.round(securityScores.reduce((sum, s) => sum + s, 0) / securityScores.length)
      : 100;

  const summaryLines = [
    "## ActionsGuard — GitHub Actions Cost & Security Audit",
    "",
    "| Workflow | Est. Monthly Cost | Potential Savings | Cost Findings |",
    "| :--- | ---: | ---: | ---: |",
    ...rows.map(
      (r) =>
        `| \`${escapeMarkdownCell(r.file)}\` | $${r.cur.toFixed(2)} | **$${r.sav.toFixed(2)}** | ${r.fCount} |`
    ),
    `| **Total** | **$${totalCurrent.toFixed(2)}/mo** | **$${totalSavings.toFixed(2)}/mo** | **${totalFindings}** |`,
    "",
    `Average Security & Guard Score: **${avgSecurityScore}/100** | Optimize workflows in 1 click at [ActionsGuard Optimizer](${OPTIMIZER_URL}).`,
  ];

  if (guardRows.length > 0) {
    summaryLines.push(
      "",
      `### Security & Cost Guard Findings (${guardRows.length})`,
      "",
      "| Workflow | Severity | Rule | Line | Finding |",
      "| :--- | :--- | :--- | ---: | :--- |",
      ...guardRows.map(
        (f) =>
          `| \`${escapeMarkdownCell(f.file)}\` | ${escapeMarkdownCell(f.severity)} | ${escapeMarkdownCell(f.ruleId)} | ${f.line ?? "-"} | ${escapeMarkdownCell(f.message)} |`
      )
    );
  } else if (sarifRuns.length > 0) {
    summaryLines.push("", "No security or cost guard findings across 22 rules (AG001–AG022).");
  }

  const summary = summaryLines.join("\n");
  logger.log(summary);

  if (env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, summary + "\n");
  }
  if (sarifFile) {
    writeSarifFile(sarifFile, sarifRuns);
    logger.log(`[ActionsGuard] Wrote SARIF to ${sarifFile}`);
  }

  const result = {
    exitCode: 0,
    monthlyCostUsd: totalCurrent,
    potentialSavingsUsd: totalSavings,
    findingsCount: totalFindings,
    guardFindingsCount: guardRows.length,
    securityScore: avgSecurityScore,
    summary,
  };

  writeGithubOutputs(env.GITHUB_OUTPUT, result);

  if (failThreshold > 0 && totalCurrent > failThreshold) {
    logger.error(
      `[ActionsGuard] Estimated monthly cost ($${totalCurrent.toFixed(2)}) exceeds threshold ($${failThreshold.toFixed(2)}).`
    );
    result.exitCode = 1;
  }

  return result;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runAudit()
    .then((res) => {
      if (res.exitCode !== 0) process.exit(res.exitCode);
    })
    .catch((err) => {
      console.error(`[ActionsGuard] Fatal error: ${err?.message || err}`);
      process.exit(1);
    });
}
