/**
 * The whole application, small on purpose (this file and evidence.ts): see
 * docs/decisions/0001-a-separate-repository-and-a-trivial-application.md
 *
 * It renders two pages (ST-001), the header both share (ST-018: Home, QA
 * and LinkedIn) and the footer both share (ST-010: the links, the version
 * and the build). The landing page is the short version:
 * the title, the intro (ST-003: the lead and the byline) and the flow
 * diagram (ST-004), drawn as an ISO 5807 flowchart since ST-009. The detail
 * page has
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

export const TITLE = "An ongoing release-management project";
export const LEAD =
	"A release pipeline for a small site. Every change runs automated checks in GitHub Actions before it merges, and a person approves each release before it goes to production.";
export const BYLINE =
	"Release manager and product owner: Keoni Kakugawa. Built by an AI agent team under his direction.";

/* ST-021: a section that is deliberately not finished, shipped in its own
   release so the release manager can judge it not ready and roll it back.
   Landing page only; the roll forward removes it. */
export const NOT_READY_TEXT =
	"Release history: coming soon. This section is not finished yet.";
export const RELEASE_HISTORY_TITLE = "Release history";
export const RELEASE_HISTORY_BODY = "TODO";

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

/* The two pages and the links between them. Relative, like everything else
   the page fetches or links to on its own site, so both work from a domain
   root or from the project subpath. "./" rather than "index.html" so the
   way back lands on the address a reader would share. */
export const DETAIL_HREF = "detail.html";
export const LANDING_HREF = "./";
export const DETAIL_TITLE = "The detail";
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

/* The site header's links (ST-018), left to right: Home at the left edge,
   QA, LinkedIn at the right edge. Absolute, and none of them on this site.
   QA goes to the portfolio home too until it has a page of its own. Same
   tab: no target attribute. */
export const PORTFOLIO_URL = "https://keonikaku.github.io/";
export const HEADER_LINKS: readonly (EvidenceLink & {
	readonly id: string;
})[] = [
	{ id: "header-home-link", text: "Home", href: PORTFOLIO_URL },
	{ id: "header-qa-link", text: "QA", href: PORTFOLIO_URL },
	{
		id: "header-linkedin-link",
		text: "LinkedIn",
		href: "https://www.linkedin.com/in/keonikaku",
	},
];
/* The header's navigation name. The footer's is "Site"; a screen reader
   lists both landmarks, so the two names must differ. */
export const HEADER_NAV_LABEL = "Primary";

/* The footer's owner line. The repository is MIT licensed, so the
   copyright line is the year and the name, and nothing more. */
export const OWNER = "Keoni Kakugawa";

/** What the footer says about the build. Every field is set at build time
    by vite.config.ts, never typed: the version and commit are the ones
    build-info.json names, the year is the build clock's (UTC). */
export interface FooterBuild extends BuildId {
	readonly year: number;
}

export type PageName = "landing" | "detail";

/** "v0.6.0" for "0.6.0". */
export function versionLabel(version: string): string {
	return `v${version}`;
}

/** The first seven characters of the commit, as git abbreviates it. */
export function shortCommit(commit: string): string {
	return commit.slice(0, 7);
}

