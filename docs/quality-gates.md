# Quality gates

What has to be green before a change lands, which file implements it, who
actually enforces it, and whether it blocks a merge. Every row names a file so
the document and the pipeline can be checked against each other.

**On enforcement, plainly.** Every row below is enforced as stated, as of
2026-11-11. That was not true of an earlier version of this document, which
carried a column of `pending` rows describing a ruleset that was committed as a
file but had never been applied. The repository was made public and the ruleset
applied — it is live as ruleset `27090299`, `enforcement: active` — so the
column now says what was measured instead of what was intended.

**The one exception, stated up front rather than in a footnote.** The ruleset
grants the repository admin role an always-on bypass. For an admin, none of the
merge-blocking rows below block anything; the push or merge goes through and
GitHub records it as a bypass. This was tested, not assumed: a direct push to
`main` by the admin on 2026-11-11 succeeded and left commit `ee163c6` on `main`
without a pull request. Phase 1 itself reached `main` the same way: its pull
request could not be approved, because its author is the only account, so it
was merged by admin bypass, `gh pr merge 1 --squash --admin`, on 2026-11-12
(UTC). That bypass is recorded: the ruleset's rule-suites API (`gh api repos/keonikaku/release-pipeline/rulesets/rule-suites`), queried on 2026-11-12 (UTC), lists `20b6f10` (pull request 1's merge) and `ee163c6` (the direct-push test), each with result `bypass` and actor `keonikaku`. Everything below
should be read as "enforced against every actor except a repository admin", and
the "every other actor" half is inferred from the ruleset configuration rather
than observed, because no non-admin account exists.

---

## The gates

