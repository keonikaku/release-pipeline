/**
 * The whole application, small on purpose (this file and evidence.ts): see
 * docs/decisions/0001-a-separate-repository-and-a-trivial-application.md
 *
 * It renders three pages: the landing page and the detail page (ST-001)
 * and, since ST-023, the release flowchart on a page of its own. All three
 * share the header (ST-018: Home, QA, Flowchart and LinkedIn) and the
 * footer (ST-010: the links, the version and the build). The landing page
 * is the short version: the title and the intro (ST-003: the lead and the
 * byline). The flowchart page has the release flow drawn as an ISO 5807
 * flowchart (ST-009, corrected by ST-022), which was on the landing page
 * until ST-023 moved it. The detail page has
 * the release flow, the gate set this repository's own pull requests have to
 * pass, the rollbacks, the proof, the releases, the limits and, last, the
 * live check. The gate data below is the single source of truth for what the
 * page claims about gates, so if a gate is added to the pipeline and not to
 * this list, the page is wrong and the unit test for `summarise` is the thing
 * that notices the count changed. Hand-written claims live in evidence.ts,
 * and nowhere else.
 */

import {
	EVIDENCE,
	type Evidence,
	type EvidenceLink,
	type EvidenceSection,
	evidenceFor,
	fileUrl,
	REPO,
	releaseUrl,
} from "./evidence";

/** When a gate runs. `pull-request` gates have nothing to check on a push. */
export type GateTrigger = "every-run" | "pull-request";

export interface Gate {
	/** The CI job name. This is also the required status check name. */
	readonly id: string;
	readonly tool: string;
	readonly question: string;
	readonly trigger: GateTrigger;
	/** False means it reports but does not stop a merge. */
	readonly blocking: boolean;
}

export const GATES: readonly Gate[] = [
	{
		id: "lint",
		tool: "Biome",
		question: "Is this the house style?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "typecheck",
		tool: "TypeScript",
		question: "Does it hold together?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "test",
		tool: "Vitest",
		question: "Does the logic do what it claims?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "audit",
		tool: "npm audit",
		question: "Is anything we depend on known to be broken?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "build",
		tool: "Vite",
		question: "Does it produce an artifact?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "e2e",
		tool: "Playwright",
		question: "Does that artifact behave in a browser?",
		trigger: "every-run",
		blocking: true,
	},
	{
		id: "pr-title",
		tool: "Conventional commits",
		question: "Can a version be derived from this change?",
		trigger: "pull-request",
		blocking: true,
	},
];

export interface GateSummary {
	readonly total: number;
	readonly blocking: number;
	readonly advisory: number;
	readonly pullRequestOnly: number;
}

/**
 * Counts the gate set. Pure, so it is the thing the unit gate tests, and the
 * reason the page cannot quietly disagree with itself about how many gates
 * there are.
 */
export function summarise(gates: readonly Gate[]): GateSummary {
	const blocking = gates.filter((gate) => gate.blocking).length;
	return {
		total: gates.length,
		blocking,
		advisory: gates.length - blocking,
		pullRequestOnly: gates.filter((gate) => gate.trigger === "pull-request")
			.length,
	};
}

/** The sentence under the heading. Derived, never typed in by hand. */
export function summaryLine(summary: GateSummary): string {
	const checks = summary.total === 1 ? "check" : "checks";
	return `${summary.total} ${checks} on every pull request, ${summary.blocking} of them blocking.`;
}

/*
 * The manual live check (phase 3, slice 6). The page carries the version and
 * commit it was built from, fixed at build time, and a button that asks the
 * server for build-info.json now. If the two disagree, the page in front of
 * the reader is not the build the server is now serving: a cached copy, or a
 * newer deploy since the page loaded. The machine check of the same question
 * is scripts/verify-live-bytes.sh, which compares every file's bytes.
 */

/** A build as build-info.json names it, reduced to what identifies it. */
export interface BuildId {
	readonly version: string;
	readonly commit: string;
}

export type LiveComparison =
	| { readonly kind: "match"; readonly server: BuildId }
	| { readonly kind: "mismatch"; readonly server: BuildId }
	| { readonly kind: "unreadable"; readonly reason: string };

/** What the page needs to run the check. Passed in, so the unit gate can
    supply a build and a fake server instead of a network. */
export interface LiveCheck {
	readonly build: BuildId;
	readonly read: () => Promise<unknown>;
}

function isBuildId(value: unknown): value is BuildId {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const { version, commit } = value as Record<string, unknown>;
	return typeof version === "string" && typeof commit === "string";
}

/** Compares the page's own build with what the server says. Pure. */
export function compareBuild(page: BuildId, server: unknown): LiveComparison {
	if (!isBuildId(server)) {
		return {
			kind: "unreadable",
			reason:
				"the server's build-info.json does not name a version and a commit",
		};
	}
	const same = server.version === page.version && server.commit === page.commit;
	return {
		kind: same ? "match" : "mismatch",
		server: { version: server.version, commit: server.commit },
	};
}

export function builtFromLine(page: BuildId): string {
	return `This page was built from ${page.version} at ${page.commit}.`;
}

/** The sentence the reader sees after pressing the button. */
export function comparisonLine(page: BuildId, result: LiveComparison): string {
	const built = `This page was built from ${page.version} at ${page.commit}`;
	switch (result.kind) {
		case "match":
			return `${built}; the server now says ${result.server.version} at ${result.server.commit}: match.`;
		case "mismatch":
			return `${built}; the server now says ${result.server.version} at ${result.server.commit}: MISMATCH. This page is not the build the server is serving now.`;
		case "unreadable":
			return `${built}; the server could not be read: ${result.reason}.`;
	}
}

/** Asks the server, never the browser's cache, which build it serves now.
    cache: "no-store" keeps the browser's own cache out of it; it does not
    get past a CDN in front of the server, and is not meant to: what the CDN
    serves is what every visitor gets. */
