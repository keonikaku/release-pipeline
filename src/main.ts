/**
 * The whole application, small on purpose (this file and evidence.ts): see
 * docs/decisions/0001-a-separate-repository-and-a-trivial-application.md
 *
 * It renders six pages: the landing page and the detail page (ST-001),
 * the release flowchart on a page of its own (ST-023, titled "Deployment
 * pipeline" since Sprint 8), the deployment rules (ST-025) and, since
 * Sprint 8, the team and the release workflow.
 * All six
 * share the header (ST-018: Home, QA, Flowchart and LinkedIn) and the
 * footer (ST-010: the version and the build, then three links). The
 * landing page is the short version: the title and the intro (ST-003: the
 * lead, three headed paragraphs since the body-links rework, and the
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
	type ReleaseReviews,
	releaseUrl,
	withReleaseReviews,
} from "./evidence";
import { NOT_RECORDED, type ShippedItem, TEMPLATES } from "./items";
import {
	type PublishedRelease,
	type ReleaseReport,
	ROLLBACKS,
	releaseReport,
} from "./release-report";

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

/* ST-050: the title, Keoni's words, verbatim. */
export const TITLE = "This is an ongoing release-management project.";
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
/* The flowchart's own page (ST-023), next to the detail page. Titled
   "Deployment pipeline" since Sprint 8 (Keoni's call): it draws only the
   deployment steps, where the workflow page draws sprint planning to the
   post-mortem. The file name and its address stay flowchart.html, and
   every marker tag in it stays, for links already out there and for the
   rollback smoke. Builds from v0.11.1 to v0.18.0 title it "The release
   flowchart"; e2e/gates.spec.ts keeps that text for rollbacks to them. */
export const FLOWCHART_HREF = "flowchart.html";
export const FLOWCHART_TITLE = "Deployment pipeline";
/* The workflow page (Sprint 8), declared here so the lead can link it. */
export const WORKFLOW_HREF = "workflow.html";
export const WORKFLOW_TITLE = "Release workflow";
/* Declared here, rather than with their pages below, so the lead can
   link them. */
export const TEAM_HREF = "team.html";
export const ONBOARDING_HREF = "onboarding.html";
export const DEPLOYMENT_RULES_HREF = "deployment-rules.html";
export const RELEASE_REPORT_HREF = "releases.html";

/** A link inside a lead paragraph: its words, exactly as they appear in
    the paragraph, and where they go. */
export interface LeadLink extends EvidenceLink {
	readonly id: string;
}

export interface LeadSection {
	/** The section's id and test id suffix: lead-<id>. */
	readonly id: "sprints" | "gate" | "deploy" | "report" | "join" | "workflow";
	readonly title: string;
	/** The paragraph's full text, link words included, as a reader sees it. */
	readonly text: string;
	/** The paragraph's links, in reading order. */
	readonly links: readonly LeadLink[];
}

/* The lead's link to the workflow page (ST-050, to workflow.html since
   the Sprint 8 follow-up). The way in to the workflow page: no footer
   links it. */
export const LEAD_LINK: LeadLink = {
	id: "lead-workflow-link",
	text: "release workflow",
	href: WORKFLOW_HREF,
};

/* The landing page's lead (the body-links rework, Keoni's approved
   mockup): three headed paragraphs, his words verbatim, in this order.
   The links that were in every footer until v0.18.1 (the team, the
   deployment rules, the deployment pipeline and the repository) now live
   here, in the prose, where they say what they are; with the workflow
   page, that is every way off the landing page but the footer's three.
   Body-content links, so they keep the link colour and the underline
   (docs/design-rules.md). Same tab: no target attribute. */
export const LEAD_SECTIONS: readonly LeadSection[] = [
	{
		id: "sprints",
		title: "How we work in sprints",
		text: "This site is built, tested and deployed with GitHub Actions. I built a team of AI agents to plan, build, and ship it, and I lead them as I would a human Scrum team, working Agile in sprints. Every sprint opens with planning, where I set the goal and the scope. The agents take on stories within their defined roles, hand off to one another, and I review what ships at the close of each sprint. Eight sprints are complete. Meet the team.",
		links: [{ id: "lead-team-link", text: "the team", href: TEAM_HREF }],
	},
	{
		id: "gate",
		title: "The go/no-go gate",
		text: "The final gate is mine. Every production deploy waits for my go/no-go approval, and production here means you: the page you're reading made it through each gate. What can go, and when, is set by a short list of written deployment rules, such as which changes stay out of production and when deploys are held. They are written policy, not automated checks.",
		links: [
			{
				id: "lead-deployment-rules-link",
				text: "deployment rules",
				href: DEPLOYMENT_RULES_HREF,
			},
		],
	},
	{
		id: "deploy",
		title: "How we deploy",
		text: "Every change runs through automated checks before it reaches the main branch: lint, type checks, tests, a security audit, the build and browser tests. A release bot gathers the merged changes into one release pull request, and merging that is the decision to release. The tested build is then deployed to this site by GitHub Actions and smoke-tested on the live page. If something goes wrong, the same workflow puts an older release back. The steps are drawn in the deployment pipeline, and the code and every release are in the GitHub repository.",
		links: [
			{
				id: "lead-flowchart-link",
				text: "deployment pipeline",
				href: FLOWCHART_HREF,
			},
			{ id: "lead-repo-link", text: "GitHub repository", href: REPO },
		],
	},
	/* Iteration 2, Sprint 2 (Keoni): an invitation to the onboarding page,
	   above the release report since ST-105. */
	{
		id: "join",
		title: "Join the team",
		text: "If you would like to join our team, please visit the onboarding page.",
		links: [
			{
				id: "lead-onboarding-link",
				text: "onboarding page",
				href: ONBOARDING_HREF,
			},
		],
	},
	/* ST-102: the way in to the release report. */
	{
		id: "report",
		title: "Release report",
		text: "See our releases so far in the release report.",
		links: [
			{
				id: "lead-report-link",
				text: "release report",
				href: RELEASE_REPORT_HREF,
			},
		],
	},
	/* Iteration 2, Sprint 1 (Keoni): the release workflow is the last
	   paragraph, and its link opens the swim-lane drawing right there
	   (renderLanding) instead of only leading to the workflow page. The
	   sentence is the one that closed the first paragraph before, less
	   "Meet the team, and", which stays there as "Meet the team.". */
	{
		id: "workflow",
		title: "The release workflow",
		text: "See the full process of my release workflow:",
		links: [LEAD_LINK],
	},
];

/** The id of the landing page's collapsible swim-lane (Iteration 2,
    Sprint 1) and the text of its link to the full page. */
export const WORKFLOW_INLINE_ID = "release-workflow";
export const WORKFLOW_FULL_PAGE_TEXT = "Open the full page";

/* The footer's way between the pages (ST-010): to the detail page on the
   landing page, back to the landing page on every other page. */
export const DETAIL_LINK_TEXT = "Details";
export const LANDING_LINK_TEXT = "Back to summary";

/* The footer's other two links (ST-010), each to the real thing on
   GitHub, absolute: neither is on this site. Since the body-links rework
   the footer is these and the link between the pages, nothing else, as on
   the portfolio site's home and QA pages. */
export const FOOTER_LINKS: readonly (EvidenceLink & {
	readonly id: string;
})[] = [
	{
		id: "release-doc-link",
		text: "Runbook",
		href: fileUrl("docs/RELEASE.md"),
	},
	{ id: "releases-link", text: "Releases", href: `${REPO}/releases` },
];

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
   no target attribute. Contact keeps its mailto address but opens a
   pop-up with the email and phone instead of a mail app (ST-103). */
export const PORTFOLIO_URL = "https://keonikaku.github.io/";
export const QA_URL = "https://keonikaku.github.io/qa/";
export const RM_URL = "https://keonikaku.github.io/rm/";
export const CONTACT_EMAIL = "keonikaku@gmail.com";
export const CONTACT_PHONE = "808-859-6554";
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;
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

export type PageName =
	| "template"
	| "landing"
	| "detail"
	| "flowchart"
	| "deployment-rules"
	| "team"
	| "workflow"
	| "onboarding"
	| "release-report"
	| "item";

