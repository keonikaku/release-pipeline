# Meeting brief

**Directed by:** Keoni Kakugawa. Built by an AI agent team working under his
direction.
**Date:** 2026-11-11, updated 2026-11-12 and 2026-12-10 (UTC)

## What was built

- A pipeline, and a two-page application for it to act on.
- Every change goes branch, pull request, then seven named checks: lint,
  typecheck, unit tests with a coverage floor, audit, build, browser tests, and
  the pull request title.
- The branch rules are a JSON file in the repository,
  `.github/rulesets/main.json`, applied through the GitHub API, not clicked in.

## The admin bypass

The repository has one account, and it is the only admin. GitHub does not let
an author approve their own pull request, so PR #1 was merged by admin bypass
(`gh pr merge 1 --squash --admin`): the documented weakness, on the first real
change. GitHub recorded it: the rule-suites API lists `20b6f10` (that merge) and
`ee163c6` (a test push) as `bypass`.

## What to click, in order

1. **PR #2**, broken on purpose: two checks red (`lint`, `pr-title`), five
   green, merge blocked.
2. **PR #1**: all seven green, `BLOCKED` on review, merged by a recorded
   admin bypass. Green is necessary, not sufficient. The record: **Settings**,
   **Rules**, **Insights**.
3. **`.github/workflows/ci.yml`**: `build` uploads the artifact once, and `e2e`
   tests those exact bytes instead of rebuilding.

**Proves:** the ruleset is live, each gate reports on its own, red gates hold a
merge (inferred from PR #1 against PR #2), and the tested artifact is the built
one.

**Does not prove** (phase 1 alone; reviews and deploys came later, see
Pending): a review ever passing, any control on the admin, five of the seven
gates ever catching anything, or a deploy.

## Where it differs from `release-gate-api`

- **Admins.** The frame enforces its rules on admins; this repository exempts
  them. The biggest real divergence, and the weakest control here.
- **Merge method.** Squash only here, merge commits there. Its history proves
  red-then-green order; this history feeds versioning. Cost: that defect
  evidence is not in this commit history.
- **Language.** TypeScript here, Python there, matching the two stacks in
  Keoni's record.
- **Evidence.** Here, run history and pull requests are the record; the frame
  publishes a CI-generated evidence site. On drift, the frame is stronger: the
  hand-written documents here did drift.
- **Tests.** Deliberately thin, because the QA evidence lives in
  `release-gate-api`.
- **Environments.** A minimal model (Local, Preview, Production), because there
  is one deploy target.

Full reasoning:
[`divergence-from-release-gate-api.md`](divergence-from-release-gate-api.md).

## Pending

Phase 2 the release is merged and has cut every release since `v0.1.0` on
2026-11-21 (UTC); the current one is on the
[Releases page](https://github.com/keonikaku/release-pipeline/releases). Its release pull request is opened with a GitHub App token, because
a release pull request opened with the default workflow token does not start
the gates on its own; the reasoning is
[`decisions/0004-a-github-app-token-for-the-release-pull-request.md`](decisions/0004-a-github-app-token-for-the-release-pull-request.md).
Phase 3 the deploy is done: slices 1 to 4 are live (a release deploys behind an approval, then is smoked). Slice 5, rollback, has been observed twice: the drill on 2026-11-23 (UTC) put `v0.1.0` back over `v0.2.0` in 11m 31s against the 15 minute target, then rolled forward; on 2026-12-08 (UTC) a release judged not ready, `v0.11.0`, was rolled back to `v0.10.0` and then fixed forward (detect time not captured, so the 15 minute target cannot be measured for it). Slice 6, proof that the live site serves the deployed build, is observed: a machine check compares every file's SHA-256 with the stored build on each deploy (first observed in runs `45290589637` and `45298078098`), and the button on the live `v0.3.0` page answered "match" (pressed by an AI agent, and by the smoke in CI). No mismatch has been seen in a real run yet. The evidence for each is in [`RELEASE.md`](RELEASE.md). Backlog, not started: phase 4 release-management
policy as code (rules pending Keoni's input), phase 5 the evidence. Known gap, not a phase: a red demonstration for the
five gates never yet seen red.