export async function readServerBuild(
	fetcher: typeof fetch,
	url = "build-info.json",
): Promise<unknown> {
	const response = await fetcher(url, { cache: "no-store" });
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}`);
	}
	return response.json();
}

export async function checkLive(check: LiveCheck): Promise<LiveComparison> {
	try {
		return compareBuild(check.build, await check.read());
	} catch (error) {
		return {
			kind: "unreadable",
			reason: error instanceof Error ? error.message : String(error),
		};
	}
}

/*
 * The release list, generated at build time from CHANGELOG.md by
 * vite.config.ts and handed to the page as `__RELEASES__`. Never typed in.
 */

export interface Release {
	readonly version: string;
	/** YYYY-MM-DD, as release-please wrote it. */
	readonly date: string;
	/** The first Features entry, or the first entry of any kind if the
	    release has no Features section (a fix-only patch release). */
	readonly summary: string;
}

/* "## [0.3.0](compare link) (2026-11-24)" and, for a first release,
   "## 0.1.0 (2026-11-21)". */
const RELEASE_HEADING =
	/^## \[?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?(?:\([^)]*\))? \((\d{4}-\d{2}-\d{2})\)\s*$/;
const SECTION_HEADING = /^### (.+?)\s*$/;
const ENTRY = /^\* (.+)$/;

/** "text ([#21](...)) ([49c01fc](...))" to "Text". Drops the issue and
    commit references release-please appends, keeps the words. */
function entryText(raw: string): string {
	const text = raw
		.replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, "")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.trim();
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Pure, so the unit gate tests it and the build calls it. */
export function parseChangelog(markdown: string): Release[] {
	const releases: Release[] = [];
	let current: { version: string; date: string } | undefined;
	let section = "";
	let feature: string | undefined;
	let first: string | undefined;

	const close = () => {
		if (current) {
			releases.push({ ...current, summary: feature ?? first ?? "" });
		}
	};

	for (const line of markdown.split(/\r?\n/)) {
		const heading = RELEASE_HEADING.exec(line);
		if (heading) {
			close();
			current = { version: heading[1] ?? "", date: heading[2] ?? "" };
			section = "";
			feature = undefined;
			first = undefined;
			continue;
		}
		const sub = SECTION_HEADING.exec(line);
		if (sub) {
			section = sub[1] ?? "";
			continue;
		}
		const entry = ENTRY.exec(line);
		if (entry && current) {
			const text = entryText(entry[1] ?? "");
			first ??= text;
			if (section === "Features") {
				feature ??= text;
			}
		}
	}
	close();
	return releases;
}

export function releaseCountLine(count: number): string {
	return `${count} ${count === 1 ? "release" : "releases"}, newest first.`;
}

/*
 * The page's words that are not evidence. Exported so the specs can assert
 * on the same strings the page renders, rather than a second copy of them.
 */

/* ST-050: the title and the two paragraphs of the lead, Keoni's words,
   verbatim. The second paragraph links its words "release workflow"
   (LEAD_LINK, below) to the flowchart page; the string here is the
   paragraph's full text, link words included, as a reader sees it. */
export const TITLE = "This is an ongoing release-management project.";
export const LEAD: readonly [string, string] = [
	"I built a team of AI agents to plan, build, and ship this site, and I lead it as I would a human Scrum team. Every sprint opens with planning, where I set the goal and the scope. The agents then take on stories within their defined roles, and I review what ships at the close of each sprint. Four sprints are complete, and the fifth is in planning now.",
	"On top of that sprint rhythm, I run the release management. I designed a set of rules and gates that copy a real release cycle: work is scoped in sprint planning, automated CI checks validate each change before it merges, and a written release policy sets when changes should go out. The final gate is mine. Every production deploy now waits for my go/no-go approval, and production here means you. The page you're reading made it through each of those gates. The full process, drawn from ITIL 4, lives in our release workflow, and I tighten it as the project grows.",
];
export const BYLINE =
	"Release manager and product owner: Keoni Kakugawa. Built by an AI agent team under his direction.";

/** The detail page's h2s, in page order. The landing page has none. */
export const SECTIONS = [
	"The flow",
	"The gate set",
	"Rollbacks",
	"Proof you can click",
	"Releases",
	"Honest limits",
	"Now live",
] as const;

/* The pages and the links between them. Relative, like everything else
   the page fetches or links to on its own site, so each works from a domain
   root or from the project subpath. "./" rather than "index.html" so the
   way back lands on the address a reader would share. */
export const DETAIL_HREF = "detail.html";
export const LANDING_HREF = "./";
export const DETAIL_TITLE = "The detail";
/* The flowchart's own page (ST-023), next to the detail page. */
export const FLOWCHART_HREF = "flowchart.html";
export const FLOWCHART_TITLE = "The release flowchart";
/* The lead's one link (ST-050): its words "release workflow", in the
   second paragraph, to the flowchart page. A body-content link, so it
   keeps the link colour and the underline (docs/design-rules.md). */
export const LEAD_LINK = {
	id: "lead-workflow-link",
	text: "release workflow",
	href: FLOWCHART_HREF,
} as const;
/* The footer's way between the pages (ST-010): to the detail page on the
   landing page, back to the landing page on the detail page. */
export const DETAIL_LINK_TEXT = "The detail";
export const LANDING_LINK_TEXT = "Back to summary";

/* The footer's other links (ST-010, moved there from ST-003's intro), each
   to the real thing on GitHub. Absolute, unlike the two above: none of them
   is on this site. */
export const FOOTER_LINKS: readonly (EvidenceLink & {
	readonly id: string;
})[] = [
	{ id: "repo-link", text: "GitHub repository", href: REPO },
	{
		id: "release-doc-link",
		text: "Release runbook",
		href: fileUrl("docs/RELEASE.md"),
	},
	{ id: "releases-link", text: "Releases", href: `${REPO}/releases` },
];

/* The flowchart page's footer link (ST-036): its permanent nav home now
   that ST-032 dropped it from the header. Kept out of FOOTER_LINKS, like
   DEPLOYMENT_RULES_LINK below, so the specs can tell a build without it
   (v0.13.1 and earlier) from one with it. */
export const FLOWCHART_LINK = {
	id: "flowchart-link",
	text: FLOWCHART_TITLE,
	href: FLOWCHART_HREF,
} as const;

/* The footer's owner line (moved up from below, ST-032: the header's name
   link needs it too). The repository is MIT licensed, so the copyright
   line is the year and the name, and nothing more. */
export const OWNER = "Keoni Kakugawa";

/* The site header (ST-032): a name link to the portfolio site at the left
   edge, then LinkedIn, Contact, QA and RM, in that order, at the right
   edge. The same four nav links appear on the portfolio site's own header
   (a separate repository), and since ST-043 they look the same here: muted
   grey (--muted, #8b9bb0), white (--txt) on hover, not underlined. The
   name link stays the site's link colour, underlined and bold. The header
   is app chrome, out of the link colour rule's scope (ST-038,
   docs/design-rules.md), so the grey needs no exception to it. Flowchart is dropped from the header for good
   (ST-032): it has no nav entry until a footer story gives it one
   (Sprint 3), and until then it is reachable only by a direct link.
   RM points at this site's own address, keonikaku.github.io/rm/ since
   ST-040 renamed the repository from release-pipeline to rm. The old
   /release-pipeline/ address is not redirected (Keoni's call). Same tab:
   no target attribute, except Contact's mailto. */
export const PORTFOLIO_URL = "https://keonikaku.github.io/";
export const QA_URL = "https://keonikaku.github.io/qa/";
export const RM_URL = "https://keonikaku.github.io/rm/";
export const CONTACT_MAILTO = "mailto:keonikaku@gmail.com";
export const HEADER_NAME_LINK: EvidenceLink & { readonly id: string } = {
	id: "header-name-link",
	text: OWNER,
	href: PORTFOLIO_URL,
};
export const HEADER_LINKS: readonly (EvidenceLink & {
	readonly id: string;
})[] = [
	{
		id: "header-linkedin-link",
		text: "LinkedIn",
		href: "https://www.linkedin.com/in/keonikaku",
	},
	{ id: "header-contact-link", text: "Contact", href: CONTACT_MAILTO },
	{ id: "header-qa-link", text: "QA", href: QA_URL },
	{ id: "header-rm-link", text: "RM", href: RM_URL },
];
/* The header's navigation name. The footer's is "Site"; a screen reader
   lists both landmarks, so the two names must differ. */
export const HEADER_NAV_LABEL = "Primary";

/** What the footer says about the build (ST-036): the version and the short
    commit, set at build time by vite.config.ts, never typed, the same ones
    build-info.json names. */
export interface FooterBuild {
	readonly version: string;
	readonly commit: string;
}

export type PageName = "landing" | "detail" | "flowchart" | "deployment-rules";

/*
 * The deployment rules page (ST-025): the rules this release process works
 * to, and the status of each. Gate 1 is written and not enforced yet;
 * nothing on any page may say or imply that a deploy is stopped by the time
 * of day today. The status words are exact, and "enforced" appears nowhere
 * on the site but in RULE_STATUS (tests/main.test.ts checks both).
 */
export const DEPLOYMENT_RULES_HREF = "deployment-rules.html";
export const DEPLOYMENT_RULES_TITLE = "Deployment rules";
/* Linked from every page's footer, after the footer's other links. Kept
   out of FOOTER_LINKS so the specs can tell a build without the page
   (v0.12.0 and earlier) from one with it. */
export const DEPLOYMENT_RULES_LINK = {
	id: "deployment-rules-link",
	text: DEPLOYMENT_RULES_TITLE,
	href: DEPLOYMENT_RULES_HREF,
} as const;

export const RULE_STATUS = "Rule written, not enforced yet";
export const PLANNED_STATUS = "Planned, not built";
export const BACKLOG_STATUS = "Not started / backlog";

export const RULES_INTRO =
	"The rules this release process works to, and the status of each. Today nothing stops a deploy because of the time of day.";

export const GATE_ONE_TITLE = "Gate 1: no deploy during US business hours";

/** Gate 1, row by row, as the page states it. */
export const GATE_ONE_ROWS: readonly (readonly [string, string])[] = [
	[
		"Rule",
		"No release to production 10:00 to 16:00 US Eastern, Monday to Friday except US holidays. US holidays are open, like weekends. 10:00 counts as inside the window, 16:00 as outside.",
	],
	[
		"Status",
		`${RULE_STATUS}. A time check is planned to come with the email sign-off below.`,
	],
	["Production", "The live sites an end user reads on keonikaku.github.io."],
	[
		"Where it applies: RM site",
		`keonikaku.github.io/rm/ (this repository). ${RULE_STATUS}. It deploys through a workflow with an approval, so a time check can be added there later.`,
	],
	[
		"Where it applies: QA site",
		"keonikaku.github.io/ (repository keonikaku.github.io). Rule written; not gated, and no time check can be added to it today: it publishes straight from a branch on every push, with no workflow and no approval. A planned split makes it a QA site next to this RM site; extending the rule follows that split.",
	],
	[
		"Why",
		"Peak traffic. Do not risk downtime or change what hiring managers are reading.",
	],
	[
		"What it covers",
		"Changing the live site (the deploy). Merging to main stays open at any time.",
	],
	[
		"Rollback",
		"Allowed inside the window: it puts back a build that was already live.",
	],
	[
		"Hawaii time",
		"05:00-11:00 HST in winter, 04:00-10:00 HST in summer. The times move because the rule follows the US Eastern clock, the hiring managers' hours, and Hawaii does not change its clocks.",
	],
	[
		"A release ready inside the window",
		"Under the rule it waits until 16:00, or goes earlier with the email sign-off once that exists.",
	],
	[
		"Exception: email sign-off",
		`${PLANNED_STATUS}. Keoni's email sign-off. The request will name what is deploying, why it must go in business hours, a short summary of the tickets and the rollback plan; he will reply to sign off.`,
	],
];