/*
 * The deployment rules page (ST-025, rewritten in Sprint 8 to Keoni's
 * approved mockup): three plain bullet lists and nothing else. No status,
 * no "why", no table. The daytime rules are written policy: nothing in
 * the pipeline looks at the time of day, and no page may say it does
 * (tests/main.test.ts checks that "enforced" appears on no page).
 */
/* DEPLOYMENT_RULES_HREF is declared with the lead, above, which links
   the page. */
export const DEPLOYMENT_RULES_TITLE = "Deployment rules";
/* The page's h1, as Keoni wrote it (Sprint 8). The <title> keeps
   DEPLOYMENT_RULES_TITLE: the rollback smoke and the specs for older
   builds, whose footers link the page under that text, look for it. */
export const DEPLOYMENT_RULES_HEADING = "Deployment Rules";

/* The daytime window, one sentence, the same words README.md,
   docs/requirements.md and docs/RELEASE.md use. */
export const DAYTIME_WINDOW =
	"Daytime is 10:00 to 16:00 US Eastern, Monday to Friday.";

export interface RuleList {
	/** The section's id and test id suffix: rules-<id>. */
	readonly id: "restricted" | "daytime" | "freeze";
	readonly title: string;
	/** A sentence under the heading, before the list. */
	readonly intro?: string;
	readonly rules: readonly string[];
}

/** The page, section by section, in Keoni's words. */
export const DEPLOYMENT_RULES: readonly RuleList[] = [
	{
		id: "restricted",
		title: "Restricted from deployment to prod",
		rules: [
			"Items that have not been tested",
			"Items that skipped a required gate (CI, QA, smoke, sign-off) without Keoni's sign-off exception",
			"Items that fail smoke tests",
			"Items that fail QA, or have an open blocker or critical bug found in testing",
			"CI is not all green on the release commit",
			"The previous release's post-deploy smoke test is not green",
			"A high or critical security alert is unresolved",
			"Test results are older than the latest code change",
			"Tests for the changed area are skipped or flaky",
			"New accessibility violations",
			"The rollback procedure has not been verified",
		],
	},
	{
		id: "daytime",
		title: "Daytime deployment rules",
		intro: DAYTIME_WINDOW,
		rules: [
			"No deployments if the homepage is impacted",
			"No deployments if the functionality of the automation suite is changing",
			"No deployments that will impact user log-in for the automation suite",
		],
	},
	{
		id: "freeze",
		title: "Portfolio freeze",
		rules: ["No deployments while an interview with a company is pending"],
	},
];

/*
 * The team page and the workflow page (Sprint 8, Keoni's approved
 * mockups). The team is grouped by lane; each lane is a lane on the
 * workflow page, and each person links to their step there. Neither page
 * is in the footer since the body-links rework: the lead's "the team" and
 * "release workflow" links lead to them, and they link each other.
 * TEAM_HREF, WORKFLOW_HREF and WORKFLOW_TITLE are declared with the lead,
 * above.
 */
export const TEAM_TITLE = "The team";

export const TEAM_INTRO =
	"Keoni leads a team of AI agents as he would a human Scrum team. Each group below is a lane in the release workflow. Follow a link to see where that group works in the flow.";
export const LANE_LINK_TEXT = "See this lane in the workflow";

export type LaneId = "scrum" | "dev" | "qa" | "rm";

export interface Lane {
	readonly id: LaneId;
	readonly name: string;
	/** The line under the lane's name on the team page. */
	readonly about: string;
	/** The names under the lane's label on the workflow page. Empty for
	    the Scrum Team: its label has no sub-text (Keoni). */
	readonly label: string;
}

export const LANES: readonly Lane[] = [
	{
		id: "scrum",
		name: "Scrum Team",
		about: "Plans the sprint and picks the tickets.",
		label: "",
	},
	{
		id: "dev",
		name: "Developer",
		about: "Builds the work. Also part of the Scrum Team.",
		label: "Ice, Devon",
	},
	{
		id: "qa",
		name: "QA",
		about: "Checks the work before it reaches the release manager.",
		label: "Nova, Otto, Keoni",
	},
	{
		id: "rm",
		name: "Release Manager",
		about: "Owns the release and the final call.",
		label: "Keoni",
	},
];

export interface TeamMember {
	readonly name: string;
	readonly role: string;
	readonly lane: LaneId;
	/** Their step on the workflow page and what it says they do. None for
	    a second entry that has no step of its own. */
	readonly step?: { readonly id: string; readonly text: string };
}

export const TEAM: readonly TeamMember[] = [
	{
		name: "Luna",
		role: "Business analyst",
		lane: "scrum",
		step: { id: "step-2", text: "Creates the fix version" },
	},
	{
		name: "Piper",
		role: "Project manager",
		lane: "scrum",
		step: { id: "step-1", text: "Runs sprint planning" },
	},
	{
		name: "Tech sign-off",
		role: "Technical approval",
		lane: "scrum",
		step: { id: "step-tech", text: "Tech checkout" },
	},
	{
		name: "Business sign-off",
		role: "Business approval",
		lane: "scrum",
		step: { id: "step-business", text: "Business checkout" },
	},
	{
		name: "Ice",
		role: "Frontend developer",
		lane: "dev",
		step: { id: "step-build", text: "Builds the work" },
	},
	{
		name: "Devon",
		role: "DevOps and pipeline engineer",
		lane: "dev",
		step: { id: "step-build", text: "Builds the work" },
	},
	{
		name: "Nova",
		role: "QA",
		lane: "qa",
		step: { id: "step-qa", text: "Tests, passes or kicks back" },
	},
	{
		name: "Otto",
		role: "Release engineering expert",
		lane: "qa",
		step: { id: "step-otto", text: "Reviews customer commitments" },
	},
	{
		name: "Keoni",
		role: "Also reviews the pages in HTML",
		lane: "qa",
		step: { id: "step-html", text: "Reviews the pages" },
	},
	{
		name: "Keoni",
		role: "Release manager and product owner",
		lane: "rm",
		step: { id: "step-rm", text: "Makes the go / no-go call" },
	},
	{
		name: "Keoni",
		role: "Stakeholder",
		lane: "rm",
	},
];

/* The QA group's note on the team page: where a bug goes. */
export const QA_LOOP = {
	lead: "When QA finds a bug:",
	text: "it goes back to the builder, gets fixed and retested.",
	link: { text: "See the two ways back", href: `${WORKFLOW_HREF}#kickback` },
} as const;

/*
 * The workflow drawing: four swim lanes, fourteen steps, read left to
 * right, drawn in one inline SVG at the mockup's coordinates. Each step
 * is centred at x in its lane; each line is the mockup's path. Where a
 * step is drawn and where a line goes are both data, so the unit gate
 * can check every line joins two steps and every link has a target.
 */
export type StepShape = "terminator" | "step" | "decision";

