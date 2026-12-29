import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_API_URL,
  OPTIMIZER_URL,
  deriveAuditUrl,
  escapeMarkdownCell,
  parseNonNegativeNumber,
  parsePositiveNumber,
  runAudit,
} from "../audit.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const FIXTURES_DIR = path.join(import.meta.dirname, "fixtures");

function makeSilentLogger() {
  const logs = { log: [], warn: [], error: [] };
  return {
    logs,
    logger: {
      log: (msg) => logs.log.push(String(msg)),
      warn: (msg) => logs.warn.push(String(msg)),
      error: (msg) => logs.error.push(String(msg)),
    },
  };
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "actionsguard-test-"));
}

describe("helper utilities", () => {
  it("validates positive and non-negative numbers safely", () => {
    assert.equal(parsePositiveNumber("24", 12), 24);
    assert.equal(parsePositiveNumber("0", 12), 12);
    assert.equal(parsePositiveNumber("-5", 12), 12);
    assert.equal(parsePositiveNumber("abc", 12), 12);
    assert.equal(parseNonNegativeNumber("0", 10), 0);
    assert.equal(parseNonNegativeNumber("150.5", 0), 150.5);
    assert.equal(parseNonNegativeNumber("-1", 0), 0);
  });

  it("escapes markdown table pipes and newlines", () => {
    assert.equal(escapeMarkdownCell("a | b\nc"), "a \\| b c");
    assert.equal(escapeMarkdownCell(null), "");
  });

  it("derives /api/audit from /api/analyze", () => {
    assert.equal(
      deriveAuditUrl("https://getactionsguard.pages.dev/api/analyze"),
      "https://getactionsguard.pages.dev/api/audit"
    );
    assert.equal(
      deriveAuditUrl("https://getactionsguard.pages.dev/api/analyze/"),
      "https://getactionsguard.pages.dev/api/audit"
    );
  });
});

describe("public repo hygiene (zero leaks)", () => {
  const filesToCheck = [
    "action.yml",
    "audit.mjs",
    "README.md",
    "LICENSE",
    "SECURITY.md",
    "examples/nodejs-ci-with-actionsguard.yml",
    "examples/python-ci-with-actionsguard.yml",
    "examples/monorepo-ci-with-actionsguard.yml",
  ];

  it("never references workers.dev or personal/agency identifiers", () => {
    assert.equal(DEFAULT_API_URL, "https://getactionsguard.pages.dev/api/analyze");
    assert.equal(OPTIMIZER_URL, "https://getactionsguard.pages.dev/optimizer");

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
      assert.doesNotMatch(content, /workers\.dev/i, `${rel} must not contain workers.dev`);
      assert.doesNotMatch(content, /goscale/i, `${rel} must not contain GoScale`);
      assert.doesNotMatch(content, /andras@goscale\.hu/i, `${rel} must not contain personal email`);
      assert.doesNotMatch(content, /Andr[aá]s\s+G[oö]d[eé]r/i, `${rel} must not contain personal name`);
    }
  });
});