/** Every gate the page lists, with its status and one line. */
export const RULES_GATES: readonly {
	readonly name: string;
	readonly status: string;
	readonly line: string;
}[] = [
	{
		name: "Gate 1: no deploy during US business hours",
		status: RULE_STATUS,
		line: "The rule above.",
	},
	{
		name: "Exception: email sign-off",
		status: PLANNED_STATUS,
		line: "What the request will contain is in the rule above.",
	},
	{
		name: "Freeze window",
		status: BACKLOG_STATUS,
		line: "Set dates when no release goes out.",
	},
	{
		name: "Release-blocking bugs",
		status: BACKLOG_STATUS,
		line: "An open bug marked release-blocking would stop its release. The bug form has a Release-blocking field; nothing reads it yet.",
	},
	{
		name: "Release scope",
		status: BACKLOG_STATUS,
		line: "A release would ship only the changes agreed for it.",
	},
	{
		name: "Deploy window",
		status: BACKLOG_STATUS,
		line: "Deploys would go out at set, planned times.",
	},
	{
		name: "Rollback ready",
		status: BACKLOG_STATUS,
		line: "A release would need its way back ready before it deploys. Every release's notes already carry a rollback block.",
	},
];

/* The single-account limit, always shown, in plain text. */
export const RULES_LIMIT =
	"One account runs this pipeline. A gate can stop a deploy; it is not a second person's sign-off.";
export const RULES_LIMIT_LINK = {
	text: "Honest limits",
	href: `${DETAIL_HREF}#limits`,
} as const;

/** "v0.6.0" for "0.6.0". */
export function versionLabel(version: string): string {
	return `v${version}`;
}

/** The first seven characters of the commit, as git abbreviates it. */
export function shortCommit(commit: string): string {
	return commit.slice(0, 7);
}

export const FREEZE_LINE =
	"Freeze window: planned - rules being written by the release manager.";

const FLOW: readonly (readonly [string, string])[] = [
	[
		"Change",
		"A pull request carries one change and states its release impact and rollback plan.",
	],
	[
		"Gates",
		"The gate set below runs on the pull request. A red gate stops the merge for everyone but the admin; see Honest limits.",
	],
	[
		"Release",
		"Merged changes become a version and a changelog entry, and the build that passed the gates is stored on the GitHub release.",
	],
	[
		"Human approval",
		"Merging the release pull request is the decision to release, and the deploy then waits for a person to approve it.",
	],
	[
		"Deploy and live check",
		"The stored build, not a rebuild, goes to GitHub Pages. Smoke checks and a byte-for-byte comparison then run against the live site.",
	],
	[
		"Backout record",
		"Every deploy run writes what replaced what, who approved it, the smoke result and how long it took.",
	],
];

/** The flow's step names, in order: the detail page's flow section. The
    landing page drew these as a six-step list (ST-004) until ST-009 replaced
    it with the flowchart below. */
export const FLOW_STEPS: readonly string[] = FLOW.map(([step]) => step);
/* The diagram's way to the full text: the flow section's h2 on the detail
   page, whose id is "flow". */
export const FLOW_DETAIL_HREF = `${DETAIL_HREF}#flow`;
export const FLOW_DETAIL_LINK_TEXT = "Read each step in full";