export function copyrightLine(year: number): string {
	return `© ${year} ${OWNER}`;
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
 * The release flowchart (ST-009), drawn with ISO 5807 symbols: a rounded
 * terminator for the start and each end, a rectangle for a process step, a
 * diamond for a decision with a Yes and a No exit, a trapezoid for a manual
 * step, and flow lines with arrowheads. No connector circles are needed, so
 * none are drawn. No flow line is dashed.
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
		label: "Release pull request",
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
		no: "end-no-release",
	},
	{
		id: "end-no-release",
		shape: "terminator",
		label: "End: nothing releases",
		column: "side",
		row: 6,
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
		yes: "deploy-approved",
		no: "end-release-draft",
	},
	{
		id: "end-release-draft",
		shape: "terminator",
		label: "End: release left as draft",
		column: "side",
		row: 8,
	},
	{
		id: "deploy-approved",
		shape: "decision",
		label: "Deploy approved?",
		column: "main",
		row: 9,
		yes: "deploy",
		no: "end-no-deploy",
	},
	{
		id: "end-no-deploy",
		shape: "terminator",
		label: "End: nothing deploys",
		column: "side",
		row: 9,
	},
	{
		id: "deploy",
		shape: "process",
		label: "Deploy stored build to live site",
		column: "main",
		row: 10,
		next: "live-checks",
	},
	{
		id: "live-checks",
		shape: "decision",
		label: "Live checks pass?",
		column: "main",
		row: 11,
		yes: "record-live",
		no: "roll-back",
	},
	{
		id: "record-live",
		shape: "process",
		label: "Backout record",
		column: "main",
		row: 12,
		next: "end-live",
	},
	{
		id: "end-live",
		shape: "terminator",
		label: "End: release live",
		column: "main",
		row: 13,
	},
	{
		id: "roll-back",
		shape: "manual",
		label: "Roll back to last good release",
		column: "side",
		row: 11,
		next: "record-restored",
	},
	{
		id: "record-restored",
		shape: "process",
		label: "Backout record",
		column: "side",
		row: 12,
		next: "end-restored",
	},
	{
		id: "end-restored",
		shape: "terminator",
		label: "End: previous release restored",
		column: "side",
		row: 13,
	},
];

/** How a flow line is drawn: straight down to the next row, right from a
    decision to the branch beside it, right then up to a branch above, or
    left from a branch back to the main path. Each is drawn with an
    arrowhead at its end. */