describe("runAudit edge cases & happy path", () => {
  it("handles missing workflows directory cleanly and writes zeroed GITHUB_OUTPUT", async () => {
    const tmp = makeTempDir();
    const outFile = path.join(tmp, "github_output.txt");
    const sarifFile = path.join(tmp, "nested/report.sarif");
    const { logger, logs } = makeSilentLogger();

    const res = await runAudit({
      env: {
        AG_WORKFLOWS_DIR: path.join(tmp, "does-not-exist"),
        GITHUB_OUTPUT: outFile,
        AG_SARIF_FILE: sarifFile,
      },
      logger,
    });

    assert.equal(res.exitCode, 0);
    assert.equal(res.monthlyCostUsd, 0);
    assert.match(logs.log.join("\n"), /Skipping audit/);
    const out = fs.readFileSync(outFile, "utf8");
    assert.match(out, /monthly_cost_usd=0\.00/);
    assert.match(out, /security_score=100/);
    const sarif = JSON.parse(fs.readFileSync(sarifFile, "utf8"));
    assert.equal(sarif.version, "2.1.0");
    assert.deepEqual(sarif.runs, []);
  });

  it("handles empty workflows directory cleanly", async () => {
    const tmp = makeTempDir();
    const emptyDir = path.join(tmp, "empty-wf");
    fs.mkdirSync(emptyDir);
    fs.writeFileSync(path.join(emptyDir, "README.txt"), "not yaml");
    const { logger, logs } = makeSilentLogger();

    const res = await runAudit({
      env: { AG_WORKFLOWS_DIR: emptyDir },
      logger,
    });

    assert.equal(res.exitCode, 0);
    assert.match(logs.log.join("\n"), /No \.yml\/\.yaml files found/);
  });

  it("aggregates costs, guard findings, SARIF, summary, and outputs across multiple workflows", async () => {
    const tmp = makeTempDir();
    const outFile = path.join(tmp, "github_output.txt");
    const summaryFile = path.join(tmp, "summary.md");
    const sarifFile = path.join(tmp, "reports/actionsguard.sarif");
    const { logger } = makeSilentLogger();

    const mockFetch = async (url, init) => {
      const payload = JSON.parse(init.body);
      const isBad = payload.yaml.includes("macos-latest");
      if (url.endsWith("/api/analyze")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              ok: true,
              currentMonthlyCost: isBad ? 178.56 : 5.97,
              monthlySavings: isBad ? 172.59 : 0,
              issues: isBad ? [{ id: "1" }, { id: "2" }] : [],
            }),
        };
      }
      if (url.endsWith("/api/audit")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              ok: true,
              securityScore: isBad ? 60 : 100,
              findings: isBad
                ? [
                    {
                      severity: "high",
                      ruleId: "AG007",
                      line: 7,
                      message: "Job runs on macos-latest | 10x Linux price",
                    },
                  ]
                : [],
              sarif: {
                runs: [{ tool: { driver: { name: "ActionsGuard" } }, results: [] }],
              },
            }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const res = await runAudit({
      env: {
        AG_WORKFLOWS_DIR: FIXTURES_DIR,
        AG_RUNS_PER_DAY: "12",
        AG_AVG_MINS: "8",
        AG_SARIF_FILE: sarifFile,
        GITHUB_OUTPUT: outFile,
        GITHUB_STEP_SUMMARY: summaryFile,
      },
      fetchImpl: mockFetch,
      logger,
    });

    assert.equal(res.exitCode, 0);
    assert.equal(res.monthlyCostUsd.toFixed(2), "184.53");
    assert.equal(res.potentialSavingsUsd.toFixed(2), "172.59");
    assert.equal(res.findingsCount, 2);
    assert.equal(res.guardFindingsCount, 1);
    assert.equal(res.securityScore, 80);

    const summary = fs.readFileSync(summaryFile, "utf8");
    assert.match(summary, /getactionsguard\.pages\.dev\/optimizer/);
    assert.match(summary, /10x Linux price/);
    assert.match(summary, /\\\|/); // pipe properly escaped
    assert.match(summary, /80\/100/);

    const sarif = JSON.parse(fs.readFileSync(sarifFile, "utf8"));
    assert.equal(sarif.runs.length, 2);
  });

  it("enforces fail-over-monthly-usd threshold", async () => {
    const { logger, logs } = makeSilentLogger();
    const mockFetch = async (url) => ({
      ok: true,
      status: 200,
      text: async () =>
        url.endsWith("/api/analyze")
          ? JSON.stringify({ ok: true, currentMonthlyCost: 120, monthlySavings: 80, issues: [{ id: "1" }] })
          : JSON.stringify({ ok: true, securityScore: 90, findings: [], sarif: { runs: [] } }),
    });

    const res = await runAudit({
      env: {
        AG_WORKFLOWS_DIR: FIXTURES_DIR,
        AG_FAIL_THRESHOLD: "100",
      },
      fetchImpl: mockFetch,
      logger,
    });

    assert.equal(res.exitCode, 1);
    assert.match(logs.error.join("\n"), /exceeds threshold/);
  });

  it("handles network failures, timeouts, and non-JSON 502 responses gracefully", async () => {
    const { logger, logs } = makeSilentLogger();
    let call = 0;
    const mockFetch = async () => {
      call++;
      if (call === 1) {
        return { ok: false, status: 502, text: async () => "<html>Bad Gateway</html>" };
      }
      if (call === 2) {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: true, currentMonthlyCost: 10, monthlySavings: 2, issues: [], securityScore: 95, findings: [], sarif: { runs: [] } }),
      };
    };

    const res = await runAudit({
      env: { AG_WORKFLOWS_DIR: FIXTURES_DIR, AG_TIMEOUT_MS: "500" },
      fetchImpl: mockFetch,
      logger,
    });

    assert.equal(res.exitCode, 0);
    assert.ok(logs.warn.some((w) => w.includes("Non-JSON response (HTTP 502)")));
    assert.ok(logs.warn.some((w) => w.includes("aborted due to timeout")));
  });

  it("passes live smoke test against https://getactionsguard.pages.dev when AG_LIVE_TEST=1", { skip: process.env.AG_LIVE_TEST !== "1" }, async () => {
    const tmp = makeTempDir();
    const sarifFile = path.join(tmp, "live.sarif");
    const { logger } = makeSilentLogger();

    const res = await runAudit({
      env: {
        AG_WORKFLOWS_DIR: FIXTURES_DIR,
        AG_RUNS_PER_DAY: "12",
        AG_AVG_MINS: "8",
        AG_SARIF_FILE: sarifFile,
      },
      logger,
    });

    assert.equal(res.exitCode, 0);
    assert.ok(res.monthlyCostUsd > 100, `Expected >$100 monthly cost, got ${res.monthlyCostUsd}`);
    assert.ok(res.potentialSavingsUsd > 100, `Expected >$100 savings, got ${res.potentialSavingsUsd}`);
    assert.ok(res.guardFindingsCount >= 3, `Expected >=3 guard findings, got ${res.guardFindingsCount}`);
    const sarif = JSON.parse(fs.readFileSync(sarifFile, "utf8"));
    assert.equal(sarif.version, "2.1.0");
    assert.ok(sarif.runs.length >= 2);
  });
});