export interface WorkflowStep {
	readonly id: string;
	readonly number: number;
	readonly lane: LaneId;
	readonly shape: StepShape;
	/** The label, one or two lines. */
	readonly lines: readonly string[];
	readonly who?: string;
	/** The centre of the shape, left to right. */
	readonly x: number;
}

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
	{
		id: "step-1",
		number: 1,
		lane: "scrum",
		shape: "terminator",
		lines: ["Sprint", "planning"],
		x: 280,
	},
	{
		id: "step-2",
		number: 2,
		lane: "scrum",
		shape: "step",
		lines: ["Create fix version", "(select tickets)"],
		x: 420,
	},
	{
		id: "step-build",
		number: 3,
		lane: "dev",
		shape: "step",
		lines: ["Build", "the work"],
		who: "Ice, Devon",
		x: 560,
	},
	{
		id: "step-qa",
		number: 4,
		lane: "qa",
		shape: "decision",
		lines: ["QA", "passes?"],
		who: "Nova",
		x: 700,
	},
	{
		id: "step-otto",
		number: 5,
		lane: "qa",
		shape: "step",
		lines: ["Review customer", "commitments"],
		who: "Otto",
		x: 840,
	},
	{
		id: "step-html",
		number: 6,
		lane: "qa",
		shape: "step",
		lines: ["Review the", "pages in HTML"],
		who: "Keoni",
		x: 980,
	},
	{
		id: "step-rm",
		number: 7,
		lane: "rm",
		shape: "decision",
		lines: ["RM review:", "go?"],
		who: "Keoni",
		x: 1120,
	},
	{
		id: "step-merge",
		number: 8,
		lane: "rm",
		shape: "step",
		lines: ["Merge", "to main"],
		who: "Keoni",
		x: 1260,
	},
	{
		id: "step-run",
		number: 9,
		lane: "dev",
		shape: "step",
		lines: ["Run the build", "and deploy"],
		who: "Devon",
		x: 1400,
	},
	{
		id: "step-tech",
		number: 10,
		lane: "dev",
		shape: "decision",
		lines: ["Tech checkout", "clear?"],
		who: "Devon",
		x: 1560,
	},
	{
		id: "step-business",
		number: 11,
		lane: "scrum",
		shape: "decision",
		lines: ["Business", "checkout clear?"],
		who: "Luna",
		x: 1760,
	},
	{
		id: "step-roll",
		number: 12,
		lane: "dev",
		shape: "step",
		lines: ["Roll back"],
		who: "Devon",
		x: 1800,
	},
	{
		id: "step-close",
		number: 13,
		lane: "rm",
		shape: "step",
		lines: ["Close", "ticket"],
		who: "Keoni",
		x: 2010,
	},
	{
		id: "step-post",
		number: 14,
		lane: "rm",
		shape: "terminator",
		lines: ["Post-mortem", "next day"],
		x: 2150,
	},
];

/** "forward" is the way on (out of a diamond, yes); "kickback" goes back. */
export type WorkflowLineKind = "forward" | "kickback";

export interface WorkflowLine {
	readonly from: string;
	readonly to: string;
	readonly kind: WorkflowLineKind;
	/** The SVG path, in the drawing's coordinates. */
	readonly d: string;
	readonly label?: {
		readonly text: string;
		readonly x: number;
		readonly y: number;
		readonly anchor: "start" | "end";
	};
}

export const WORKFLOW_LINES: readonly WorkflowLine[] = [
	{ from: "step-1", to: "step-2", kind: "forward", d: "M340 99 H360" },
	{ from: "step-2", to: "step-build", kind: "forward", d: "M480 99 H560 V202" },
	{
		from: "step-build",
		to: "step-qa",
		kind: "forward",
		d: "M620 229 H700 V315",
	},
	{ from: "step-qa", to: "step-otto", kind: "forward", d: "M764 359 H780" },
	{ from: "step-otto", to: "step-html", kind: "forward", d: "M900 359 H920" },
	{
		from: "step-html",
		to: "step-rm",
		kind: "forward",
		d: "M1040 359 H1120 V445",
	},
	{ from: "step-rm", to: "step-merge", kind: "forward", d: "M1184 489 H1200" },
	{
		from: "step-merge",
		to: "step-run",
		kind: "forward",
		d: "M1320 489 H1360 V256",
	},
	{ from: "step-run", to: "step-tech", kind: "forward", d: "M1460 229 H1496" },
	{
		from: "step-tech",
		to: "step-business",
		kind: "forward",
		d: "M1560 185 V99 H1696",
	},
	{
		from: "step-tech",
		to: "step-roll",
		kind: "kickback",
		d: "M1624 229 H1740",
		label: { text: "Fails: roll back", x: 1634, y: 221, anchor: "start" },
	},
	{
		from: "step-business",
		to: "step-roll",
		kind: "kickback",
		d: "M1824 99 H1840 V202",
		label: { text: "Fails: roll back", x: 1832, y: 184, anchor: "end" },
	},
	{
		from: "step-business",
		to: "step-close",
		kind: "forward",
		d: "M1760 55 V22 H1920 V489 H1950",
	},
	{
		from: "step-close",
		to: "step-post",
		kind: "forward",
		d: "M2070 489 H2090",
	},
	{
		from: "step-roll",
		to: "step-2",
		kind: "kickback",
		d: "M1860 229 H1890 V46 H440 V72",
		label: {
			text: "Rolled back: start over from the fix version",
			x: 450,
			y: 42,
			anchor: "start",
		},
	},
	{
		from: "step-qa",
		to: "step-build",
		kind: "kickback",
		d: "M636 359 H602 V256",
		label: {
			text: "Bug found: back to builder",
			x: 594,
			y: 351,
			anchor: "end",
		},
	},
	{
		from: "step-rm",
		to: "step-2",
		kind: "kickback",
		d: "M1056 489 H420 V126",
		label: {
			text: "No-go: back to the fix version",
			x: 430,
			y: 481,
			anchor: "start",
		},
	},
];

export const WORKFLOW_INTRO = {
	before:
		"Who does what, from sprint planning to the post-mortem. Read left to right. Each lane is a group on ",
	link: { text: TEAM_TITLE, href: TEAM_HREF },
	after: "; click a lane name to see who is in it.",
} as const;

export const WORKFLOW_LEGEND: readonly string[] = [
	"Oval = start or end",
	"Rounded box = a step",
	"Diamond = a decision",
	"Forward",
	"Kickback, goes back",
	"Solid arrow out of a diamond = yes",
];

/* "Two ways back", under the drawing. A box may link its first words to
   a group on the team page; "bad" and "ok" mark the way back and the
   pass. */
export interface KickbackBox {
	readonly text: string;
	readonly link?: { readonly text: string; readonly lane: LaneId };
	readonly tone?: "bad" | "ok";
}

export const KICKBACK_TITLE = "Two ways back";
export const KICKBACK_INTRO =
	"Nothing moves forward until it passes the check in front of it.";
export const KICKBACK_FLOW: readonly KickbackBox[] = [
	{ link: { text: "Builder", lane: "dev" }, text: " finishes the work" },
	{ link: { text: "Nova", lane: "qa" }, text: " tests it" },
	{
		text: "Bug found: kicked back to the builder, fixed, retested",
		tone: "bad",
	},
	{ text: "QA passes", tone: "ok" },
	{ link: { text: "Keoni", lane: "rm" }, text: " decides: go or no-go" },
	{ text: "No-go, or a checkout fails: back to the fix version", tone: "bad" },
];

/* The drawing's frame: a 34px strip over the lanes for the top label,
   four lanes 130px tall, a 200px label column. */
export const WORKFLOW_SIZE = { width: 2240, height: 560 } as const;
const LANE_TOP = 34;
const LANE_HEIGHT = 130;
const LANE_LABEL_WIDTH = 200;

/** The middle of a lane, top to bottom. */
export function laneCentre(lane: LaneId): number {
	const index = LANES.findIndex(({ id }) => id === lane);
	return LANE_TOP + LANE_HEIGHT * index + LANE_HEIGHT / 2;
}

/** What is wrong with the workflow as drawn: a line to or from a step
    that is not there, a step with no way out but the last, or a team link
    to a step that is not drawn. Empty for a sound workflow. Pure, so the
    unit gate holds the data to it. */
export function workflowProblems(
	steps: readonly WorkflowStep[],
	lines: readonly WorkflowLine[],
	team: readonly TeamMember[],
): string[] {
	const ids = new Set(steps.map(({ id }) => id));
	const problems: string[] = [];
	for (const line of lines) {
		for (const end of [line.from, line.to]) {
			if (!ids.has(end)) {
				problems.push(`a line joins ${end}, which is not drawn`);
			}
		}
	}
	const last = steps.at(-1)?.id;
	for (const step of steps) {
		if (step.id !== last && !lines.some((line) => line.from === step.id)) {
			problems.push(`${step.id} has no way out`);
		}
	}
	for (const member of team) {
		if (member.step && !ids.has(member.step.id)) {
			problems.push(
				`${member.name} links ${member.step.id}, which is not drawn`,
			);
		}
	}
	return problems;
}

/** "v0.6.0" for "0.6.0". */
export function versionLabel(version: string): string {
	return `v${version}`;
}