/*
 * The release flowchart (ST-009, corrected by ST-022), drawn with ISO 5807
 * symbols: a rounded terminator for the start and each end, a rectangle for
 * a process step, a diamond for a decision with a Yes and a No exit, a
 * trapezoid for a manual step, and flow lines with arrowheads. No connector
 * circles: a loop back to the start is drawn as one thin line up the right
 * side, in a gutter of its own. No flow line is dashed.
 *
 * ST-022: only what the pipeline does today, each node traced to the
 * workflow, the ruleset or docs/RELEASE.md line it comes from (listed in
 * the story and its pull request). Work that goes back goes where it really
 * goes: a fix to the same pull request, an unmerged release pull request
 * back to itself, and a fix after failed release checks or a rollback back
 * to the start, as a new change. A rollback after failed live checks, or
 * when the release manager does not keep a live release, is shown on its
 * success path only. The admin's way past the merge rules is a line of text
 * under the chart (FLOW_BYPASS), not a box.
 *
 * The nodes are listed in reading order, which is the order a screen reader
 * reads them: the main path, each No branch right after the decision it
 * leaves. Where a node goes is in the data (next, or yes and no), so the
 * page can say it in words; where it is drawn (column and row) is separate,
 * so the drawing can change without changing what is read.
 */
export type FlowShape = "terminator" | "process" | "decision" | "manual";

export interface FlowNode {
	readonly id: string;
	readonly shape: FlowShape;
	readonly label: string;
	/** The main path down the left, or a branch beside it on the right. */
	readonly column: "main" | "side";
	readonly row: number;
	/** Where a terminator, process or manual step goes. None for an end. */
	readonly next?: string;
	/** A decision's two exits. */
	readonly yes?: string;
	readonly no?: string;
}

export const FLOWCHART: readonly FlowNode[] = [
	{
		id: "start",
		shape: "terminator",
		label: "Start: change ready",
		column: "main",
		row: 1,
		next: "pull-request",
	},
	{
		id: "pull-request",
		shape: "process",
		label: "Pull request",
		column: "main",
		row: 2,
		next: "checks",
	},
	{
		id: "checks",
		shape: "decision",
		label: "Checks pass?",
		column: "main",
		row: 3,
		yes: "merge",
		no: "fix",
	},
	{
		id: "fix",
		shape: "process",
		label: "Back to author to fix",
		column: "side",
		row: 2,
		next: "pull-request",
	},
	{
		id: "merge",
		shape: "process",
		label: "Merge to main",
		column: "main",
		row: 4,
		next: "release-pr",
	},
	{
		id: "release-pr",
		shape: "process",
		label: "Release pull request: gathers merged changes, same checks",
		column: "main",
		row: 5,
		next: "release-approved",
	},
	{
		id: "release-approved",
		shape: "decision",
		label: "Release approved?",
		column: "main",
		row: 6,
		yes: "release-run",
		no: "not-merged",
	},
	{
		id: "not-merged",
		shape: "process",
		label: "Not merged: release pull request stays open, gathers later changes",
		column: "side",
		row: 5,
		next: "release-pr",
	},
	{
		id: "release-run",
		shape: "process",
		label: "Release run: tag a draft release",
		column: "main",
		row: 7,
		next: "release-checks",
	},
	{
		id: "release-checks",
		shape: "decision",
		label: "Release checks pass?",
		column: "main",
		row: 8,
		yes: "publish",
		no: "draft-kept",
	},
	{
		id: "draft-kept",
		shape: "process",
		label: "Draft kept: the fix is a new change",
		column: "side",
		row: 8,
		next: "start",
	},
	{
		id: "publish",
		shape: "process",
		label: "Publish release",
		column: "main",
		row: 9,
		next: "deploy-approved",
	},
	{
		id: "deploy-approved",
		shape: "decision",
		label: "Deploy approved?",
		column: "main",
		row: 10,
		yes: "deploy",
		no: "end-published",
	},
	{
		id: "end-published",
		shape: "terminator",
		label: "End: release published, previous release still live",
		column: "side",
		row: 10,
	},
	{
		id: "deploy",
		shape: "process",
		label: "Deploy stored build to live site",
		column: "main",
		row: 11,
		next: "live-checks",
	},
	{
		id: "live-checks",
		shape: "decision",
		label: "Live checks pass?",
		column: "main",
		row: 12,
		yes: "record-live",
		no: "not-verified",
	},
	{
		id: "record-live",
		shape: "process",
		label: "Backout record",
		column: "main",
		row: 13,
		next: "keeps-live",
	},
	{
		id: "keeps-live",
		shape: "decision",
		label: "Release manager keeps it live?",
		column: "main",
		row: 14,
		yes: "end-live",
		no: "roll-back",
	},
	{
		id: "end-live",
		shape: "terminator",
		label: "End: release stays live",
		column: "main",
		row: 15,
	},
	{
		id: "not-verified",
		shape: "process",
		label: "Backout record: live site not verified",
		column: "side",
		row: 12,
		next: "roll-back",
	},
	{
		id: "roll-back",
		shape: "manual",
		label: "Roll back: deploy the last good release by hand",
		column: "side",
		row: 14,
		next: "rollback-checks",
	},
	{
		id: "rollback-checks",
		shape: "process",
		label: "Approval and live checks, as a deploy",
		column: "side",
		row: 15,
		next: "record-restored",
	},
	{
		id: "record-restored",
		shape: "process",
		label: "Backout record",
		column: "side",
		row: 16,
		next: "restored",
	},
	{
		id: "restored",
		shape: "process",
		label: "Previous release restored: the fix is a new change",
		column: "side",
		row: 17,
		next: "start",
	},
];

/* The line under the chart (ST-022): the admin's way past the merge rules,
   as text, not a box or an exit. "Honest limits" links to the detail
   page's section that sets it out. */
export const FLOW_BYPASS_TEXT =
	"The admin can merge past a red check or a missing review. See";
export const FLOW_BYPASS_LINK = {
	text: "Honest limits",
	href: `${DETAIL_HREF}#limits`,
} as const satisfies EvidenceLink;

/** How a flow line is drawn: down the same column (past empty rows, if
    any), right from a decision to the branch beside it, right then up to a
    branch above, left from a branch back to the main path, or, from a
    branch, up the side gutter to the start (a loop: the work starts again
    as a new change). Each is drawn with an arrowhead at its end. */
export type FlowLineKind = "down" | "right" | "right-up" | "left" | "loop";

export interface FlowLine {
	readonly from: string;
	readonly to: string;
	readonly kind: FlowLineKind;
	/** A decision's exit: "Yes" or "No". */
	readonly exit?: "Yes" | "No";
}

/** Every flow line in the chart, worked out from where each node is drawn.
    Pure, so the unit gate checks that every line is one the page can draw;
    throws on any it cannot, rather than drawing it wrong. */
export function flowLines(nodes: readonly FlowNode[]): FlowLine[] {
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const first = nodes[0];
	const kind = (from: FlowNode, to: FlowNode): FlowLineKind => {
		/* Down the same column, through rows that column leaves empty. */
		if (
			to.column === from.column &&
			to.row > from.row &&
			!nodes.some(
				(other) =>
					other.column === from.column &&
					other.row > from.row &&
					other.row < to.row,
			)
		) {
			return "down";
		}
		if (from.column === "main" && to.column === "side") {
			if (to.row === from.row) {
				return "right";
			}
			if (to.row === from.row - 1) {
				return "right-up";
			}
		}
		if (from.column === "side" && to.column === "main") {
			if (to.row === from.row) {
				return "left";
			}
			/* Only the start is reached by the side gutter, and only from
			   below: the line runs up past everything else. */
			if (to === first && to.row < from.row) {
				return "loop";
			}
		}
		throw new Error(`no way to draw ${from.id} to ${to.id}`);
	};
	const line = (from: FlowNode, id: string, exit?: "Yes" | "No"): FlowLine => {
		const to = byId.get(id);
		if (!to) {
			throw new Error(`${from.id} goes to ${id}, which is not in the chart`);
		}
		const drawn = { from: from.id, to: id, kind: kind(from, to) };
		return exit ? { ...drawn, exit } : drawn;
	};
	return nodes.flatMap((node) =>
		node.shape === "decision"
			? [line(node, node.yes ?? "", "Yes"), line(node, node.no ?? "", "No")]
			: node.next
				? [line(node, node.next)]
				: [],
	);
}