| Gate | File | Enforced by | Required green to merge |
|---|---|---|---|
| Lint and format | `.github/workflows/ci.yml`, job `lint` | the workflow, on every pull request and every push to `main` | yes. Observed: pull request 2 is `BLOCKED` with this check red |
| Type check | `.github/workflows/ci.yml`, job `typecheck` | the workflow | yes, by the ruleset. Never yet observed red |
| Unit tests and coverage | `.github/workflows/ci.yml`, job `test` | the workflow; the 90 percent threshold is in `vite.config.ts` | yes, by the ruleset. Never yet observed red |
| Dependency audit | `.github/workflows/ci.yml`, job `audit` | the workflow, `npm audit --audit-level=high` | yes, by the ruleset. Never yet observed red |
| Build | `.github/workflows/ci.yml`, job `build` | the workflow; uploads `dist` as the run's artifact | yes, by the ruleset. Never yet observed red |
| Browser tests against the built artifact | `.github/workflows/ci.yml`, job `e2e` | the workflow; `needs: build`, and the artifact is downloaded rather than rebuilt | yes, by the ruleset. Never yet observed red |
| Design rule: the link colour is for links only ([`docs/design-rules.md`](design-rules.md#link-colour)) | `e2e/gates.spec.ts`, spec "keeps the link colour for links on every built page", with `src/design-rules.ts` | the `e2e` job, so on every pull request, every push to `main` and every release (`release.yml` runs the same gates) | yes, as part of `e2e`. Observed failing locally on a deliberate breakage (ST-020, recorded in its pull request); not yet observed red in CI |
| Pull request title is a conventional commit | `.github/workflows/ci.yml`, job `pr-title` | the workflow, on pull requests only | yes. Observed: pull request 2 is `BLOCKED` with this check red |
| Business sign-off after the release is live (ST-068) | [`docs/business-signoff.md`](business-signoff.md) | the business analyst, by email to the product owner | no, by convention. Not yet observed on a release |
| Tech sign-off recorded on the release pull request (ST-067) | `.github/workflows/tech-signoff.yml` | the workflow, run when CI finishes green on a release-please pull request | no: it is not a required check and the ruleset is unchanged. Not yet observed on a real release pull request |
| Production smoke check by hand after the release is live (ST-069) | [`docs/production-smoke-check.md`](production-smoke-check.md) | the business analyst, or the product owner when the BA is not available | no, by convention. Not yet observed on a release |
| Pull request required, no direct push to `main` | `.github/rulesets/main.json` | GitHub, ruleset `27090299`, active | for a non-admin, yes: inferred from the ruleset configuration; not observed, because no non-admin account exists. **No** for an admin: observed bypassed, commit `ee163c6` |
| One approving review | `.github/rulesets/main.json` | GitHub, ruleset `27090299`, active | required, yes. Observed: pull request 1 still reported `reviewDecision: REVIEW_REQUIRED` when it was merged. Satisfied twice, on release pull requests: 11, authored by the release App, approved by `keonikaku`, merged as `c1e5fe3`, rule-suites result `pass` (observed); and 19, the same way, merged as `7e868e9` (observed). Never satisfied on a change pull request: pull request 1 and pull request 16 (`6074278`) were merged by admin bypass |
| Code owner review on pipeline files | `.github/CODEOWNERS` with the ruleset | GitHub, ruleset `27090299`, active | yes, by the ruleset's `require_code_owner_review`. Not independently observed, because the sole code owner is also the sole admin. Release pull request 11 changed `.release-please-manifest.json`, which `.github/CODEOWNERS` assigns to `@keonikaku`, and the owner approved it. The rule-suite reports `pull_request: pass` without itemizing code-owner review, so attributing the pass to code-owner review is inferred. No workflow or ruleset change has been through code-owner review. |
| Linear history, squash merge only | `.github/rulesets/main.json` and repository settings | GitHub, ruleset `27090299`, plus repository settings | yes. Observed: `allow_merge_commit` and `allow_rebase_merge` are both `false`, `allow_squash_merge` is `true` |
| Release impact and rollback plan stated | `.github/pull_request_template.md` | the person opening the pull request | no, by convention |
| Dependencies stay current | `.github/dependabot.yml` | Dependabot, weekly, npm and actions; version-update pull requests paused (`open-pull-requests-limit: 0`), see the file for how to resume | not applicable |

---

## What each gate is for

### `lint`: is this the house style

Biome, in one pass, checking both lint rules and formatting. One tool rather than
two means there is no argument between the linter and the formatter and no third
config file to keep them agreeing. It runs in check mode in CI, so a formatting
difference fails rather than being silently rewritten by the pipeline. A pipeline
that edits the code it is judging cannot be trusted to judge it.

### `typecheck`: does this hold together

`tsc --noEmit`, in strict mode. This is a separate job from `lint` and from
`test` on purpose. The build tool strips types without checking them, so if this
gate is folded into the build the project ships type errors. Keeping it separate
also means the pull request says "typecheck" and not "build", which is the
difference between a reviewer knowing what is wrong and a reviewer opening a log.

### `test`: does the logic do what it claims

Vitest, with coverage reported and a threshold set in `vite.config.ts` rather
than passed on the command line, so the local run and the CI run cannot disagree
about what counts as enough. The threshold failing is a test failure. A coverage
number that is reported and not enforced is decoration.

### `audit`: is anything we depend on known to be broken

`npm audit` at high severity and above. Moderate and low findings are reported in
the log but do not fail the gate, because a gate that fails on noise is a gate
people learn to ignore, and a gate people ignore is worse than no gate.

### `build`: does it produce an artifact

Vite builds, and the `dist` directory is uploaded as the run's artifact. This job
is the only place in the pipeline where a build happens.

### `e2e`: does the artifact behave

Playwright, against the artifact `build` produced. The job carries `needs: build`
and downloads that exact `dist` directory rather than running the build again.

This is the one gate worth being insistent about. If the browser suite builds its
own copy, then two builds exist: the one that was tested and the one that could
be shipped, and no evidence connects them. Downloading the artifact makes the
thing tested and the thing shipped the same bytes. The cost is one more job and
an artifact round trip. It is worth it.

The `e2e` suite also enforces the design rules in
[`docs/design-rules.md`](design-rules.md). Today that is one rule, the link
colour (ST-020): `#4fd1ff` on links and nothing else. Its spec, "keeps the
link colour for links on every built page", reads the build output for the
colour outside link selectors and reads the computed style of every
element on every built page, at rest and with hover, focus and active
forced. It finds the pages itself, so a new page is covered without
editing it. A failure lists every element or rule that used the colour and
the property it used it in. This gate is where the build is checked
before it can ship. Since ST-033 it is also `@smoke`: after a deploy or a
rollback it reads the release's stored build and the live pages, and checks
that every page still has a header and a footer with a link in each (see
`docs/design-rules.md`).

A subset of the suite is tagged `@smoke`. The same specs, filtered by tag, are
what phase 3 will run against the deployed site after a deploy. A separate smoke
suite would drift from the real one; a tag cannot.

### `pr-title`: can a version be derived from this

The pull request title has to parse as a conventional commit, because merges are
squash merges and the pull request title becomes the commit subject on `main`.
That subject is what release-please, in `.github/workflows/release.yml`, reads to
decide whether the next version is a patch, a minor or a major, and which
changelog section the change appears under, if any (`release-please-config.json`,
`changelog-sections`; hidden types such as `docs` appear under none and do not
open a release pull request on their own). So this gate is not a style preference. It is the input
to versioning, validated at the only moment it can still be corrected cheaply.

One caveat, open: "the title becomes the commit subject" holds for a pull
request with more than one commit (observed, pull request 1). For a pull request
with exactly one commit it holds only once the repository's squash commit title
setting is changed from GitHub's default, `COMMIT_OR_PR_TITLE` (observed), to
`PR_TITLE`. Until then a one-commit pull request lands with its commit subject,
which no gate checks. Status and fix: `docs/RELEASE.md`, section 4.

This job runs on pull requests only. On a push to `main` there is no title to
check, and a job that cannot apply should be absent rather than green.

---

## The release path: checks that run when a release is cut

These are not pull request gates and are not in the ruleset. They run in
`.github/workflows/release.yml`: the credential check on every push to `main`,
the other three only on the push that merging a release pull request causes.
Together they decide whether a draft release is published.
They first ran for real on 2026-11-21 (UTC), when release pull request 6 was
merged and `v0.1.0` was cut (`Release` run `44881812501`). The credential
check runs on every push to `main`, and passed in 15 `Release` runs
(`gh run list --workflow release.yml`, latest attempt of each, counted
2026-11-24; the one other run is the scratch failure below). The other three run only when a release is cut, and each has been seen
passing three times (runs `44881812501`, `45272659038` and `45298078098`). Apart from the credential check, none has been seen refusing.

| Check | File | What it refuses | Status |
|---|---|---|---|
| Release credential present | `release.yml`, job `release-please`, first step | to run at all without `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY`, rather than fall back to the default token | observed failing as designed, scratch run `43182248297`, 2026-11-12. Observed passing on four attempts across three runs on `main`, 2026-11-21: `44880301485` (both attempts), `44881640213`, `44881812501` |
| Tagged commit is the built commit | `release.yml`, job `release-please`, last step | to build a different commit from the one release-please tagged | observed passing three times, run `44881812501`: `v0.1.0` tagged at `68ac3f9`, the commit built. Run `45272659038` passed it again for `v0.2.0` at `c1e5fe3`, and run `45298078098` for `v0.3.0` at `7e868e9`. Refusal not yet observed |
| The full gate set on the tagged commit | `release.yml`, job `verify`, calling `ci.yml` | to publish a release whose exact commit has not passed `lint`, `typecheck`, `test`, `audit`, `build` and `e2e`. `pr-title` reports skipped there, because a push has no title | observed passing three times (the third, run `45298078098` on `7e868e9`), run `44881812501`: six gates passed on `68ac3f9`, `pr-title` skipped. Run `45272659038` passed it again for `v0.2.0` at `c1e5fe3`. Refusal not yet observed |
| The build names the release | `release.yml`, job `publish` | to attach a `dist` whose `build-info.json` has a different version or commit from the tag, or `dirty: true` | observed passing three times, run `44881812501`: version `0.1.0`, commit `68ac3f9`, `dirty: false`. Run `45272659038` passed it again for `v0.2.0` at `c1e5fe3`, and run `45298078098` for `v0.3.0` at `7e868e9`. Refusal not yet observed |

The release is created as a draft and published only after all four, so a
failure leaves a draft that only people with write access can see, not a public
release with nothing attached.

---

## Three small decisions that are easy to get wrong

**Dependabot's titles have to pass `pr-title` too.** `.github/dependabot.yml`
sets commit message prefixes of `chore(deps)`, `chore(deps-dev)` and `ci`, so
every pull request Dependabot opens has a conventional commit title. Without
that, a whole class of pull requests would open with a failing check, and a
check that is permanently red on a class of pull requests is a check people
learn to scroll past.

**One place decides the Node version.** `.nvmrc` holds it, and the workflow
reads it with `node-version-file`. A version in the workflow and a different one
on a laptop is the usual reason a gate behaves differently in the two places,
which is the one thing a gate must never do.

**The formatter does not touch prose.** Markdown is excluded from Biome in
`biome.json`. Reflowing a runbook produces a diff full of moved line breaks and
a reviewer who stops reading diffs in `docs/`. Code is formatted by a tool;
sentences are written by a person.

**The formatter does not touch the manifest release-please writes.**
`.release-please-manifest.json` is also excluded in `biome.json`. release-please
keeps whatever indentation the file already has: its manifest updater
(`src/updaters/release-please-manifest.ts`) calls `jsonStringify(parsed,
content)`, which passes `detectIndent(content.trim()).indent` to
`JSON.stringify` (`src/util/json-stringify.ts`; read at tag v17.6.0). The seed
manifest on `main` is `{}`, which has no indentation, so the result is compact
with no spaces, `{".":"0.1.0"}`, and Biome's formatter wants
`{ ".": "0.1.0" }`. Observed once, on the first release pull request, 6: every
gate passed except `lint`, which failed on that one file. An indented manifest
passes the Biome configuration as it was before this exclusion (checked
locally), so the missing indentation is what fails.

Two parts of the reasoning were inferred; the first is now observed twice. First, that later
release pull requests stay compact (observed since, twice: release pull request 11's diff writes the one-line `{".":"0.2.0"}`, and pull request 19's `{".":"0.3.0"}`; `lint` passing there shows nothing about it, because `biome.json` excludes that file): once 0.1.0 merges, `main` holds the compact
file, and release-please keeps its lack of indentation. Second, that no one
edits the file by hand: release-please owns it. If both hold, checking its
format catches nothing and would fail each release pull request, and every run
on `main` after a release merges. The exclusion names that one file at the
repository root, so every other JSON file Biome processes is still checked,
including a file with the same name in a subdirectory.

The other files a release pull request changes need nothing. `CHANGELOG.md` is
Markdown, already excluded. `package-lock.json` Biome never processes: it
reports it as protected, a file handled by another tool. `package.json` keeps its
format when release-please changes the version, so it passes as it is. All three
were checked with the files from pull request 6.

The reason sits here rather than in `biome.json` because Biome rejects comments
in that file (observed: a parse error at the comment).

---

## How a failure is meant to read

The quality jobs run as a matrix with `fail-fast: false`. A change with a lint
error and a failing test is told both in one run instead of being told one, fixed,
pushed, and then told the other.

Each gate is its own job, so each appears as its own named check. The required
checks listed in `.github/rulesets/main.json` are these job names exactly. If a
job is renamed and the ruleset is not updated, GitHub waits forever for a check
that will never report, and the pull request is blocked by a name mismatch rather
than by a quality problem. That is the usual way this setup breaks, so the names
in the ruleset are copied from an actual run rather than typed from memory.

Verified after the ruleset was applied: the run on pull request 1 reports
`lint`, `typecheck`, `test`, `audit`, `build`, `e2e`, `pr-title`, and all seven
show green rather than pending. A stale name shows up as a check stuck waiting,
so "all seven green" is the evidence that none of the seven names are stale.

---

## Known gap: five of these seven gates have never been seen red

Two gates have been demonstrated catching something: `lint` and `pr-title`, both
on pull request 2, which exists for that purpose. The other five —
`typecheck`, `test`, `audit`, `build`, `e2e` — are required by the ruleset and
are believed to fail on a real defect, but that has not been shown.

This is recorded rather than quietly left out, for the same reason the admin
bypass is. A gate that has never failed is a gate whose failure path is
untested, and the failure path is the only part of a gate that does any work. A
plausible-looking required check that passes on a broken input is a common and
entirely invisible pipeline defect.

Not being fixed now, on purpose: a per-gate red demonstration is a known gap,
not a phase, with five more deliberately broken branches behind it, and claiming it here
before doing it would be the same error this document was just corrected for.

---

## The documented response when `main` goes red

**Revert first, fix forward.** The squash commit is reverted so `main` returns to
a shippable state, then the fix goes through on its own branch with its own gates.
This is a release management instinct rather than an engineering one, and it is
written down here so the response under pressure is a procedure rather than a
judgement call.

What is deliberately not on the list: pushing the fix straight to `main` because
the pipeline is in the way. The gates exist for the moment they are inconvenient.
