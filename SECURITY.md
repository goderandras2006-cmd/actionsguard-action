# Security Policy

## Supported Versions

Only the latest `v1` release series receives security updates.

## Reporting a Vulnerability

If you discover a security vulnerability in this GitHub Action or the ActionsGuard API, please report it responsibly by emailing **6sm4rg7x@mail.grokbot.com**.

Please include:
- A clear description of the issue and its potential impact.
- Minimal steps to reproduce (or a sample workflow YAML).
- Any suggested fix or mitigation.

We aim to acknowledge reports within 48 hours and publish a fix promptly. Please do not open public GitHub issues for undisclosed vulnerabilities.

## Data Handling

This action reads **only** the `.yml` / `.yaml` files inside your configured `workflows-dir` (default: `.github/workflows`) and sends those workflow files plus your numeric run estimates (`runs-per-day`, `avg-minutes-per-job`) to `https://getactionsguard.pages.dev/api/analyze` and `/api/audit`.

- Source code, git history, environment variables, and repository secrets are **never** read or transmitted.
- You can inspect the entire implementation in [`audit.mjs`](./audit.mjs) (zero third-party runtime dependencies).