/** The first seven characters of the commit, as git abbreviates it. */
export function shortCommit(commit: string): string {
	return commit.slice(0, 7);
}

/* The freeze rule is written on the Deployment rules page (ST-081); this
   line says it in a sentence and links there. Written policy, not a check. */
export const FREEZE_LINE =
	"Freeze window: no deployments while an interview with a company is pending. This is written policy, not an automated check. See ";
export const FREEZE_LINK_TEXT = "Deployment rules";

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
		h(
			"p",
			{ class: "freeze", "data-testid": "freeze" },
			FREEZE_LINE,
			h("a", { href: DEPLOYMENT_RULES_HREF }, FREEZE_LINK_TEXT),
			".",
		),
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

/** A lead paragraph with each of its links' words made the link: the
    text between them as text, in order. Each link's words are looked for
    after the one before, so the same words earlier in the paragraph are
    not linked by mistake; tests/main.test.ts checks each appears once. */
export function paragraphWithLinks(
	text: string,
	items: readonly LeadLink[],
): Child[] {
	const out: Child[] = [];
	let from = 0;
	for (const { id, text: words, href } of items) {
		const at = text.indexOf(words, from);
		if (at < 0) {
			continue;
		}
		out.push(text.slice(from, at), h("a", { href, "data-testid": id }, words));
		from = at + words.length;
	}
	out.push(text.slice(from));
	return out.filter((part) => part !== "");
}

/** The landing page: the title, the lead as three headed paragraphs (the
    body-links rework) and the byline, nothing else. Every way off the
    page but the footer's is a link in the lead's prose. No full commit
    hash: the build line lives with the live check, and the footer shows
    only the short commit. */
export function renderLanding(root: HTMLElement): void {
	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, TITLE),
			h(
				"div",
				{ class: "faq", "data-testid": "lead" },
				...LEAD_SECTIONS.map(({ id, title, text, links: items }) =>
					h(
						"section",
						{
							class: "faq-item",
							"aria-labelledby": `lead-${id}-title`,
							"data-testid": `lead-${id}`,
						},
						h("h2", { id: `lead-${id}-title` }, title),
						h("p", {}, ...paragraphWithLinks(text, items)),
						...(id === "workflow"
							? [
									h("div", {
										id: WORKFLOW_INLINE_ID,
										class: "faq-workflow",
										hidden: "",
										"data-testid": "lead-workflow-panel",
									}),
								]
							: []),
					),
				),
			),
			h("p", { class: "byline", "data-testid": "byline" }, BYLINE),
		),
	);
	wireWorkflowToggle(root);
}

/** Iteration 2, Sprint 1: the lead's "release workflow" link opens and
    closes the swim-lane right under its paragraph. The link keeps its
    address (the workflow page), so a middle click or a reader without
    scripts still gets the page; a plain click toggles the drawing, which
    is drawn the first time it opens. The same address with the panel's
    id as its fragment (#release-workflow) opens it on load. */
function wireWorkflowToggle(root: HTMLElement): void {
	const link = root.querySelector<HTMLAnchorElement>(
		`[data-testid='${LEAD_LINK.id}']`,
	);
	const panel = root.querySelector<HTMLElement>(`#${WORKFLOW_INLINE_ID}`);
	if (!link || !panel) {
		return;
	}
	link.setAttribute("aria-controls", WORKFLOW_INLINE_ID);
	link.setAttribute("aria-expanded", "false");
	const set = (open: boolean) => {
		if (open && panel.childElementCount === 0) {
			panel.append(
				...renderWorkflowBoard(),
				h(
					"p",
					{ class: "faq-workflow-page" },
					h(
						"a",
						{
							href: WORKFLOW_HREF,
							"data-testid": "lead-workflow-page-link",
						},
						WORKFLOW_FULL_PAGE_TEXT,
					),
				),
			);
		}
		panel.hidden = !open;
		link.setAttribute("aria-expanded", String(open));
	};
	link.addEventListener("click", (event) => {
		if (
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.button !== 0
		) {
			return;
		}
		event.preventDefault();
		set(panel.hidden);
	});
	const openOnFragment = () => {
		if (location.hash === `#${WORKFLOW_INLINE_ID}`) {
			set(true);
		}
	};
	openOnFragment();
	window.addEventListener("hashchange", openOnFragment);
}

/** The deployment rules page (ST-025, rewritten in Sprint 8): its h1,
    centred, then each list under its heading, left aligned. The way back
    to the landing page is in the footer, as on the detail page. */
export function renderDeploymentRulesPage(root: HTMLElement): void {
	root.replaceChildren(
		h(
			"header",
			{ class: "intro intro--centred" },
			h("h1", {}, DEPLOYMENT_RULES_HEADING),
		),
		...DEPLOYMENT_RULES.map(({ id, title, intro, rules }) =>
			h(
				"section",
				{
					class: "rules",
					"aria-labelledby": `rules-${id}-title`,
					"data-testid": `rules-${id}`,
				},
				h("h2", { id: `rules-${id}-title` }, title),
				...(intro
					? [h("p", { "data-testid": `rules-${id}-intro` }, intro)]
					: []),
				h(
					"ul",
					{ class: "rule-list" },
					...rules.map((rule) => h("li", {}, rule)),
				),
			),
		),
	);
}

/** The team page (Sprint 8): its h1 and intro, then one group per lane,
    each with its link to the lane on the workflow page and, per person,
    the name, the role and a link to their step. */
export function renderTeamPage(root: HTMLElement): void {
	const group = (lane: Lane): HTMLElement => {
		const titleId = `team-${lane.id}-title`;
		const people = TEAM.filter((member) => member.lane === lane.id);
		return h(
			"section",
			{
				class: `team-group lane--${lane.id}`,
				id: lane.id,
				"aria-labelledby": titleId,
				"data-testid": `team-${lane.id}`,
			},
			h(
				"div",
				{ class: "team-group-head" },
				h("h2", { id: titleId }, lane.name),
				h(
					"a",
					{
						href: `${WORKFLOW_HREF}#lane-${lane.id}`,
						"data-testid": `team-lane-link-${lane.id}`,
					},
					LANE_LINK_TEXT,
					visuallyHidden(` (${lane.name})`),
				),
			),
			h("p", { class: "team-group-about" }, lane.about),
			h(
				"ul",
				{ class: "team-people" },
				...people.map((member) =>
					h(
						"li",
						{ class: "team-person", "data-testid": "team-person" },
						h("strong", {}, member.name),
						h("span", { class: "team-role" }, member.role),
						...(member.step
							? [
									h(
										"a",
										{ href: `${WORKFLOW_HREF}#${member.step.id}` },
										member.step.text,
									),
								]
							: []),
					),
				),
			),
			...(lane.id === "qa"
				? [
						h(
							"p",
							{ class: "team-loop", "data-testid": "team-loop" },
							h("strong", {}, QA_LOOP.lead),
							` ${QA_LOOP.text} `,
							h("a", { href: QA_LOOP.link.href }, QA_LOOP.link.text),
						),
					]
				: []),
		);
	};

	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, TEAM_TITLE),
			h("p", { class: "lead", "data-testid": "team-intro" }, TEAM_INTRO),
		),
		h("div", { class: "team-groups" }, ...LANES.map(group)),
	);
}

/*
 * The onboarding page (Iteration 2, Sprint 2): "Welcome to the scrum team",
 * for a new team member or agent on day one. Top level only, in plain
 * language, the way we work: not specific to this site, to release
 * management or to developers. Styled like the landing page (a title, then
 * headed paragraphs). The wording is a DRAFT for Keoni to correct; it
 * states the intended business and tech checkouts, which Sprint 3 builds
 * and then corrects here if the build differs. The templates it links are
 * served from docs/intake/ (vite.config.ts lists them as inputs).
 */
export const ONBOARDING_TITLE = "Welcome to the scrum team";
export const BUG_TEMPLATE_HREF = "docs/intake/bug-template.html";
export const STORY_TEMPLATE_HREF = "docs/intake/story-template.html";
export const EPIC_TEMPLATE_HREF = "docs/intake/epic-template.html";
export const FIELD_GUIDE_HREF = "docs/intake/field-guide.html";

