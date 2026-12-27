# ActionsGuard GitHub Action

[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-ActionsGuard-6366f1?logo=github)](https://github.com/marketplace/actions/actionsguard-ci-cost-workflow-optimizer)
[![SARIF 2.1.0](https://img.shields.io/badge/SARIF-2.1.0-10b981)](https://getactionsguard.pages.dev/guides/github-actions-security-checklist)
[![15 Security & Cost Rules](https://img.shields.io/badge/Rules-15%20Security%20%26%20Cost-0f172a)](https://getactionsguard.pages.dev/reports/state-of-github-actions-security-2026)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Catch **GitHub Actions security flaws** (unpinned third-party actions, overly broad `GITHUB_TOKEN` permissions, `pull_request_target` checkouts, `secrets: inherit`) and **runaway CI cost waste** (missing `timeout-minutes`, missing `concurrency` cancellation, uncached dependencies, macOS runner waste) on every pull request — with native **SARIF 2.1.0** upload to GitHub Code Scanning.

- **Free browser YAML scanner (no login):** [getactionsguard.pages.dev/optimizer](https://getactionsguard.pages.dev/optimizer)
- **2026 50-Repo Security Benchmark:** [State of GitHub Actions Security 2026](https://getactionsguard.pages.dev/reports/state-of-github-actions-security-2026)
- **YAML Hardening Checklist:** [GitHub Actions Security Checklist](https://getactionsguard.pages.dev/guides/github-actions-security-checklist)

## Upgrade: ActionsGuard Pro & Org

The GitHub Action and the browser scanner are free. For teams that want continuous monitoring across repositories, there are two paid plans:

| Plan | Price | What you get |
| :--- | :--- | :--- |
| **Pro** | **$19/month** | Up to 15 monitored repositories, automated PR security & SHA-pinning fix reports, Slack & email budget alerts (70% / 90%), runaway AI agent & cron spike detection |
| **Org** | **$49/month** | Unlimited repositories across your GitHub org, org-wide supply-chain CVE & SARIF compliance, multi-channel Slack routing per team, weekly executive security & CI savings digest |

- **See plans:** [getactionsguard.pages.dev/#pricing](https://getactionsguard.pages.dev/#pricing)
- **Start Pro ($19/mo):** [getactionsguard.pages.dev/checkout?plan=pro](https://getactionsguard.pages.dev/checkout?plan=pro)
- **Start Org ($49/mo):** [getactionsguard.pages.dev/checkout?plan=org](https://getactionsguard.pages.dev/checkout?plan=org)

After checkout you get a license key on the confirmation page. Cancel anytime.

## Quick Start (Security + Cost Audit + SARIF)

```yaml
name: ActionsGuard Audit
on:
  pull_request:
    paths:
      - ".github/workflows/**"

permissions:
  contents: read
  security-events: write

jobs:
  actionsguard:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false

      - uses: goderandras2006-cmd/actionsguard-action@v1
        with:
          runs-per-day: "15"
          avg-minutes-per-job: "10"
          sarif-file: "actionsguard.sarif"
          fail-over-monthly-usd: "0"

      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: "actionsguard.sarif"
```

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `workflows-dir` | `.github/workflows` | Directory containing workflow YAML files |
| `runs-per-day` | `12` | Estimated average workflow runs per day |
| `avg-minutes-per-job` | `8` | Estimated average duration per job in minutes |
| `api-url` | `https://getactionsguard.pages.dev/api/analyze` | ActionsGuard analyzer endpoint |
| `sarif-file` | `""` | Optional path to write a SARIF 2.1.0 report for GitHub Code Scanning |
| `fail-over-monthly-usd` | `0` | Fail the check if estimated monthly spend exceeds this amount (`0` = never fail) |

## Outputs

| Output | Description |
| :--- | :--- |
| `monthly-cost-usd` | Estimated current monthly GitHub Actions cost in USD |
| `potential-savings-usd` | Estimated monthly savings in USD after optimizations |
| `findings-count` | Total number of cost-saving findings |
| `guard-findings-count` | Total number of security & cost guard findings (15 rules: AG001–AG015) |

## 15 Built-In Guard Rules (AG001–AG015)

- **Security:** `AG001` Unpinned third-party action (missing SHA), `AG002` Broad/missing `GITHUB_TOKEN` permissions, `AG003` `pull_request_target` untrusted checkout, `AG004` Script injection, `AG009` `secrets: inherit`, `AG010` `actions/checkout` credentials left on disk, `AG011` Self-hosted runner on PR, `AG012` Deprecated Node 16 action, `AG013` Hardcoded secret pattern.
- **Cost & Reliability:** `AG005` Missing concurrency cancellation, `AG006` Missing `timeout-minutes`, `AG007` Expensive macOS/Windows runner for lightweight job, `AG008` Missing dependency cache, `AG014` Matrix without `max-parallel`, `AG015` Artifact upload without `retention-days`.

Questions or billing help: [Support](https://getactionsguard.pages.dev/support)
