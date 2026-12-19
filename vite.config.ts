/// <reference types="vitest/config" />
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { REPO } from "./src/evidence";
import { lastSprintItems, parseItem, releasesByItem } from "./src/items";
import { parseChangelog } from "./src/main";
import { readReleases } from "./src/release-list";
import { readReleaseReviews } from "./src/release-reviews";

/*
 * REQ-4.2: what is deployed can be traced back to the commit it was built from.
 *
 * Every build writes `build-info.json` next to `index.html`, naming the version,
 * the commit and, in CI, the run that produced it. The release workflow refuses
 * to attach a build whose file disagrees with the tag it is being attached to,
 * and the @smoke spec reads the same file, so phase 3 can ask a deployed site
 * what it is rather than assuming.
 *
 * It fails the build rather than writing "unknown" when git is unavailable. A
 * build that cannot say what it was built from is the exact thing this exists
 * to prevent, and an artifact with a placeholder in it looks traceable and is
 * not.
 */
function git(...args: string[]): string {
	return execFileSync("git", args, { encoding: "utf8" }).trim();
}

/* The version and commit, read once, so the page's own copy (`__BUILD__`,
   phase 3 slice 6, the manual live check) and build-info.json cannot name
   different builds. */
const version = (
	JSON.parse(readFileSync("package.json", "utf8")) as { version: string }
).version;
const commit = git("rev-parse", "HEAD");

/* The release list on the detail page (`__RELEASES__`), parsed from
   CHANGELOG.md at build time so it is generated, never typed. Zero parsed
   releases fails the build: a changelog the parser no longer understands
   would otherwise ship a page that quietly says nothing was ever released. */
const releases = parseChangelog(readFileSync("CHANGELOG.md", "utf8"));
if (releases.length === 0) {
	throw new Error(
		"CHANGELOG.md parsed to zero releases; refusing to build a page with an empty release list",
	);
}

/* The bug and story records (`__ITEMS__`, ST-106): every file in items/ is
   checked, and only the last released sprint's are built in. ITEMS_PREVIEW=1
   shows unreleased ones too, to read their wording before they ship. */
const items = (existsSync("items") ? readdirSync("items") : [])
	.filter((name) => name.endsWith(".json"))
	.map((name) => parseItem(name, readFileSync(`items/${name}`, "utf8")));
const released = releasesByItem(readFileSync("CHANGELOG.md", "utf8"));
if (process.env.ITEMS_PREVIEW === "1") {
	for (const { id } of items) {
		released.set(id, released.get(id) ?? "not yet released");
	}
}
const shipped = lastSprintItems(items, released);

/* The release pull requests' review record (`__RELEASE_REVIEWS__`, ST-053),
   read from the GitHub API on every build so the page's counts are the
   repository's, not a sentence typed once and left to go stale. Build only:
   a dev server and the unit tests get null, and the page leaves the entry
   out. A build that cannot read it fails rather than ship without it. The
   token is GITHUB_TOKEN or GH_TOKEN, as CI sets one, or else the signed-in
   gh CLI's, for a local build. */
function apiToken(): string {
	const { GITHUB_TOKEN, GH_TOKEN } = process.env;
	const token = GITHUB_TOKEN || GH_TOKEN;
	if (token) {
		return token;
	}
	try {
		return execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim();
	} catch {
		throw new Error(
			"no GitHub token to read the release pull requests' reviews with: set GITHUB_TOKEN or GH_TOKEN, or sign in to the gh CLI",
		);
	}
}

function releaseReviews(): Plugin {
	return {
		name: "release-reviews",
		apply: "build",
		async config() {
			const reviews = await readReleaseReviews(REPO, apiToken(), fetch);
			const list = await readReleases(REPO, apiToken(), fetch, version);
			return {
				define: {
					__RELEASE_REVIEWS__: JSON.stringify(reviews),
					__RELEASE_LIST__: JSON.stringify(list),
				},
			};
		},
	};
}