/** What is wrong with a chart as a flow (ST-022): a node the start cannot
    reach, a node that is not an end but has no way out, an end with a way
    out, or a decision without both exits. Empty for a sound chart. Pure,
    so the unit gate holds FLOWCHART to it. The first node is the start. */
export function flowProblems(nodes: readonly FlowNode[]): string[] {
	const problems: string[] = [];
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const exits = (node: FlowNode): string[] =>
		[node.next, node.yes, node.no].filter(
			(id): id is string => id !== undefined,
		);
	const isEnd = (node: FlowNode) =>
		node.shape === "terminator" && node.label.startsWith("End:");

	const reached = new Set<string>();
	const queue = nodes.slice(0, 1);
	while (queue.length > 0) {
		const node = queue.shift();
		if (!node || reached.has(node.id)) {
			continue;
		}
		reached.add(node.id);
		for (const id of exits(node)) {
			const to = byId.get(id);
			if (to) {
				queue.push(to);
			} else {
				problems.push(`${node.id} goes to ${id}, which is not in the chart`);
			}
		}
	}
	for (const node of nodes) {
		if (!reached.has(node.id)) {
			problems.push(`${node.id} cannot be reached from the start`);
		}
		if (node.shape === "decision" && !(node.yes && node.no)) {
			problems.push(`${node.id} is a decision without a Yes and a No exit`);
		}
		if (isEnd(node) && exits(node).length > 0) {
			problems.push(`${node.id} is an end with a way out`);
		}
		if (!isEnd(node) && exits(node).length === 0) {
			problems.push(`${node.id} is not an end and has no way out`);
		}
	}
	return problems;
}

/** The key's entries: each shape the chart uses, and what it means. */
export const FLOW_KEY: readonly {
	readonly shape: FlowShape | "line";
	readonly name: string;
	readonly meaning: string;
}[] = [
	{
		shape: "terminator",
		name: "Terminator",
		meaning: "where the flow starts or ends",
	},
	{ shape: "process", name: "Process", meaning: "a step in the process" },
	{
		shape: "decision",
		name: "Decision",
		meaning: "a question with a Yes exit and a No exit",
	},
	{
		shape: "manual",
		name: "Manual operation",
		meaning: "a step a person does by hand",
	},
	{
		shape: "line",
		name: "Flow line",
		meaning: "the arrow shows the direction",
	},
];

const DEPLOY_GATES: readonly (readonly [string, string])[] = [
	["approval", "The deploy waits until the release manager approves it."],
	["smoke", "The @smoke browser checks run against the live address."],
	[
		"live bytes",
		"Every live file's SHA-256 is compared with the stored build.",
	],
];

/* Small DOM helpers. Text goes in through textContent, never innerHTML, so
   nothing in the evidence file or the changelog can become markup. */

type Child = Node | string;

function h<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: Readonly<Record<string, string>> = {},
	...children: Child[]
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	for (const [name, value] of Object.entries(attrs)) {
		node.setAttribute(name, value);
	}
	node.append(...children);
	return node;
}

function link({ text, href }: EvidenceLink): HTMLAnchorElement {
	return h("a", { href }, text);
}

function links(items: readonly EvidenceLink[]): HTMLUListElement {
	return h(
		"ul",
		{ class: "links" },
		...items.map((item) => h("li", {}, link(item))),
	);
}

function section(id: string, title: string, ...children: Child[]): HTMLElement {
	return h(
		"section",
		{ "aria-labelledby": id },
		h("h2", { id }, title),
		...children,
	);
}

function renderLiveCheck(check: LiveCheck): HTMLElement {
	const built = h(
		"p",
		{ "data-testid": "page-build" },
		builtFromLine(check.build),
	);

	const button = h(
		"button",
		{ type: "button", "data-testid": "check-live" },
		"Check what the server is serving now",
	);

	/* role="status" is a polite live region, so a screen reader announces the
	   result when it arrives without moving focus off the button. */
	const result = h("p", {
		class: "result",
		"data-testid": "live-result",
		role: "status",
	});

	/* aria-disabled rather than disabled while a check runs: a disabled
	   button drops keyboard focus, and the reader would lose their place. A
	   press while it is set does nothing. */
	button.addEventListener("click", async () => {
		if (button.getAttribute("aria-disabled") === "true") {
			return;
		}
		button.setAttribute("aria-disabled", "true");
		delete result.dataset.result;
		result.textContent = "Checking.";
		const outcome = await checkLive(check);
		result.dataset.result = outcome.kind;
		result.textContent = comparisonLine(check.build, outcome);
		button.removeAttribute("aria-disabled");
	});

	const node = section(
		"now-live",
		"Now live",
		h("h3", {}, "Is this the live build?"),
		built,
		button,
		result,
		links([
			{ text: "build-info.json", href: "build-info.json" },
			{
				text: `GitHub release v${check.build.version}`,
				href: releaseUrl(check.build.version),
			},
		]),
	);
	node.className = "build panel";
	node.dataset.testid = "live-check";
	return node;
}

function renderFlow(): HTMLElement {
	return section(
		"flow",
		"The flow",
		h(
			"ol",
			{ class: "flow", "data-testid": "flow" },
			...FLOW.map(([step, detail]) =>
				h("li", {}, h("strong", {}, step), " ", h("span", {}, detail)),
			),
		),
		links([{ text: "docs/RELEASE.md", href: fileUrl("docs/RELEASE.md") }]),
	);
}

function renderGates(gates: readonly Gate[]): HTMLElement {
	const list = h("ul", { class: "gates", "data-testid": "gates" });

	for (const gate of gates) {
		const item = h(
			"li",
			{ "data-gate": gate.id },
			h("code", {}, gate.id),
			h("span", { class: "tool" }, gate.tool),
			h("span", { class: "question" }, gate.question),
		);
		if (gate.trigger === "pull-request") {
			item.append(h("span", { class: "note" }, "pull requests only"));
		}
		list.append(item);
	}

	return section(
		"gate-set",
		"The gate set",
		h(
			"p",
			{ class: "summary", "data-testid": "summary" },
			summaryLine(summarise(gates)),
		),
		list,
		h("h3", {}, "Deploy gates"),
		h(
			"ul",
			{ class: "gates deploy-gates", "data-testid": "deploy-gates" },
			...DEPLOY_GATES.map(([id, question]) =>
				h(
					"li",
					{},
					h("code", {}, id),
					h("span", { class: "question" }, question),
				),
			),
		),
		h("p", { class: "freeze", "data-testid": "freeze" }, FREEZE_LINE),
		links([
			{ text: "ci.yml", href: fileUrl(".github/workflows/ci.yml") },
			{ text: "deploy.yml", href: fileUrl(".github/workflows/deploy.yml") },
		]),
	);
}

