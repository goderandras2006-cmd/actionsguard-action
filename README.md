# ActionsGuard GitHub Action

Stop waking up to surprise $300+ GitHub Actions bills. Add ActionsGuard to any repository to calculate your estimated monthly CI cost from `.github/workflows/*.yml` and highlight 40–80% savings opportunities directly in your GitHub Actions Job Summary.

Try the free calculator in the browser: [ActionsGuard YAML optimizer](https://actionsguard-app.goder-andras2006.workers.dev/optimizer).

## Usage

```yaml
name: CI Cost Audit
on:
  pull_request:
    paths:
      - ".github/workflows/**"

jobs:
  cost-guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: goderandras2006-cmd/actionsguard-action@v1
        with:
          runs-per-day: "15"
          avg-minutes-per-job: "10"
          fail-over-monthly-usd: "0"
```

## Inputs

| Input | Default | Description |
| :--- | :--- | :--- |
| `workflows-dir` | `.github/workflows` | Directory containing workflow YAML files |
| `runs-per-day` | `12` | Estimated average workflow runs per day |
| `avg-minutes-per-job` | `8` | Estimated average duration per job in minutes |
| `fail-over-monthly-usd` | `0` | Fail the check if estimated monthly spend exceeds this amount (`0` = never fail) |

## Outputs

| Output | Description |
| :--- | :--- |
| `monthly-cost-usd` | Estimated current monthly GitHub Actions cost in USD |
| `potential-savings-usd` | Estimated monthly savings in USD after optimizations |
| `findings-count` | Total number of cost-saving findings |

## 7 optimization rules

1. Move non-Apple lint and unit-test jobs off 10x `macos-latest` onto `ubuntu-latest`, and keep `xcodebuild` and signing on macOS.
2. Stop duplicate `push` + `pull_request` runs on the same pull-request branch.
3. Add `concurrency` with `cancel-in-progress: true` so newer commits cancel stale runs.
4. Add dependency caching (`cache: npm`, `pip`, or `go`) and Docker layer caching (`type=gha`).
5. Set a safe `timeout-minutes` so a hung macOS job cannot run for 6 hours.
6. Add `paths-ignore` for `**.md` and `docs/**` commits.
7. Guard high-frequency cron schedules (for example `*/15 * * * *`) against runaway weekend spend.

## Full Org Monitoring & Slack Alerts

Need real-time 70%/90% Slack budget alerts across all repositories in your GitHub Org?
Upgrade to **ActionsGuard Pro ($19/mo)** or **Org ($49/mo)** at https://actionsguard-app.goder-andras2006.workers.dev/#pricing.

## License

MIT. See [LICENSE](LICENSE).