function buildInfo(): Plugin {
	return {
		name: "build-info",
		apply: "build",
		generateBundle() {
			const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } =
				process.env;
			const info = {
				version,
				commit,
				/* Uncommitted changes mean the commit above is not the whole story.
				   Recorded rather than refused, so a local build still works; the
				   release workflow refuses to ship one where this is true. */
				dirty: git("status", "--porcelain").length > 0,
				run:
					GITHUB_SERVER_URL && GITHUB_REPOSITORY && GITHUB_RUN_ID
						? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
						: null,
			};
			this.emitFile({
				type: "asset",
				fileName: "build-info.json",
				source: `${JSON.stringify(info, null, 2)}\n`,
			});
		},
	};
}

export default defineConfig({
	/* Relative, so the built output runs from a domain root or from a subpath
	   without being rebuilt. Phase 3 picks a deploy target; nothing here assumes
	   which, and in particular nothing assumes the portfolio site. See
	   docs/decisions/0001-a-separate-repository-and-a-trivial-application.md */
	base: "./",

	plugins: [releaseReviews(), buildInfo()],

	/* The page's own build, for the manual live check. Only the version and
	   the commit: enough to compare with what the server says now. And the
	   release list, from the same checkout's CHANGELOG.md. The footer
	   (ST-010, ST-036) reads the same version as its build indicator. */
	define: {
		__BUILD__: JSON.stringify({ version, commit }),
		__RELEASES__: JSON.stringify(releases),
		__ITEMS__: JSON.stringify(shipped),
		/* Replaced in a build by the release-reviews plugin above. */
		__RELEASE_REVIEWS__: "null",
		__RELEASE_LIST__: "null",
	},

	build: {
		outDir: "dist",
		/* The e2e gate downloads this directory from the build job's artifact.
		   Source maps are in it so a browser failure in CI points at a line of
		   source rather than at a column of bundled output. */
		sourcemap: true,
		/* Six pages (and the three templates): the landing page and the detail page (ST-001), the
		   flowchart page (ST-023), the deployment rules page (ST-025) and
		   the team and workflow pages (Sprint 8). Each is listed, because Vite builds
		   only index.html unless told otherwise. index.html keeps the
		   landing marker deploy.yml reads. */
		rolldownOptions: {
			input: {
				index: "index.html",
				detail: "detail.html",
				flowchart: "flowchart.html",
				"deployment-rules": "deployment-rules.html",
				team: "team.html",
				workflow: "workflow.html",
				onboarding: "onboarding.html",
				releases: "releases.html",
				item: "item.html",
				/* Sprint 2: the bug, story and epic templates, served so the
				   onboarding page can link them. The intake form is not
				   listed: it stays on file, not linked from the site. */
				"bug-template": "docs/intake/bug-template.html",
				"story-template": "docs/intake/story-template.html",
				"epic-template": "docs/intake/epic-template.html",
				"field-guide": "docs/intake/field-guide.html",
				/* ST-096: one filled-in example per template. */
				"example-bug": "docs/intake/example-bug.html",
				"example-story": "docs/intake/example-story.html",
				"example-epic": "docs/intake/example-epic.html",
			},
		},
	},

	/* Host and port are pinned here rather than passed on the command line, so
	   the browser gate and the preview script cannot disagree about the address.
	   The host is explicit because "localhost" resolves to IPv6 on some machines
	   and IPv4 on others, and a suite that cannot reach its own server is the
	   least interesting way for a pipeline to go red. `strictPort` makes a busy
	   port a failure rather than a silent move to a different one. */
	preview: {
		host: "127.0.0.1",
		port: 4173,
		strictPort: true,
	},

	test: {
		/* jsdom rather than node: the unit gate renders the component and asserts
		   on the result, which is worth more than testing the counting function
		   alone and keeps the coverage number honest. */
		environment: "jsdom",
		include: ["tests/**/*.test.ts"],

		coverage: {
			provider: "v8",
			reporter: ["text", "lcov"],
			include: ["src/**/*.ts"],

			/* The threshold lives here and not on the command line, so the local
			   run and the CI run cannot disagree about what counts as enough.
			   Below it, the `test` gate fails. A coverage number that is reported
			   and not enforced is decoration. */
			thresholds: {
				statements: 90,
				branches: 90,
				functions: 90,
				lines: 90,
			},
		},
	},
});