function renderEvidence(
	id: string,
	title: string,
	kind: EvidenceSection,
	evidence: readonly Evidence[],
): HTMLElement {
	return section(
		id,
		title,
		h(
			"ul",
			{ class: "evidence", "data-testid": `evidence-${kind}` },
			...evidenceFor(kind, evidence).map((entry) =>
				h(
					"li",
					{ class: "panel", "data-tag": entry.tag },
					h(
						"p",
						{ class: "meta" },
						h("time", { datetime: entry.date }, `${entry.date} UTC`),
						" ",
						h("span", { class: "tag", "data-tag": entry.tag }, entry.tag),
					),
					h("p", {}, entry.text),
					links(entry.links),
				),
			),
		),
	);
}

function renderReleases(releases: readonly Release[]): HTMLElement {
	return section(
		"releases",
		"Releases",
		h(
			"p",
			{ class: "summary", "data-testid": "release-count" },
			releaseCountLine(releases.length),
		),
		h(
			"ol",
			{ class: "releases", "data-testid": "releases" },
			...releases.map((release) =>
				h(
					"li",
					{ "data-version": release.version },
					h(
						"a",
						{ href: releaseUrl(release.version) },
						h("code", {}, `v${release.version}`),
					),
					h("time", { datetime: release.date }, release.date),
					h("span", { class: "question" }, release.summary),
				),
			),
		),
		links([{ text: "CHANGELOG.md", href: fileUrl("CHANGELOG.md") }]),
	);
}