export interface OnboardingTable {
	readonly head: readonly string[];
	readonly rows: readonly (readonly string[])[];
}

export interface OnboardingSection {
	readonly id: string;
	readonly title: string;
	/** Paragraphs, link words included, as a reader sees them. */
	readonly paragraphs: readonly string[];
	/** The links in the paragraphs, in reading order. */
	readonly links: readonly LeadLink[];
	readonly table?: OnboardingTable;
	/** A numbered list after the table, with the sentence that leads it. */
	readonly stepsLead?: string;
	readonly steps?: readonly string[];
	/** An info panel, as in a team wiki page. */
	readonly note?: { readonly label: string; readonly text: string };
}

/* The copy is a DRAFT for Keoni to correct. Mira wrote it; Otto checked the
   release facts and Niko the Scrum words (Iteration 2, Sprint 2). Scrum
   terms are the Scrum Guide's. The flow is our own short version, and the
   page says so. */
export const ONBOARDING_SUMMARY =
	"How our scrum team plans a sprint, moves work from backlog to production, and closes out a release, and where to start on your first day.";

export const ONBOARDING_SECTIONS: readonly OnboardingSection[] = [
	{
		id: "welcome",
		title: "Welcome",
		paragraphs: [
			"Welcome to the team. You might be a person or an AI agent. Either way, you are joining a scrum team that works in short sprints and ships one release at a time. Keoni is our release manager. He also holds the product owner and stakeholder roles until our team expands. He sets the goal for each sprint, decides what matters most in the backlog, and approves every release before it reaches production.",
			"Use your first day to read, not to ship. Read this page from top to bottom, open the three templates linked below, and take any questions to Keoni. Nobody expects you to know the tools yet.",
		],
		links: [],
		note: {
			label: "Info",
			text: "You will get your first work at sprint planning. Until then, you do not need to pick anything up on your own. This page describes the process we intend to run; parts of it are not built yet, and the notes say which.",
		},
	},
	{
		id: "planning",
		title: "This is how our scrum teams plan",
		paragraphs: [
			"We work in sprints, and we group sprints into iterations, so you will see names like Iteration 2, Sprint 1. Every sprint opens with sprint planning. Keoni sets the sprint goal and the scope. Then we pull two lists from the product backlog: the bugs to fix and the stories for the next release. Keoni sets the priority, so the order of the backlog is his call.",
			"What we agree at planning becomes the sprint backlog. No work starts before planning. Nothing joins the sprint midway: if priorities change, Keoni and the team agree the scope without breaking the sprint goal. At the close of each sprint, Keoni reviews what shipped. During the sprint we hold a daily stand-up, a short check-in on what each of us did, what we do next and what is blocking us.",
		],
		links: [],
		table: {
			head: ["Term", "What it means here"],
			rows: [
				[
					"Product backlog",
					"Every bug and story waiting to be done, in Keoni's priority order",
				],
				["Sprint goal", "The one outcome Keoni sets for the sprint"],
				[
					"Daily stand-up",
					"A short daily check-in: what you did, what you do next, what is blocking you",
				],
				["Sprint backlog", "The bugs and stories we commit to at planning"],
				[
					"Iteration",
					"A run of several sprints, named Iteration 2, Iteration 3 and so on",
				],
			],
		},
		note: {
			label: "Note",
			text: "In SAFe, an iteration and a sprint mean the same thing. Here, an iteration is a run of several sprints.",
		},
	},
	{
		id: "flow",
		title: "How work flows",
		paragraphs: [
			"Every story and every bug moves through the same four steps. Scrum does not prescribe these steps. They are our own short version, and each one lines up with a Scrum event or artifact.",
		],
		links: [],
		table: {
			head: ["Step", "What happens", "In Scrum terms"],
			rows: [
				[
					"1. Pull it in",
					"Stories and bugs are chosen at sprint planning",
					"Sprint Planning; the work becomes the Sprint Backlog",
				],
				[
					"2. Work it",
					"The owner builds the story or fixes the bug",
					"The Sprint",
				],
				[
					"3. QA it",
					"Someone other than the builder checks the work against its acceptance criteria, or confirms the bug is gone. A failed check sends it back to step 2.",
					"Acceptance criteria and the Definition of Done",
				],
				[
					"4. Release it",
					"Keoni gives the go or no go, then the work is merged, released and deployed",
					"Deploying the Increment",
				],
			],
		},
		note: {
			label: "Info",
			text: "Work is done when it passes QA, the tech checkout and the business checkout. That is our Definition of Done, and it applies to every story and bug, apart from each one's own acceptance criteria.",
		},
		stepsLead: "The full workflow behind the four steps, in order:",
		steps: [
			"Sprint planning",
			"Create the fix version: the set of tickets chosen to ship together in one release",
			"Build the work",
			"QA passes? If not, it goes back to build",
			"Review customer commitments",
			"Review the pages in HTML",
			"Release manager review: go or no go",
			"Merge to main",
			"Run the build and deploy",
			"Tech checkout",
			"Business checkout, once the tech checkout is clear",
			"Roll back, if either checkout fails",
			"Close the ticket",
			"Post-mortem, the next day, after every release",
		],
	},
	{
		id: "bug",
		title: "How to write a bug",
		paragraphs: [
			"One bug, one form. Start with how to see it: the steps, beginning from a link or a version. Then say what you expected and what happened instead. Rate it from 1 (most severe) to 4, and say whether it blocks the release. QA writes bugs and the business analyst files them. Use the bug template.",
		],
		links: [
			{
				id: "onboarding-bug-link",
				text: "bug template",
				href: BUG_TEMPLATE_HREF,
			},
		],
	},
	{
		id: "story",
		title: "How to write a story or an epic",
		paragraphs: [
			"A story is one piece of work that can be built, tested and shipped on its own. It says who wants it, what they want and why. It also lists acceptance criteria, which are checks that either pass or fail. An epic is a bigger goal that we split into stories. The business analyst writes stories with Keoni. Use the story template or the epic template.",
		],
		links: [
			{
				id: "onboarding-story-link",
				text: "story template",
				href: STORY_TEMPLATE_HREF,
			},
			{
				id: "onboarding-epic-link",
				text: "epic template",
				href: EPIC_TEMPLATE_HREF,
			},
		],
	},
	{
		id: "after",
		title: "After a release: checkouts and post-mortem",
		paragraphs: [
			"A release is not finished when it deploys. Once it is live, two checkouts and a smoke check close it out. A post-mortem follows after every release.",
		],
		links: [],
		table: {
			head: ["Check", "Who and what"],
			rows: [
				[
					"Tech checkout",
					"Confirms the automated checks were green and the live site runs the exact version and commit we released",
				],
				[
					"Business checkout",
					"The business analyst checks the live site, confirms the change does what the story asked for, and sends sign-off",
				],
				[
					"Production smoke check",
					"The business analyst runs a quick check of the live site after each release",
				],
				[
					"Post-mortem",
					"After every release, the next day: what happened, why, and what we change",
				],
			],
		},
		note: {
			label: "Note",
			text: "Status: this is the intended process. The tech checkout is recorded on the release pull request. The business analyst does the business checkout and the smoke check by hand, after the release is live. The post-mortem is not built yet. Two other things already exist: an automated smoke check runs against the live site after every deploy, and if a deploy goes wrong we roll back by running the deploy workflow again on an older release, which Keoni approves.",
		},
	},
];

/* The index (ST-049, Iteration 2, Sprint 2): the team and the templates in
   one list. The team page already names every agent and role, so it is
   linked, not copied: which agents are listed stays that page's call. The
   intake form is not listed: it stays on file, not linked from the site. */
export const ONBOARDING_INDEX_TITLE = "Index: the team and the templates";
export const ONBOARDING_INDEX: readonly LeadLink[] = [
	{ id: "onboarding-index-team", text: "The team", href: TEAM_HREF },
	{
		id: "onboarding-index-bug",
		text: "Bug template",
		href: BUG_TEMPLATE_HREF,
	},
	{
		id: "onboarding-index-story",
		text: "Story template",
		href: STORY_TEMPLATE_HREF,
	},
	{
		id: "onboarding-index-epic",
		text: "Epic template",
		href: EPIC_TEMPLATE_HREF,
	},
	{
		id: "onboarding-index-field-guide",
		text: "Field guide",
		href: FIELD_GUIDE_HREF,
	},
];

