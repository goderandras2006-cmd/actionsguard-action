# ActionsGuard — GitHub Actions Cost & Security Optimizer

[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-ActionsGuard-7c3aed?logo=github)](https://github.com/marketplace/actions/actionsguard-ci-cost-workflow-optimizer)
[![Guard Rules](https://img.shields.io/badge/Guard%20Rules-22%20(AG001--AG022)-10b981)](https://getactionsguard.pages.dev/rules)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

Estimate your monthly **GitHub Actions spend** directly from `.github/workflows/*.yml`, flag **40–80% runner cost savings**, and run **22 security & cost guard rules (`AG001`–`AG022`)** with native **SARIF 2.1.0** output on every pull request.

Zero runtime dependencies. Pure Node.js composite action. Free to run in CI.

- **Web Optimizer (1-click YAML rewrite):** [getactionsguard.pages.dev/optimizer](https://getactionsguard.pages.dev/optimizer)
- **Rule Reference:** [getactionsguard.pages.dev/rules](https://getactionsguard.pages.dev/rules)
- **Support:** [getactionsguard.pages.dev/support](https://getactionsguard.pages.dev/support)

---

## 30-Second Quickstart

Add `.github/workflows/actionsguard.yml` to your repository:

```yaml
name: ActionsGuard Audit

on:
  pull_request:
    paths:
      - ".github/workflows/**"
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  audit:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false

      - name: Run ActionsGuard Cost & Security Audit
        uses: goderandras2006-cmd/actionsguard-action@v1
        with:
          runs-per-day: 12
          avg-minutes-per-job: 8
          # Optional: fail the PR if estimated monthly spend exceeds $100
          fail-over-monthly-usd: 0
```

Every run posts a clean **GitHub Job Summary** table with per-workflow monthly cost, savings opportunities, average security score (0–100), and line-level guard findings.

---

## Realistic Before / After Savings

Example: a standard JS/TS CI workflow (`12 runs/day`, `8 min/job`) running on `macos-latest` without caching, concurrency cancellation, or trigger deduplication:

| Metric | Before Optimization | After ActionsGuard Fixes | Change |
| :--- | ---: | ---: | ---: |
| **Runner OS** | `macos-latest` ($0.062/min) | `ubuntu-latest` ($0.006/min) | **-90% rate** |
| **Monthly Runner Minutes** | 2,880 min/mo | 995 min/mo | **-65% minutes** |
| **Estimated Monthly Cost** | **$178.56/mo** | **$5.97/mo** | **-$172.59/mo (-97%)** |
| **Annualized Savings** | — | — | **$2,071.08/yr** |

Common fixes flagged automatically:
- Moving non-Apple jobs off 10x `macos-latest` or 2x `windows-latest` runners to `ubuntu-latest`.
- Adding `concurrency: cancel-in-progress: true` so superseded PR pushes stop burning minutes.
- Enabling built-in dependency caching (`cache: npm | pip | pnpm | yarn`) and `timeout-minutes`.
- Eliminating duplicate `push` + `pull_request` double-runs and unbounded matrices.

---

## Upload Findings to GitHub Code Scanning (SARIF 2.1.0)

Generate a SARIF file and upload it to GitHub's **Security → Code scanning** tab:

```yaml
jobs:
  audit:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false

      - name: Run ActionsGuard Audit
        uses: goderandras2006-cmd/actionsguard-action@v1
        with:
          sarif-file: reports/actionsguard.sarif

      - name: Upload SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: reports/actionsguard.sarif
```

---

## Ready-to-Use Examples

See the [`examples/`](./examples) directory for complete copy-pasteable workflows:

- [`examples/nodejs-ci-with-actionsguard.yml`](./examples/nodejs-ci-with-actionsguard.yml) — Node.js CI + SARIF Code Scanning upload
- [`examples/python-ci-with-actionsguard.yml`](./examples/python-ci-with-actionsguard.yml) — Python CI + monthly spend budget gate
- [`examples/monorepo-ci-with-actionsguard.yml`](./examples/monorepo-ci-with-actionsguard.yml) — Monorepo path-filtered PR + weekly scheduled audit

---

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `workflows-dir` | `.github/workflows` | Directory containing workflow `.yml` / `.yaml` files |
| `runs-per-day` | `12` | Estimated average workflow runs per day |
| `avg-minutes-per-job` | `8` | Estimated average duration per job in minutes |
| `fail-over-monthly-usd` | `0` | Fail the check if estimated monthly spend exceeds this USD amount (`0` = never fail) |
| `sarif-file` | `""` | Optional file path to write a SARIF 2.1.0 report (parent directories are created automatically) |
| `timeout-ms` | `15000` | HTTP timeout per API call in milliseconds |
| `api-url` | `https://getactionsguard.pages.dev/api/analyze` | Analyzer API endpoint |

## Outputs

| Output | Description |
| :--- | :--- |
| `monthly-cost-usd` | Estimated current monthly GitHub Actions cost in USD |
| `potential-savings-usd` | Estimated monthly savings in USD after optimizations |
| `findings-count` | Total number of cost-saving findings across scanned workflows |
| `guard-findings-count` | Total number of security & cost guard findings across all 22 rules |
| `security-score` | Average workflow security & cost guard score (`0`–`100`) |

---

## 22 Built-In Guard Rules (`AG001`–`AG022`)

### Security Rules (16)

| Rule | Severity | CWE / OWASP CI/CD | What it catches |
| :--- | :--- | :--- | :--- |
| `AG001` | High | CWE-829 / CICD-SEC-8 | Third-party action not pinned to a 40-char commit SHA |
| `AG002` | High | CWE-250 / CICD-SEC-2 | Missing or overly broad `GITHUB_TOKEN` `permissions:` |
| `AG003` | Critical | CWE-829 / CICD-SEC-4 | `pull_request_target` checking out untrusted PR head code |
| `AG004` | Critical | CWE-78 / CICD-SEC-4 | Script injection from untrusted GitHub event context in `run:` |
| `AG009` | Medium | CWE-200 / CICD-SEC-6 | Reusable workflow called with `secrets: inherit` |
| `AG010` | Medium | CWE-522 / CICD-SEC-6 | `actions/checkout` leaving credentials on disk (`persist-credentials`) |
| `AG011` | High | CWE-250 / CICD-SEC-7 | Self-hosted runner exposed to `pull_request` workflows |
| `AG012` | Medium | CWE-1104 / CICD-SEC-3 | Deprecated Node 16 action runtime version |
| `AG013` | Critical | CWE-798 / CICD-SEC-6 | Hardcoded secret, token, or API key pattern in workflow YAML |
| `AG016` | Critical | CWE-506 / CICD-SEC-8 | Known compromised supply-chain actions (e.g., `tj-actions/changed-files`, `reviewdog/action-setup`) |
| `AG017` | High | CWE-494 / CICD-SEC-9 | Untrusted artifact download in privileged workflow (artifact poisoning) |
| `AG018` | Critical | CWE-200 / CICD-SEC-6 | Secret echoed or passed to outbound network command (`curl`/`wget`/`nc`) |
| `AG019` | High | CWE-829 / CICD-SEC-8 | Job `container:` or `services:` image not pinned by `@sha256:` digest |
| `AG020` | Critical | CWE-829 / CICD-SEC-4 | `workflow_run` checking out untrusted triggering PR head |
| `AG021` | High | CWE-74 / CICD-SEC-4 | Untrusted event input written to `$GITHUB_ENV` or `$GITHUB_PATH` |
| `AG022` | Medium | CWE-284 / CICD-SEC-2 | Deploy/release job using secrets without `environment:` protection |

### Cost & Reliability Rules (6)

| Rule | Severity | CWE / OWASP CI/CD | What it catches |
| :--- | :--- | :--- | :--- |
| `AG005` | Medium | CWE-400 / CICD-SEC-7 | Missing `concurrency` with `cancel-in-progress: true` on push/PR |
| `AG006` | Medium | CWE-400 / CICD-SEC-7 | Job missing `timeout-minutes` (defaults to 360 min on hung jobs) |
| `AG007` | High | CWE-770 / CICD-SEC-7 | Lightweight lint/docs/JS job on 10x `macos-latest` or 2x `windows-latest` |
| `AG008` | Medium | CWE-400 / CICD-SEC-7 | Dependency install without setup caching or `actions/cache` |
| `AG014` | Medium | CWE-770 / CICD-SEC-7 | Unbounded matrix without `max-parallel` or with `fail-fast: false` |
| `AG015` | Low | CWE-400 / CICD-SEC-7 | `actions/upload-artifact` without `retention-days` (defaults up to 90 days) |

---

## Privacy & Security

- **What is sent:** Only the text of `.yml` / `.yaml` files inside `workflows-dir` and your numeric estimates (`runs-per-day`, `avg-minutes-per-job`) are POSTed over HTTPS to `https://getactionsguard.pages.dev/api/analyze` and `/api/audit`.
- **What stays local:** Source code, git history, environment variables, and repository secrets are **never** accessed or transmitted.
- **Auditable code:** The entire action is a single zero-dependency Node.js script ([`audit.mjs`](./audit.mjs)).
- **Security disclosures:** See [`SECURITY.md`](./SECURITY.md) or email `6sm4rg7x@mail.grokbot.com`.

---

## Troubleshooting FAQ

**Why did the action skip with "No workflows directory found"?**
Make sure `actions/checkout@v4` runs before ActionsGuard, or pass a custom `workflows-dir` path if your workflows live elsewhere.

**Why did `github/codeql-action/upload-sarif` fail with 403?**
Add `security-events: write` to the job's `permissions:` block (and note that GitHub Code Scanning requires a public repo or GitHub Advanced Security on private repos).

**What happens if the ActionsGuard API is temporarily unreachable or times out?**
Each request uses `timeout-ms` (default `15000` ms). Network or HTTP errors log a clear warning and skip that file without crashing your CI with an unhandled exception.

**How do I enforce a strict monthly CI budget on PRs?**
Set `fail-over-monthly-usd: 200` (or your target monthly USD cap). The step exits with code `1` whenever total estimated monthly spend exceeds that threshold.

---

## Local Testing

Requires Node.js 20+ (no `npm install` needed):

```bash
node --test test/*.test.mjs
```

## License

[MIT](./LICENSE) — Questions or billing help: [getactionsguard.pages.dev/support](https://getactionsguard.pages.dev/support) or `6sm4rg7x@mail.grokbot.com`.