export interface PageContent {
	readonly gates: readonly Gate[];
	readonly releases: readonly Release[];
	readonly evidence: readonly Evidence[];
	readonly live: LiveCheck;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/* The diamond and the trapezoid as SVG polygons, stretched to their box.
   A 1.5px stroke at any size (non-scaling-stroke), drawn a unit inside the
   edge so it is not clipped. The trapezoid is wide at the top, as ISO 5807
   draws a manual operation. Decoration: the label is HTML text beside it. */
const POLYGONS: Partial<Record<FlowShape, string>> = {
	decision: "50,1 99,50 50,99 1,50",
	manual: "1,1 99,1 89,99 11,99",
};

function outline(shape: FlowShape): SVGSVGElement | null {
	const points = POLYGONS[shape];
	if (!points) {
		return null;
	}
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.setAttribute("preserveAspectRatio", "none");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("focusable", "false");
	const polygon = document.createElementNS(SVG_NS, "polygon");
	polygon.setAttribute("points", points);
	polygon.setAttribute("vector-effect", "non-scaling-stroke");
	svg.append(polygon);
	return svg;
}

/* What a screen reader hears before a label that does not say its own
   kind. Terminators say "Start" or "End" already; a process step is the
   default. */
const SHAPE_SPOKEN: Partial<Record<FlowShape, string>> = {
	decision: "Decision: ",
	manual: "Manual step: ",
};

function visuallyHidden(text: string): HTMLSpanElement {
	return h("span", { class: "visually-hidden" }, text);
}

/* Where each node sits and which lines it draws, worked out once for the
   whole chart from its lines. */
interface FlowLayout {
	readonly lines: readonly FlowLine[];
	readonly byId: ReadonlyMap<string, FlowNode>;
	/* Branches a decision's right line goes into: centred on the
	   decision's middle. */
	readonly beside: ReadonlySet<string>;
	/* Of those, the ones a down line also goes into: their shape starts at
	   the top of the row, where the down line ends, and is at least as tall
	   as a decision, so the right line still meets its middle. */
	readonly besideFromAbove: ReadonlySet<string>;
	/* How many rows each node's item spans: more than one when its down
	   line passes empty rows. */
	readonly span: ReadonlyMap<string, number>;
	/* The loops to the start (ST-022): the start, the lowest loop's
	   source, which turns the line up the gutter, and one node per row in
	   between, which draws that row's piece of the gutter line. */
	readonly loopTarget?: string;
	readonly lowestLoop?: string;
	readonly gutter: ReadonlySet<string>;
}

function flowLayout(nodes: readonly FlowNode[]): FlowLayout {
	const lines = flowLines(nodes);
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const into = (kind: FlowLineKind) =>
		new Set(lines.filter((line) => line.kind === kind).map((line) => line.to));
	const beside = into("right");
	const fromAbove = into("down");
	const span = new Map(
		lines
			.filter((line) => line.kind === "down")
			.map((line) => [
				line.from,
				(byId.get(line.to)?.row ?? 0) - (byId.get(line.from)?.row ?? 0),
			]),
	);

	const loops = lines.filter((line) => line.kind === "loop");
	const target = byId.get(loops[0]?.to ?? "");
	const lowest = loops
		.map((line) => byId.get(line.from))
		.reduce<FlowNode | undefined>(
			(low, node) => (node && (!low || node.row > low.row) ? node : low),
			undefined,
		);
	const gutter = new Set<string>();
	if (target && lowest) {
		for (let row = target.row + 1; row < lowest.row; row++) {
			const drawer =
				nodes.find((node) => node.row === row) ??
				nodes.find(
					(node) => node.row < row && node.row + (span.get(node.id) ?? 1) > row,
				);
			if (drawer && !gutter.has(drawer.id)) {
				gutter.add(drawer.id);
			}
		}
	}
	return {
		lines,
		byId,
		beside,
		besideFromAbove: new Set([...beside].filter((id) => fromAbove.has(id))),
		span,
		...(target ? { loopTarget: target.id } : {}),
		...(lowest ? { lowestLoop: lowest.id } : {}),
		gutter,
	};
}

function decoration(className: string): HTMLSpanElement {
	return h("span", { class: className, "aria-hidden": "true" });
}

function renderFlowNode(
	node: FlowNode,
	following: FlowNode | undefined,
	layout: FlowLayout,
): HTMLLIElement {
	const { lines, byId } = layout;
	const labelOf = (id: string) => byId.get(id)?.label ?? id;
	/* A sentence's end, unless the label already has one ("Deploy
	   approved?"), so a screen reader never reads "?." */
	const said = (id: string) => {
		const label = labelOf(id);
		return /[.?!]$/.test(label) ? label : `${label}.`;
	};
	const own = lines.filter((line) => line.from === node.id);
	const spoken = SHAPE_SPOKEN[node.shape];
	const svg = outline(node.shape);
	const shape = h(
		"span",
		{ class: `fc-shape fc-shape--${node.shape}` },
		...(svg ? [svg] : []),
		...(spoken ? [visuallyHidden(spoken)] : []),
		h(
			"span",
			{ class: "fc-label", "data-testid": "flowchart-label" },
			node.label,
		),
	);

	const slotClass = [
		"fc-slot",
		...(layout.beside.has(node.id) ? ["fc-slot--beside"] : []),
		...(layout.besideFromAbove.has(node.id) ? ["fc-slot--top"] : []),
	].join(" ");
	const slot = h("span", { class: slotClass }, shape);
	const item = h(
		"li",
		{
			class: `fc-node fc-node--${node.column}`,
			"data-node": node.id,
			"data-shape": node.shape,
		},
		slot,
	);
	const rows = layout.span.get(node.id) ?? 1;
	item.style.gridRow =
		rows > 1 ? `${node.row} / span ${rows}` : String(node.row);
	item.style.gridColumn = node.column === "main" ? "1" : "2";

	for (const line of own) {
		/* The line itself, decoration. A down line is a stem under the shape
		   that fills the rest of its rows; a loop leaves the shape's side at
		   its middle, so it is drawn in the slot; the others are drawn
		   across the item. */
		if (line.kind === "down") {
			item.append(decoration("fc-stem"));
		} else if (line.kind === "loop") {
			slot.append(decoration("fc-arrow fc-arrow--loop"));
			if (node.id === layout.lowestLoop) {
				slot.append(decoration("fc-gutter fc-gutter--up"));
			}
		} else {
			item.append(decoration(`fc-arrow fc-arrow--${line.kind}`));
		}
		/* A line into a trapezoid reaches a little further: its slanted
		   side starts inside its box. */
		if (line.kind === "right" && byId.get(line.to)?.shape === "manual") {
			item.classList.add("fc-node--to-manual");
		}
	}
	if (own.some((line) => line.kind === "down")) {
		item.classList.add("fc-node--down");
	}
	/* The branch a right-up line goes into is drawn the full height of its
	   row, so the line meets its bottom whatever the row's height. */
	if (lines.some((line) => line.kind === "right-up" && line.to === node.id)) {
		item.classList.add("fc-node--fill");
	}
	/* The side line to the start: its arrowhead into the start's side,
	   then down the gutter to the bottom of the start's row (in the stem),
	   one piece per row below it, and up from the lowest loop. */
	if (node.id === layout.loopTarget) {
		slot.append(
			decoration("fc-loop-in"),
			decoration("fc-gutter fc-gutter--down"),
		);
		item.querySelector(".fc-stem")?.append(decoration("fc-gutter"));
	}
	if (layout.gutter.has(node.id)) {
		item.append(decoration("fc-gutter"));
	}

	/* The exits, in words. A decision's Yes and No are shown on its lines;
	   where each goes is read out, not shown, because the line shows it.
	   Any other node whose next is not the item read after it says where it
	   goes, so the reading order never implies a line that is not there. */
	for (const line of own) {
		if (line.exit) {
			item.append(
				" ",
				h(
					"span",
					{
						class: `fc-exit fc-exit--${line.exit.toLowerCase()}`,
						"data-exit": line.exit.toLowerCase(),
					},
					h("span", { class: "fc-exit-word" }, line.exit),
					visuallyHidden(`: ${said(line.to)}`),
				),
			);
		} else if (line.to !== following?.id) {
			item.append(" ", visuallyHidden(`Then: ${said(line.to)}`));
		}
	}
	return item;
}

/* The flow as an ISO 5807 flowchart (ST-009, corrected by ST-022). An
   ordered list in reading order, so each label and each exit is text a
   screen reader reads in flow order; style.css places each item in its row
   and column and draws the shapes and the lines. Under it, the admin
   bypass line, the key and the caption. A figure, not a section: the
   flowchart page (ST-023) has its h1 and no h2. */
function renderFlowDiagram(): HTMLElement {
	const layout = flowLayout(FLOWCHART);
	return h(
		"figure",
		{ class: "flow-diagram", "aria-labelledby": "flow-diagram-caption" },
		h(
			"ol",
			{ class: "flowchart", "data-testid": "flow-diagram" },
			...FLOWCHART.map((node, index) =>
				renderFlowNode(node, FLOWCHART[index + 1], layout),
			),
		),
		h(
			"p",
			{ class: "fc-bypass", "data-testid": "flowchart-bypass" },
			`${FLOW_BYPASS_TEXT} `,
			h(
				"a",
				{ href: FLOW_BYPASS_LINK.href, "data-testid": "flowchart-bypass-link" },
				FLOW_BYPASS_LINK.text,
			),
			".",
		),
		h(
			"div",
			{ class: "fc-key", "data-testid": "flowchart-key" },
			h(
				"p",
				{ class: "fc-key-title", id: "flowchart-key-title" },
				"Key: ISO 5807 flowchart symbols",
			),
			h(
				"dl",
				{ "aria-labelledby": "flowchart-key-title" },
				...FLOW_KEY.map(({ shape, name, meaning }) => {
					const sample = h("span", {
						class: `fc-key-sample fc-shape fc-shape--${shape}`,
						"aria-hidden": "true",
					});
					const svg = shape === "line" ? null : outline(shape);
					if (svg) {
						sample.append(svg);
					}
					return h(
						"div",
						{ "data-shape": shape },
						h("dt", {}, sample, name),
						h("dd", {}, meaning),
					);
				}),
			),
		),
		h(
			"figcaption",
			{ id: "flow-diagram-caption" },
			"How a change reaches production. ",
			h(
				"a",
				{ href: FLOW_DETAIL_HREF, "data-testid": "flow-detail-link" },
				FLOW_DETAIL_LINK_TEXT,
			),
		),
	);
}

/** The lead's second paragraph with its words "release workflow" as the
    link to the flowchart page (ST-050): the text before them, the link,
    the text after. */
function leadWithLink(paragraph: string): Child[] {
	const at = paragraph.indexOf(LEAD_LINK.text);
	return [
		paragraph.slice(0, at),
		h(
			"a",
			{ href: LEAD_LINK.href, "data-testid": LEAD_LINK.id },
			LEAD_LINK.text,
		),
		paragraph.slice(at + LEAD_LINK.text.length),
	];
}

/** The landing page: the intro, and nothing else since the flowchart
    moved to its own page (ST-023), linked from the header. The links are
    in the footer (ST-010). No full commit hash: the build line lives with
    the live check, and the footer shows only the short commit. */
export function renderLanding(root: HTMLElement): void {
	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, TITLE),
			h(
				"div",
				{ class: "lead lead-paragraphs", "data-testid": "lead" },
				h("p", {}, LEAD[0]),
				h("p", {}, ...leadWithLink(LEAD[1])),
			),
			h("p", { class: "byline", "data-testid": "byline" }, BYLINE),
		),
	);
}

/** The deployment rules page (ST-025): its h1 and intro, gate 1 with its
    status next to it and its rows, every gate with its status, and the
    single-account limit. The way back to the landing page is in the
    footer, as on the detail page. A description list rather than a table,
    so each row stacks at 360px instead of scrolling sideways. */