export function renderOnboardingPage(root: HTMLElement): void {
	const sectionId = (id: string) => `onboarding-${id}-title`;
	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", {}, ONBOARDING_TITLE),
			h(
				"p",
				{ class: "onboarding-summary", "data-testid": "onboarding-summary" },
				ONBOARDING_SUMMARY,
			),
			h(
				"nav",
				{ class: "onboarding-contents", "aria-label": "On this page" },
				h("p", { class: "onboarding-contents-title" }, "Contents"),
				h(
					"ol",
					{ "data-testid": "onboarding-contents" },
					...ONBOARDING_SECTIONS.map(({ id, title }) =>
						h("li", {}, h("a", { href: `#${sectionId(id)}` }, title)),
					),
				),
			),
			h(
				"div",
				{ class: "faq", "data-testid": "onboarding" },
				...ONBOARDING_SECTIONS.map(
					({
						id,
						title,
						paragraphs,
						links: items,
						table,
						stepsLead,
						steps,
						note,
					}) => {
						let from = 0;
						return h(
							"section",
							{
								class: "faq-item",
								"aria-labelledby": sectionId(id),
								"data-testid": `onboarding-${id}`,
							},
							h("h2", { id: sectionId(id) }, title),
							...paragraphs.map((text) => {
								const here = items.filter(
									(item, index) => index >= from && text.includes(item.text),
								);
								from += here.length;
								return h("p", {}, ...paragraphWithLinks(text, here));
							}),
							...(table
								? [
										h(
											"table",
											{ class: "onboarding-table" },
											h(
												"thead",
												{},
												h(
													"tr",
													{},
													...table.head.map((cell) =>
														h("th", { scope: "col" }, cell),
													),
												),
											),
											h(
												"tbody",
												{},
												...table.rows.map((row) =>
													h(
														"tr",
														{},
														...row.map((cell, index) =>
															index === 0
																? h("th", { scope: "row" }, cell)
																: h("td", {}, cell),
														),
													),
												),
											),
										),
									]
								: []),
							...(steps
								? [
										h("p", {}, stepsLead ?? ""),
										h(
											"ol",
											{ class: "onboarding-steps" },
											...steps.map((step) => h("li", {}, step)),
										),
									]
								: []),
							...(note
								? [
										h(
											"p",
											{ class: "onboarding-note" },
											h("strong", {}, `${note.label}: `),
											note.text,
										),
									]
								: []),
						);
					},
				),
				h(
					"section",
					{
						class: "faq-item",
						"aria-labelledby": "onboarding-index-title",
						"data-testid": "onboarding-index",
					},
					h("h2", { id: "onboarding-index-title" }, ONBOARDING_INDEX_TITLE),
					h(
						"ul",
						{ class: "onboarding-index" },
						...ONBOARDING_INDEX.map(({ id, text, href }) =>
							h("li", {}, h("a", { href, "data-testid": id }, text)),
						),
					),
				),
			),
		),
	);
}

function svg<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Readonly<Record<string, string | number>> = {},
	...children: (Node | string)[]
): SVGElementTagNameMap[K] {
	const node = document.createElementNS(SVG_NS, tag);
	for (const [name, value] of Object.entries(attrs)) {
		node.setAttribute(name, String(value));
	}
	node.append(...children);
	return node;
}

const SHAPE_SAID: Record<StepShape, string> = {
	terminator: "start or end",
	step: "step",
	decision: "decision",
};

/* One step: its shape, its number, its label and who does it. A group
   with role="img" and a label that says all of it, so a screen reader
   reads each step once, in order, as one sentence. */
function renderWorkflowStep(step: WorkflowStep): SVGGElement {
	const cy = laneCentre(step.lane);
	const { x } = step;
	const shape =
		step.shape === "terminator"
			? svg("ellipse", { cx: x, cy, rx: 60, ry: 25, class: "wf-shape" })
			: step.shape === "decision"
				? svg("polygon", {
						points: `${x},${cy - 44} ${x + 64},${cy} ${x},${cy + 44} ${x - 64},${cy}`,
						class: "wf-shape",
					})
				: svg("rect", {
						x: x - 60,
						y: cy - 27,
						width: 120,
						height: 54,
						rx: 10,
						class: "wf-shape",
					});
	const first = step.lines.length > 1 ? cy - 3 : cy + 4;
	const whoY = step.shape === "decision" ? cy + 58 : cy + 41;
	const label = `Step ${step.number}, ${SHAPE_SAID[step.shape]}: ${step.lines.join(" ")}${step.who ? `. ${step.who}` : ""}.`;
	return svg(
		"g",
		{
			id: step.id,
			class: `wf-step lane--${step.lane}`,
			role: "img",
			"aria-label": label,
			"data-shape": step.shape,
		},
		shape,
		...step.lines.map((line, index) =>
			svg(
				"text",
				{ x, y: first + index * 14, "text-anchor": "middle", class: "wf-text" },
				line,
			),
		),
		...(step.who
			? [
					svg(
						"text",
						{ x, y: whoY, "text-anchor": "middle", class: "wf-who" },
						step.who,
					),
				]
			: []),
	);
}

/* The swim lanes, the lines and the steps, as the mockup draws them. The
   lane labels link to their group on the team page. */
function renderWorkflowDrawing(): SVGSVGElement {
	const { width, height } = WORKFLOW_SIZE;
	const head = (kind: WorkflowLineKind) =>
		svg(
			"marker",
			{
				id: `wf-head-${kind}`,
				viewBox: "0 0 10 10",
				refX: 9,
				refY: 5,
				markerWidth: 7,
				markerHeight: 7,
				orient: "auto-start-reverse",
			},
			svg("path", { d: "M0 0L10 5L0 10z", class: `wf-head wf-head--${kind}` }),
		);
	const lanes = LANES.flatMap((lane, index) => {
		const y = LANE_TOP + LANE_HEIGHT * index;
		return [
			svg("rect", {
				x: 0,
				y,
				width,
				height: LANE_HEIGHT,
				class: `wf-band lane--${lane.id}`,
				"aria-hidden": "true",
			}),
			svg(
				"g",
				{ id: `lane-${lane.id}`, class: `wf-lane lane--${lane.id}` },
				svg(
					"a",
					{
						href: `${TEAM_HREF}#${lane.id}`,
						"data-testid": `wf-lane-link-${lane.id}`,
					},
					svg("rect", {
						x: 0,
						y,
						width: LANE_LABEL_WIDTH,
						height: LANE_HEIGHT,
						class: "wf-lane-label",
					}),
					svg("text", { x: 14, y: y + 61, class: "wf-lane-name" }, lane.name),
					...(lane.label
						? [
								svg(
									"text",
									{
										x: 14,
										y: y + 81,
										class: "wf-lane-sub",
										"data-testid": "wf-lane-sub",
									},
									lane.label,
								),
							]
						: []),
				),
			),
		];
	});
	const lines = WORKFLOW_LINES.map((line) =>
		svg(
			"g",
			{ class: `wf-line wf-line--${line.kind}`, "data-kind": line.kind },
			svg("path", {
				d: line.d,
				class: "wf-path",
				"marker-end": `url(#wf-head-${line.kind})`,
				"aria-hidden": "true",
			}),
			...(line.label
				? [
						svg(
							"text",
							{
								x: line.label.x,
								y: line.label.y,
								"text-anchor": line.label.anchor,
								class: "wf-line-label",
							},
							line.label.text,
						),
					]
				: []),
		),
	);
	return svg(
		"svg",
		{
			viewBox: `0 0 ${width} ${height}`,
			width,
			height,
			role: "group",
			"aria-labelledby": "workflow-title",
			"data-testid": "workflow-drawing",
		},
		svg("defs", {}, head("forward"), head("kickback")),
		...lanes,
		...lines,
		...WORKFLOW_STEPS.map(renderWorkflowStep),
	);
}