export type FlowLineKind = "down" | "right" | "right-up" | "left";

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
	const kind = (from: FlowNode, to: FlowNode): FlowLineKind => {
		if (to.column === from.column && to.row === from.row + 1) {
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
		if (from.column === "side" && to.column === "main" && to.row === from.row) {
			return "left";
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

function renderFlowNode(
	node: FlowNode,
	following: FlowNode | undefined,
	lines: readonly FlowLine[],
	byId: ReadonlyMap<string, FlowNode>,
	besideDecision: boolean,
): HTMLLIElement {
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

	const item = h(
		"li",
		{
			class: `fc-node fc-node--${node.column}`,
			"data-node": node.id,
			"data-shape": node.shape,
		},
		h(
			"span",
			{ class: `fc-slot${besideDecision ? " fc-slot--beside" : ""}` },
			shape,
		),
	);
	item.style.gridRow = String(node.row);
	item.style.gridColumn = node.column === "main" ? "1" : "2";

	for (const line of own) {
		/* The line itself, decoration. A down line is a stem under the shape
		   that fills the rest of the row; the others are drawn across. */
		item.append(
			h("span", {
				class:
					line.kind === "down" ? "fc-stem" : `fc-arrow fc-arrow--${line.kind}`,
				"aria-hidden": "true",
			}),
		);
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

/* The flow as an ISO 5807 flowchart (ST-009), replacing ST-004's six-step
   list. An ordered list in reading order, so each label and each exit is
   text a screen reader reads in flow order; style.css places each item in
   its row and column and draws the shapes and the lines. A figure, not a
   section, because the landing page has no h2. */
function renderFlowDiagram(): HTMLElement {
	const lines = flowLines(FLOWCHART);
	const byId = new Map(FLOWCHART.map((node) => [node.id, node]));
	const beside = new Set(
		lines.filter((line) => line.kind === "right").map((line) => line.to),
	);
	return h(
		"figure",
		{ class: "flow-diagram", "aria-labelledby": "flow-diagram-caption" },
		h(
			"ol",
			{ class: "flowchart", "data-testid": "flow-diagram" },
			...FLOWCHART.map((node, index) =>
				renderFlowNode(
					node,
					FLOWCHART[index + 1],
					lines,
					byId,
					beside.has(node.id),
				),
			),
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

/** The landing page: the intro and the flowchart (ST-009). The links
    are in the footer (ST-010). No full commit hash: the build line lives
    with the live check, and the footer shows only the short commit. */
export function renderLanding(root: HTMLElement): void {
	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, TITLE),
			h("p", { class: "lead", "data-testid": "lead" }, LEAD),
			h("p", { class: "byline", "data-testid": "byline" }, BYLINE),
		),
		renderFlowDiagram(),
	);
}

/**
 * The not-ready section (ST-021), landing page only: a thin full-width
 * strip under the site header, then an empty "Release history" heading
 * with only "TODO" under it. No link. Rendered into its own element
 * between the site header and <main>, so the landing page's content is
 * untouched. An h3: the landing page has no h2, and its specs say so.
 */
export function renderNotReady(container: HTMLElement): void {
	container.replaceChildren(
		h(
			"p",
			{ class: "not-ready-strip", "data-testid": "not-ready-strip" },
			NOT_READY_TEXT,
		),
		h(
			"section",
			{
				class: "release-history",
				"aria-labelledby": "release-history-title",
				"data-testid": "release-history",
			},
			h("h3", { id: "release-history-title" }, RELEASE_HISTORY_TITLE),
			h("p", {}, RELEASE_HISTORY_BODY),
		),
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
 * The site header (ST-018), the same on both pages: Home, QA and LinkedIn,
 * one line, fixed at the top by style.css. A navigation landmark with its
 * own name, so it is not confused with the footer's.
 */
export function renderHeader(header: HTMLElement): void {
	header.replaceChildren(
		h(
			"nav",
			{ "aria-label": HEADER_NAV_LABEL },
			h(
				"ul",
				{ class: "site-header-links", "data-testid": "header-links" },
				...HEADER_LINKS.map(({ id, text, href }) =>
					h("li", {}, h("a", { href, "data-testid": id }, text)),
				),
			),
		),
	);
}

/**
 * The site footer (ST-010), the same on both pages but for its first link:
 * the detail page from the landing page, the way back from the detail page.
 * Then the repository, the runbook and the releases; then the owner, the
 * version and the copyright line; last, the short commit.
 *
 * The commit is styled black on the dark background, so it is there for a
 * reader who highlights it and invisible otherwise. aria-hidden, because a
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

	/* Spaces between the items, so the footer's text reads as words to a
	   screen reader and to textContent. In the flex row they take no room. */
	const spaced = (...items: Node[]): Child[] =>
		items.flatMap((item, index) => (index === 0 ? [item] : [" ", item]));

	footer.replaceChildren(
		h(
			"nav",
			{ "aria-label": "Site" },
			h(
				"ul",
				{ class: "links", "data-testid": "footer-links" },
				...[between, ...FOOTER_LINKS].map(({ id, text, href }) =>
					h("li", {}, h("a", { href, "data-testid": id }, text)),
				),
			),
		),
		h(
			"p",
			{ class: "colophon" },
			...spaced(
				h("span", { "data-testid": "footer-owner" }, OWNER),
				h(
					"span",
					{ class: "version", "data-testid": "footer-version" },
					versionLabel(build.version),
				),
				h(
					"span",
					{ "data-testid": "footer-copyright" },
					copyrightLine(build.year),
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
/* The build clock's year (UTC), for the footer's copyright line. */
declare const __BUILD_YEAR__: number;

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
/* One script for both pages; detail.html marks its root. */
if (root?.dataset.page === "detail") {
	renderDetail(root, {
		gates: GATES,
		releases: __RELEASES__,
		evidence: EVIDENCE,
		live: {
			build: __BUILD__,
			read: () => readServerBuild(fetch.bind(window)),
		},
	});
} else if (root) {
	renderLanding(root);
}
const header =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#site-header");
if (root && header) {
	renderHeader(header);
}
/* ST-021: index.html has the container; detail.html does not. */
const notReady =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#not-ready");
if (root && root.dataset.page !== "detail" && notReady) {
	renderNotReady(notReady);
}
const footer =
	typeof document === "undefined"
		? null
		: document.querySelector<HTMLElement>("#site-footer");
if (root && footer) {
	renderFooter(footer, root.dataset.page === "detail" ? "detail" : "landing", {
		...__BUILD__,
		year: __BUILD_YEAR__,
	});
}
/* v8 ignore stop */