export function renderDeploymentRulesPage(root: HTMLElement): void {
	const status = (text: string, testid?: string): HTMLElement =>
		h(
			"span",
			{ class: "status", ...(testid ? { "data-testid": testid } : {}) },
			text,
		);

	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, DEPLOYMENT_RULES_TITLE),
			h("p", { class: "lead", "data-testid": "rules-intro" }, RULES_INTRO),
		),
		h(
			"section",
			{ "aria-labelledby": "gate-1", "data-testid": "rules-gate-1" },
			h("h2", { id: "gate-1" }, GATE_ONE_TITLE),
			h("p", { class: "rule-status" }, status(RULE_STATUS, "rule-status")),
			h(
				"dl",
				{ class: "rule-rows", "data-testid": "rule-rows" },
				...GATE_ONE_ROWS.map(([item, says]) =>
					h("div", { class: "rule-row" }, h("dt", {}, item), h("dd", {}, says)),
				),
			),
		),
		h(
			"section",
			{ "aria-labelledby": "every-gate" },
			h("h2", { id: "every-gate" }, "Every gate and its status"),
			h(
				"ul",
				{ class: "rule-gates", "data-testid": "rule-gates" },
				...RULES_GATES.map(({ name, status: word, line }) =>
					h(
						"li",
						{},
						h("strong", {}, name),
						" ",
						status(word),
						" ",
						h("span", { class: "rule-line" }, line),
					),
				),
			),
		),
		h(
			"section",
			{ "aria-labelledby": "rules-limit" },
			h("h2", { id: "rules-limit" }, "Limit"),
			h("p", { "data-testid": "rules-limit-text" }, RULES_LIMIT),
			links([RULES_LIMIT_LINK]),
		),
	);
}

/** The flowchart page (ST-023): its h1, then the flowchart, its key and
    the link to each step in full, as they were on the landing page. The
    way back to the landing page is in the footer, as on the detail page. */
export function renderFlowchartPage(root: HTMLElement): void {
	root.replaceChildren(
		h("header", { class: "intro" }, h("h1", {}, FLOWCHART_TITLE)),
		renderFlowDiagram(),
	);
}

/** The detail page: the seven sections, words unchanged, Now live last.
    The way back to the landing page is in the footer (ST-010). */
export function renderDetail(root: HTMLElement, content: PageContent): void {
	const intro = h("header", { class: "intro" }, h("h1", {}, DETAIL_TITLE));

	root.replaceChildren(
		intro,
		renderFlow(),
		renderGates(content.gates),
		renderEvidence("rollbacks", "Rollbacks", "rollback", content.evidence),
		renderEvidence("proof", "Proof you can click", "proof", content.evidence),
		renderReleases(content.releases),
		renderEvidence("limits", "Honest limits", "limit", content.evidence),
		renderLiveCheck(content.live),
	);
}

/**
 * The site header (ST-032), the same on every page: the name at the left
 * edge, linking to the portfolio site; LinkedIn, Contact, QA and RM, one
 * line, fixed at the top by style.css. A navigation landmark with its own
 * name, so it is not confused with the footer's.
 */
export function renderHeader(header: HTMLElement, _page?: PageName): void {
	header.replaceChildren(
		h(
			"a",
			{
				class: "site-header-name",
				href: HEADER_NAME_LINK.href,
				"data-testid": HEADER_NAME_LINK.id,
			},
			HEADER_NAME_LINK.text,
		),
		h(
			"nav",
			{ "aria-label": HEADER_NAV_LABEL },
			h(
				"ul",
				{ class: "site-header-links", "data-testid": "header-links" },
				...HEADER_LINKS.map(({ id, text, href }) =>
					h(
						"li",
						{},
						h(
							"a",
							{
								href,
								"data-testid": id,
							},
							text,
						),
					),
				),
			),
		),
	);
}

/**
 * The site footer (ST-010, universal since ST-036), the same on every page
 * but for its first link: the detail page from the landing page, the way
 * back from the detail page, the flowchart page (ST-023) and the deployment
 * rules page (ST-025). Then the repository, the runbook and the releases
 * (RM-only), then the flowchart page and the deployment rules page (the two
 * links universal with the portfolio site's footer). Last, the colophon:
 * the version and the short commit, as the build indicator (ST-036 drops
 * the owner name and the copyright line from every footer, on both sites,
 * but keeps the commit next to the version). The commit is aria-hidden: a
 * screen reader would otherwise read seven characters of noise. Nothing but
 * the seven characters goes in its element, and the separators are CSS, so
 * copying a highlighted commit pastes exactly those seven characters.
 */
export function renderFooter(
	footer: HTMLElement,
	page: PageName,
	build: FooterBuild,
): void {
	const between =
		page === "landing"
			? { id: "detail-link", text: DETAIL_LINK_TEXT, href: DETAIL_HREF }
			: { id: "landing-link", text: LANDING_LINK_TEXT, href: LANDING_HREF };

	/* A space between the version and the commit, so the footer's text
	   reads as words to a screen reader and to textContent. In the flex
	   row it takes no room. */
	const spaced = (...items: Node[]): Child[] =>
		items.flatMap((item, index) => (index === 0 ? [item] : [" ", item]));

	footer.replaceChildren(
		h(
			"nav",
			{ "aria-label": "Site" },
			h(
				"ul",
				{ class: "links", "data-testid": "footer-links" },
				...[
					between,
					...FOOTER_LINKS,
					FLOWCHART_LINK,
					DEPLOYMENT_RULES_LINK,
				].map(({ id, text, href }) =>
					h("li", {}, h("a", { href, "data-testid": id }, text)),
				),
			),
		),
		h(
			"p",
			{ class: "colophon" },
			...spaced(
				h(
					"span",
					{ class: "version", "data-testid": "footer-version" },
					versionLabel(build.version),
				),
				h(
					"span",
					{
						class: "commit",
						"aria-hidden": "true",
						"data-testid": "footer-commit",
					},
					shortCommit(build.commit),
				),
			),
		),
	);
}

/* Replaced at build time by vite.config.ts: the version and commit that
   build-info.json names for the same build, and the release list parsed
   from CHANGELOG.md. */
declare const __BUILD__: BuildId;
declare const __RELEASES__: readonly Release[];

/*
 * The bootstrap. Excluded from unit coverage deliberately: it is exercised by
 * the e2e gate, which loads the built page in a real browser and asserts on
 * what this produced. Excluding it keeps the coverage number meaning "the
 * logic is tested" rather than "the entry point was imported once".
 *
 * Guarded on `document` because vite.config.ts imports `parseChangelog` from
 * this file at build time, in Node, where there is no page to render.
 */
/* v8 ignore start */
const root =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#app");
/* One script for every page; detail.html, flowchart.html and
   deployment-rules.html mark their root. */
const pageName: PageName =
	root?.dataset.page === "detail"
		? "detail"
		: root?.dataset.page === "flowchart"
			? "flowchart"
			: root?.dataset.page === "deployment-rules"
				? "deployment-rules"
				: "landing";
if (root && pageName === "detail") {
	renderDetail(root, {
		gates: GATES,
		releases: __RELEASES__,
		evidence: EVIDENCE,
		live: {
			build: __BUILD__,
			read: () => readServerBuild(fetch.bind(window)),
		},
	});
} else if (root && pageName === "flowchart") {
	renderFlowchartPage(root);
} else if (root && pageName === "deployment-rules") {
	renderDeploymentRulesPage(root);
} else if (root) {
	renderLanding(root);
}
const header =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#site-header");
if (root && header) {
	renderHeader(header, pageName);
}
const footer =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#site-footer");
if (root && footer) {
	renderFooter(footer, pageName, __BUILD__);
}
/* v8 ignore stop */