/** The legend and the scrolling board with the swim-lane drawing: the
    workflow page's, and the landing page's panel (Iteration 2, Sprint 1).
    One drawing to a page: its ids (step-*, wf-head-*) are not repeated. */
function renderWorkflowBoard(): HTMLElement[] {
	return [
		h(
			"ul",
			{ class: "wf-legend", "data-testid": "workflow-legend" },
			...WORKFLOW_LEGEND.map((entry) =>
				h(
					"li",
					entry === "Forward"
						? { class: "wf-key wf-key--forward" }
						: entry.startsWith("Kickback")
							? { class: "wf-key wf-key--kickback" }
							: {},
					entry,
				),
			),
		),
		h(
			"div",
			{
				class: "wf-board",
				role: "region",
				"aria-label": "Release workflow swim lanes, scrolls sideways",
				tabindex: "0",
			},
			renderWorkflowDrawing(),
		),
	];
}

/** The workflow page (Sprint 8): its h1 and intro, the legend, the swim
    lanes in a board that scrolls sideways on its own (the page does not),
    and the two ways back. */
export function renderWorkflowPage(root: HTMLElement): void {
	root.replaceChildren(
		h(
			"header",
			{ class: "intro" },
			h("h1", { id: "workflow-title" }, WORKFLOW_TITLE),
			h(
				"p",
				{ class: "lead", "data-testid": "workflow-intro" },
				WORKFLOW_INTRO.before,
				h("a", { href: WORKFLOW_INTRO.link.href }, WORKFLOW_INTRO.link.text),
				WORKFLOW_INTRO.after,
			),
		),
		...renderWorkflowBoard(),
		h(
			"section",
			{
				id: "kickback",
				class: "wf-kickback",
				"aria-labelledby": "kickback-title",
				"data-testid": "kickback",
			},
			h("h2", { id: "kickback-title" }, KICKBACK_TITLE),
			h("p", {}, KICKBACK_INTRO),
			h(
				"ol",
				{ class: "wf-flow" },
				...KICKBACK_FLOW.map((box, index) =>
					h(
						"li",
						{ class: box.tone ? `wf-box wf-box--${box.tone}` : "wf-box" },
						...(box.link
							? [
									h(
										"a",
										{ href: `${TEAM_HREF}#${box.link.lane}` },
										box.link.text,
									),
								]
							: []),
						box.text,
						...(index < KICKBACK_FLOW.length - 1
							? [h("span", { class: "wf-arrow", "aria-hidden": "true" }, "→")]
							: []),
					),
				),
			),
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
	const dialog = renderContactDialog();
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
		dialog,
	);
	const contact = header.querySelector("[data-testid='header-contact-link']");
	contact?.setAttribute("aria-haspopup", "dialog");
	contact?.addEventListener("click", (event) => {
		event.preventDefault();
		dialog.showModal();
	});
}

/* The Contact pop-up (ST-103). A modal dialog, so Esc closes it and focus
   goes back to Contact without any code here. */
function renderContactDialog(): HTMLDialogElement {
	return h(
		"dialog",
		{
			class: "contact-dialog",
			"aria-labelledby": "contact-title",
			"data-testid": "contact-dialog",
		},
		h("p", { class: "contact-title", id: "contact-title" }, "Contact"),
		h("p", {}, `Email: ${CONTACT_EMAIL}`),
		h("p", {}, `Phone: ${CONTACT_PHONE}`),
		h("form", { method: "dialog" }, h("button", {}, "Close")),
	);
}

/**
 * The site footer (ST-010, universal since ST-036, slim since the
 * body-links rework), the same on every page but for its first link. At
 * the left, the colophon: the version and the short commit, as the build
 * indicator (ST-036 drops the owner name and the copyright line from every
 * footer, on both sites, but keeps the commit next to the version). At the
 * right edge, three grey links, like the footer on the portfolio site's
 * home and QA pages: the detail page from the landing page ("Details")
 * or the way back from every other page ("Back to summary"), then the
 * runbook and the releases. The team, the workflow, the deployment
 * pipeline, the deployment rules and the repository are linked from the
 * landing page's lead instead (LEAD_SECTIONS). The commit is aria-hidden:
 * a screen reader would otherwise read seven characters of noise. Nothing
 * but the seven characters goes in its element, and the separators are
 * CSS, so copying a highlighted commit pastes exactly those seven
 * characters.
 */
export function renderFooter(
	footer: HTMLElement,
	page: PageName,
	build: FooterBuild,
): void {
	/* The templates sit two folders down (docs/intake/), so their way back
	   to the landing page climbs out of them. */
	const between =
		page === "landing"
			? { id: "detail-link", text: DETAIL_LINK_TEXT, href: DETAIL_HREF }
			: {
					id: "landing-link",
					text: LANDING_LINK_TEXT,
					href: page === "template" ? "../../" : LANDING_HREF,
				};

	/* A space between the version and the commit, so the footer's text
	   reads as words to a screen reader and to textContent. In the flex
	   row it takes no room. */
	const spaced = (...items: Node[]): Child[] =>
		items.flatMap((item, index) => (index === 0 ? [item] : [" ", item]));

	footer.replaceChildren(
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
		h(
			"nav",
			{ "aria-label": "Site" },
			h(
				"ul",
				{ class: "footer-nav", "data-testid": "footer-links" },
				...[between, ...FOOTER_LINKS].map(({ id, text, href }) =>
					h("li", {}, h("a", { href, "data-testid": id }, text)),
				),
			),
		),
	);
}

export const RELEASE_REPORT_TITLE = "Release report";
export const RELEASE_REPORT_INTRO =
	"Every release of this site, counted from GitHub when the site is built. A feature release adds something; a fix release repairs it.";
export const RELEASE_REPORT_NO_DATA =
	"Release data is added when the site is built.";

/* The stacked bars, one a week: feature releases from the baseline, fix
   releases on top, each bar's total above it. */
function renderReleaseChart(weeks: ReleaseReport["weeks"]): SVGSVGElement {
	const slot = 90;
	const height = 240;
	const base = height - 30;
	const width = slot * weeks.length;
	const most = Math.max(...weeks.map(({ feature, fix }) => feature + fix), 1);
	const unit = (base - 24) / most;
	const bars = weeks.flatMap((week, index) => {
		const x = index * slot + (slot - 40) / 2;
		const middle = x + 20;
		const feature = week.feature * unit;
		const fix = week.fix * unit;
		const total = week.feature + week.fix;
		return [
			svg("rect", {
				x,
				y: base - feature,
				width: 40,
				height: feature,
				class: "report-bar report-bar--feature",
			}),
			svg("rect", {
				x,
				y: base - feature - fix,
				width: 40,
				height: fix,
				class: "report-bar report-bar--fix",
			}),
			svg(
				"text",
				{
					x: middle,
					y: base - feature - fix - 6,
					"text-anchor": "middle",
					class: "report-count",
				},
				String(total),
			),
			svg(
				"text",
				{
					x: middle,
					y: height - 10,
					"text-anchor": "middle",
					class: "report-week",
				},
				week.start.slice(5),
			),
		];
	});
	const said = weeks
		.map(
			({ start, feature, fix }) =>
				`Week of ${start}: ${feature} feature, ${fix} fix.`,
		)
		.join(" ");
	return svg(
		"svg",
		{
			viewBox: `0 0 ${width} ${height}`,
			width,
			height,
			role: "img",
			"aria-label": `Releases per week. ${said}`,
			"data-testid": "report-chart",
		},
		svg("line", { x1: 0, y1: base, x2: width, y2: base, class: "report-axis" }),
		...bars,
	);
}

/* The last shipped sprint's items (ST-106), each linking its own page.
   Nothing at all until a sprint with item files has shipped. */
function lastSprintSection(shipped: readonly ShippedItem[]): HTMLElement[] {
	if (shipped.length === 0) {
		return [];
	}
	return [
		h(
			"section",
			{
				class: "report-progress",
				"aria-labelledby": "report-shipped-title",
				"data-testid": "report-shipped",
			},
			h("h2", { id: "report-shipped-title" }, "Released last sprint"),
			h(
				"ul",
				{},
				...shipped.map(({ id, title, releasedIn }) =>
					h(
						"li",
						{},
						h("a", { href: `item.html?id=${id}` }, id),
						`: ${title} (${releasedIn})`,
					),
				),
			),
		),
	];
}

/* One read-only field as the templates draw it: a list for the values the
   template picks from, a box of text otherwise. */
function itemField(
	name: string,
	label: string,
	value: string,
	required: boolean,
	boxed: boolean,
): HTMLElement[] {
	const attrs = { id: name, name };
	const picked = ["status", "severity", "release_blocking"].includes(name);
	/* About 70 characters fit a line of the wide column. */
	const rows = value
		.split("\n")
		.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 70)), 0);
	const control = picked
		? h("select", { ...attrs, disabled: "" }, h("option", {}, value))
		: boxed
			? h(
					"textarea",
					{ ...attrs, readonly: "", rows: String(Math.max(2, rows)) },
					value,
				)
			: h("input", { ...attrs, readonly: "", value });
	return [
		h("label", { for: name, class: required ? "req" : "" }, label),
		control,
	];
}

/* The stories table an epic ends with. */
function epicStories(
	shipped: readonly ShippedItem[],
	epic: string,
): HTMLElement {
	const stories = shipped.filter(({ fields }) => fields.epic_id === epic);
	const row = (cell: "th" | "td", values: readonly string[]) =>
		h("tr", {}, ...values.map((value) => h(cell, {}, value)));
	return h(
		"fieldset",
		{},
		h("legend", {}, "Stories"),
		h(
			"table",
			{},
			h("thead", {}, row("th", ["Story ID", "Title", "Status", "Release"])),
			h(
				"tbody",
				{},
				...stories.map(({ id, title, fields, releasedIn }) =>
					row("td", [id, title, fields.status ?? NOT_RECORDED, releasedIn]),
				),
			),
		),
	);
}

/** One bug, story or epic (ST-106), laid out as its template is (ST-108). */
export function renderItemPage(
	root: HTMLElement,
	shipped: readonly ShippedItem[],
	id: string | null,
): void {
	const back = h(
		"div",
		{ class: "actions" },
		h("a", { href: "releases.html" }, "Back to the release report"),
	);
	const item = shipped.find((candidate) => candidate.id === id);
	if (!item) {
		root.replaceChildren(
			h("h1", {}, "Item not found"),
			h("p", {}, "Only the last released sprint's items have a page."),
			back,
		);
		return;
	}
	const template = TEMPLATES[item.kind];
	const fields = (list: typeof template.main, boxed: boolean) =>
		list.flatMap(([name, label]) =>
			itemField(
				name,
				label,
				item.fields[name] || NOT_RECORDED,
				template.required.includes(name),
				boxed,
			),
		);
	root.replaceChildren(
		h(
			"header",
			{ class: "band" },
			h(
				"div",
				{},
				h("h1", {}, template.heading),
				h(
					"p",
					{ class: "sub" },
					`Iteration ${item.iteration}, Sprint ${item.sprint}.`,
				),
			),
			h(
				"div",
				{ class: "idbox" },
				h("label", { for: "id", class: "req" }, template.prefix),
				h("input", {
					id: "id",
					name: "id",
					readonly: "",
					value: item.id.slice(template.prefix.length),
				}),
			),
		),
		h(
			"div",
			{ class: "layout" },
			h(
				"div",
				{ class: "main" },
				...itemField("title", "Title", item.title, true, false),
				...fields(template.main, true),
				...(item.kind === "epic" ? [epicStories(shipped, item.id)] : []),
			),
			h(
				"aside",
				{ class: "side" },
				h("h2", {}, "Details"),
				...fields(template.details, false),
			),
		),
		back,
	);
}

/** The release report (ST-102): four figures, releases per week, and the
    rollbacks and drills behind the figures. */
export function renderReleaseReportPage(
	root: HTMLElement,
	releases: readonly PublishedRelease[] | null,
	shipped: readonly ShippedItem[] = [],
): void {
	const intro = h(
		"header",
		{ class: "intro" },
		h("h1", {}, RELEASE_REPORT_TITLE),
		h("p", { class: "lead" }, RELEASE_REPORT_INTRO),
	);
	if (!releases) {
		root.replaceChildren(intro, h("p", {}, RELEASE_REPORT_NO_DATA));
		return;
	}
	const report = releaseReport(releases, ROLLBACKS);
	const figures: readonly (readonly [string, string])[] = [
		["Releases", String(report.total)],
		["Rollbacks", String(report.rollbacks)],
		["Change fail rate", `${report.failRate.toFixed(1)}%`],
		[
			"Live to rolled back",
			report.minutes === null ? "none" : `${report.minutes} min`,
		],
	];
	root.replaceChildren(
		intro,
		h(
			"dl",
			{ class: "report-figures", "data-testid": "report-figures" },
			...figures.map(([name, value]) =>
				h("div", {}, h("dt", {}, name), h("dd", {}, value)),
			),
		),
		h(
			"section",
			{ "aria-labelledby": "report-weeks-title" },
			h("h2", { id: "report-weeks-title" }, "Releases per week"),
			h(
				"ul",
				{ class: "report-legend" },
				h(
					"li",
					{ class: "report-key report-key--feature" },
					`Feature ${report.feature}`,
				),
				h("li", { class: "report-key report-key--fix" }, `Fix ${report.fix}`),
			),
			h(
				"div",
				{
					class: "report-board",
					role: "region",
					"aria-label": "Releases per week, scrolls sideways",
					tabindex: "0",
				},
				renderReleaseChart(report.weeks),
			),
		),
		...lastSprintSection(shipped),
		h(
			"section",
			{ "aria-labelledby": "report-rollbacks-title" },
			h("h2", { id: "report-rollbacks-title" }, "Rollbacks and drills"),
			h(
				"ul",
				{ "data-testid": "report-rollbacks" },
				...ROLLBACKS.map(({ date, from, to, drill }) =>
					h(
						"li",
						{},
						`${date}: ${from} back to ${to}`,
						drill ? " (drill, not counted)" : "",
					),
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
/* And the release pull requests' review record, read from the GitHub API
   (ST-053). null only outside a build: a dev server or a unit test. */
declare const __RELEASE_REVIEWS__: ReleaseReviews | null;
/* And the published releases, for the report (ST-102). null as above. */
declare const __RELEASE_LIST__: readonly PublishedRelease[] | null;
/* And the last released sprint's items (ST-106), from items/. */
declare const __ITEMS__: readonly ShippedItem[];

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
/* One script for every page; every page but the landing page marks its
   root. */
const PAGES: readonly PageName[] = [
	"template",
	"detail",
	"flowchart",
	"deployment-rules",
	"team",
	"workflow",
	"onboarding",
	"release-report",
	"item",
];
const pageName: PageName =
	PAGES.find((name) => name === root?.dataset.page) ?? "landing";
if (root && pageName === "template") {
	/* The templates under docs/intake/ and the field guide: static
	   markup in the page itself, with only the header and footer rendered. */
} else if (root && pageName === "detail") {
	renderDetail(root, {
		gates: GATES,
		releases: __RELEASES__,
		evidence: withReleaseReviews(EVIDENCE, __RELEASE_REVIEWS__),
		live: {
			build: __BUILD__,
			read: () => readServerBuild(fetch.bind(window)),
		},
	});
} else if (root && pageName === "flowchart") {
	renderFlowchartPage(root);
} else if (root && pageName === "deployment-rules") {
	renderDeploymentRulesPage(root);
} else if (root && pageName === "team") {
	renderTeamPage(root);
} else if (root && pageName === "workflow") {
	renderWorkflowPage(root);
} else if (root && pageName === "onboarding") {
	renderOnboardingPage(root);
} else if (root && pageName === "release-report") {
	renderReleaseReportPage(root, __RELEASE_LIST__, __ITEMS__);
} else if (root && pageName === "item") {
	renderItemPage(
		root,
		__ITEMS__,
		new URLSearchParams(window.location.search).get("id"),
	);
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
