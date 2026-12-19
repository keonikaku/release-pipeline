import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVIDENCE, type Evidence, REPO } from "../src/evidence";
import {
	BUG_TEMPLATE_HREF,
	type BuildId,
	BYLINE,
	builtFromLine,
	checkLive,
	compareBuild,
	comparisonLine,
	DAYTIME_WINDOW,
	DEPLOYMENT_RULES,
	DEPLOYMENT_RULES_HEADING,
	DEPLOYMENT_RULES_HREF,
	DEPLOYMENT_RULES_TITLE,
	DETAIL_HREF,
	DETAIL_LINK_TEXT,
	DETAIL_TITLE,
	EPIC_TEMPLATE_HREF,
	FIELD_GUIDE_HREF,
	FLOW_BYPASS_TEXT,
	FLOW_KEY,
	FLOW_STEPS,
	FLOWCHART,
	FLOWCHART_HREF,
	FLOWCHART_TITLE,
	FOOTER_LINKS,
	type FooterBuild,
	flowLines,
	flowProblems,
	GATES,
	type Gate,
	HEADER_LINKS,
	HEADER_NAME_LINK,
	HEADER_NAV_LABEL,
	KICKBACK_FLOW,
	LANDING_HREF,
	LANDING_LINK_TEXT,
	LANE_LINK_TEXT,
	LANES,
	LEAD_LINK,
	LEAD_SECTIONS,
	type LiveCheck,
	laneCentre,
	ONBOARDING_INDEX,
	ONBOARDING_INDEX_TITLE,
	ONBOARDING_SECTIONS,
	ONBOARDING_SUMMARY,
	ONBOARDING_TITLE,
	type PageContent,
	paragraphWithLinks,
	parseChangelog,
	type Release,
	readServerBuild,
	releaseCountLine,
	renderDeploymentRulesPage,
	renderDetail,
	renderFlowchartPage,
	renderFooter,
	renderHeader,
	renderLanding,
	renderOnboardingPage,
	renderTeamPage,
	renderWorkflowPage,
	SECTIONS,
	STORY_TEMPLATE_HREF,
	shortCommit,
	summarise,
	summaryLine,
	TEAM,
	TEAM_HREF,
	TEAM_INTRO,
	TEAM_TITLE,
	TITLE,
	versionLabel,
	WORKFLOW_HREF,
	WORKFLOW_INLINE_ID,
	WORKFLOW_LEGEND,
	WORKFLOW_LINES,
	WORKFLOW_STEPS,
	WORKFLOW_TITLE,
	workflowProblems,
} from "../src/main";

/* Every page's main, rendered, for the checks that hold on every page. */
const everyPage = (): HTMLElement[] =>
	(
		[
			renderLanding,
			renderFlowchartPage,
			renderDeploymentRulesPage,
			renderTeamPage,
			renderWorkflowPage,
			renderOnboardingPage,
			(node: HTMLElement) => renderDetail(node, content()),
		] as const
	).map((render) => {
		const node = document.createElement("main");
		render(node);
		return node;
	});

const PAGE_NAMES = [
	"landing",
	"detail",
	"flowchart",
	"deployment-rules",
	"team",
	"workflow",
	"onboarding",
	"template",
] as const;

const page: BuildId = {
	version: "1.2.3",
	commit: "a".repeat(40),
};

const RELEASES: readonly Release[] = [
	{ version: "1.2.3", date: "2026-01-02", summary: "Ship the thing" },
	{ version: "1.2.2", date: "2026-01-01", summary: "Fix the thing" },
];

const content = (overrides: Partial<PageContent> = {}): PageContent => ({
	gates: GATES,
	releases: RELEASES,
	evidence: EVIDENCE,
	live: { build: page, read: async () => page },
	...overrides,
});

const gate = (overrides: Partial<Gate> = {}): Gate => ({
	id: "lint",
	tool: "Biome",
	question: "Is this the house style?",
	trigger: "every-run",
	blocking: true,
	...overrides,
});

describe("summarise", () => {
	it("counts an empty gate set without pretending there is one", () => {
		expect(summarise([])).toEqual({
			total: 0,
			blocking: 0,
			advisory: 0,
			pullRequestOnly: 0,
		});
	});

	it("separates blocking gates from advisory ones", () => {
		const summary = summarise([
			gate({ id: "lint" }),
			gate({ id: "audit", blocking: false }),
		]);

		expect(summary.total).toBe(2);
		expect(summary.blocking).toBe(1);
		expect(summary.advisory).toBe(1);
	});

	it("counts the gates that only run on pull requests", () => {
		const summary = summarise([
			gate({ id: "lint" }),
			gate({ id: "pr-title", trigger: "pull-request" }),
		]);

		expect(summary.pullRequestOnly).toBe(1);
	});
});

describe("summaryLine", () => {
	it("reads correctly for one gate", () => {
		expect(summaryLine(summarise([gate()]))).toBe(
			"1 check on every pull request, 1 of them blocking.",
		);
	});

	it("reads correctly for several", () => {
		expect(summaryLine(summarise([gate({ id: "a" }), gate({ id: "b" })]))).toBe(
			"2 checks on every pull request, 2 of them blocking.",
		);
	});
});

describe("the declared gate set", () => {
	/* The ids are the CI job names and therefore the required status check
	   names. A duplicate or an empty one would mean the ruleset and the pipeline
	   cannot be matched up, which is the usual way this kind of setup breaks. */
	it("has unique, non-empty ids", () => {
		const ids = GATES.map((entry) => entry.id);

		expect(ids.every((id) => id.length > 0)).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("contains every gate the pipeline runs", () => {
		expect(GATES.map((entry) => entry.id)).toEqual([
			"lint",
			"typecheck",
			"test",
			"audit",
			"build",
			"e2e",
			"pr-title",
		]);
	});

	it("blocks a merge on all of them", () => {
		expect(summarise(GATES).advisory).toBe(0);
	});
});

describe("renderLanding", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	it("renders the intro and nothing else: one h1, the lead's four sections", () => {
		renderLanding(root);

		expect(
			[...root.querySelectorAll("h1")].map((node) => node.textContent),
		).toEqual([TITLE]);
		/* The body-links rework: the lead's three headed paragraphs are
		   the only sections and the only h2s. */
		expect(
			[...root.querySelectorAll("h2")].map((node) => node.textContent),
		).toEqual([
			"How we work in sprints",
			"The go/no-go gate",
			"How we deploy",
			"Join the team",
			"Release report",
			"The release workflow",
		]);
		expect(root.querySelectorAll("section")).toHaveLength(6);
		for (const section of root.querySelectorAll("section")) {
			expect(section.closest("[data-testid='lead']")).not.toBeNull();
			const heading = section.querySelector("h2");
			expect(section.getAttribute("aria-labelledby")).toBe(heading?.id);
			expect(section.querySelectorAll("p")).toHaveLength(1);
		}
	});

	it("carries the lead and the byline exactly", () => {
		renderLanding(root);

		/* The body-links rework: Keoni's words, verbatim, from the approved
		   mockup, in this order. */
		expect(TITLE).toBe("This is an ongoing release-management project.");
		const paragraphs = [...root.querySelectorAll("[data-testid='lead'] p")].map(
			(node) => node.textContent,
		);
		expect(paragraphs).toEqual([
			"This site is built, tested and deployed with GitHub Actions. I built a team of AI agents to plan, build, and ship it, and I lead them as I would a human Scrum team, working Agile in sprints. Every sprint opens with planning, where I set the goal and the scope. The agents take on stories within their defined roles, hand off to one another, and I review what ships at the close of each sprint. Eight sprints are complete. Meet the team.",
			"The final gate is mine. Every production deploy waits for my go/no-go approval, and production here means you: the page you're reading made it through each gate. What can go, and when, is set by a short list of written deployment rules, such as which changes stay out of production and when deploys are held. They are written policy, not automated checks.",
			"Every change runs through automated checks before it reaches the main branch: lint, type checks, tests, a security audit, the build and browser tests. A release bot gathers the merged changes into one release pull request, and merging that is the decision to release. The tested build is then deployed to this site by GitHub Actions and smoke-tested on the live page. If something goes wrong, the same workflow puts an older release back. The steps are drawn in the deployment pipeline, and the code and every release are in the GitHub repository.",
			"If you would like to join our team, please visit the onboarding page.",
			"See our releases so far in the release report.",
			"See the full process of my release workflow:",
		]);
		expect(paragraphs).toEqual(LEAD_SECTIONS.map(({ text }) => text));
		expect(root.querySelector("[data-testid='byline']")?.textContent).toBe(
			"Release manager and product owner: Keoni Kakugawa. Built by an AI agent team under his direction.",
		);
		expect(BYLINE).toBe(
			root.querySelector("[data-testid='byline']")?.textContent,
		);
	});

	/* The body-links rework: the links that left the footer live in the
	   lead's prose, each in its paragraph, in the same tab. "release
	   workflow" (ST-050) still goes to the workflow page, not the
	   flowchart page (Sprint 8 follow-up). */
	it("links the team and the workflow, the rules, then the pipeline and the repository", () => {
		renderLanding(root);
		const linksIn = (id: string) =>
			[...root.querySelectorAll(`[data-testid='lead-${id}'] p a`)].map((a) => ({
				id: a.getAttribute("data-testid"),
				text: a.textContent,
				href: a.getAttribute("href"),
				target: a.getAttribute("target"),
			}));

		expect(linksIn("sprints")).toEqual([
			{
				id: "lead-team-link",
				text: "the team",
				href: "team.html",
				target: null,
			},
		]);
		expect(linksIn("workflow")).toEqual([
			{
				id: LEAD_LINK.id,
				text: "release workflow",
				href: "workflow.html",
				target: null,
			},
		]);
		expect(linksIn("report")).toEqual([
			{
				id: "lead-report-link",
				text: "release report",
				href: "releases.html",
				target: null,
			},
		]);
		expect(linksIn("join")).toEqual([
			{
				id: "lead-onboarding-link",
				text: "onboarding page",
				href: "onboarding.html",
				target: null,
			},
		]);
		expect(linksIn("gate")).toEqual([
			{
				id: "lead-deployment-rules-link",
				text: "deployment rules",
				href: "deployment-rules.html",
				target: null,
			},
		]);
		expect(linksIn("deploy")).toEqual([
			{
				id: "lead-flowchart-link",
				text: "deployment pipeline",
				href: "flowchart.html",
				target: null,
			},
			{
				id: "lead-repo-link",
				text: "GitHub repository",
				href: REPO,
				target: null,
			},
		]);
		expect(root.querySelectorAll("[data-testid='lead'] a")).toHaveLength(7);
		expect(LEAD_LINK.href).not.toBe(FLOWCHART_HREF);
	});

	/* Each link's words are in its paragraph exactly once, so the link
	   lands on the words a reader sees and nowhere else. */
	it("finds each link's words once in its own paragraph", () => {
		for (const { text, links } of LEAD_SECTIONS) {
			for (const { text: words } of links) {
				expect(text.split(words)).toHaveLength(2);
			}
		}
	});

	/* Iteration 2, Sprint 1: the lead's last paragraph, "The release
	   workflow", opens the swim-lane under itself. Collapsed at first; a
	   click draws it and opens it, a second closes it; a modified click
	   is left to the browser; the page link appears with the drawing. */
	it("opens and closes the release workflow under its paragraph", () => {
		renderLanding(root);
		const link = root.querySelector<HTMLAnchorElement>(
			`[data-testid='${LEAD_LINK.id}']`,
		);
		const panel = root.querySelector<HTMLElement>(`#${WORKFLOW_INLINE_ID}`);
		expect(link?.getAttribute("aria-expanded")).toBe("false");
		expect(link?.getAttribute("aria-controls")).toBe(WORKFLOW_INLINE_ID);
		expect(panel?.hidden).toBe(true);
		expect(panel?.childElementCount).toBe(0);

		link?.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
		expect(panel?.hidden).toBe(false);
		expect(link?.getAttribute("aria-expanded")).toBe("true");
		expect(panel?.querySelectorAll(".wf-step").length).toBeGreaterThan(0);
		expect(
			panel
				?.querySelector("[data-testid='lead-workflow-page-link']")
				?.getAttribute("href"),
		).toBe("workflow.html");

		link?.dispatchEvent(new MouseEvent("click", { bubbles: true, button: 0 }));
		expect(panel?.hidden).toBe(true);
		expect(link?.getAttribute("aria-expanded")).toBe("false");

		link?.dispatchEvent(
			new MouseEvent("click", { bubbles: true, button: 0, ctrlKey: true }),
		);
		expect(panel?.hidden).toBe(true);
	});

	it("links words in order, after the link before, and skips words it cannot find", () => {
		const parts = paragraphWithLinks("a b a c", [
			{ id: "one", text: "a", href: "1.html" },
			{ id: "two", text: "a", href: "2.html" },
			{ id: "gone", text: "zz", href: "3.html" },
			{ id: "end", text: "c", href: "4.html" },
		]);
		const shown = parts.map((part) =>
			typeof part === "string"
				? part
				: `[${part.textContent}](${(part as HTMLElement).getAttribute("href")})`,
		);

		expect(shown).toEqual([
			"[a](1.html)",
			" b ",
			"[a](2.html)",
			" ",
			"[c](4.html)",
		]);
	});

	it("leaves the flowchart to its own page and the detail link to the footer", () => {
		renderLanding(root);

		expect(root.querySelector("[data-testid='rules-note']")).toBeNull();
		expect(root.querySelector("[data-testid='flow-diagram']")).toBeNull();
		expect(root.querySelector("figure")).toBeNull();
		expect(root.querySelector("[data-testid='detail-link']")).toBeNull();
		expect(root.querySelector("[data-testid='landing-links']")).toBeNull();
	});

	/* ST-003: the intro says what this is and how it works, not the title
	   again, and never names a build or a run. The body-links rework names
	   GitHub Actions again, the automated checks and the go/no-go gate;
	   still no weekly cadence. */
	it("does not repeat the title and names no hash or run", () => {
		renderLanding(root);
		const intro = root.querySelector(".intro")?.textContent ?? "";

		for (const { text } of LEAD_SECTIONS) {
			expect(text.startsWith(TITLE)).toBe(false);
			expect(text).not.toMatch(/weekly/i);
		}
		expect(LEAD_SECTIONS[0]?.text).toMatch(
			/^This site is built, tested and deployed with GitHub Actions\./,
		);
		expect(LEAD_SECTIONS[1]?.text).toContain("go/no-go approval");
		expect(LEAD_SECTIONS[2]?.text).toContain("automated checks");
		expect(LEAD_SECTIONS[3]?.text).toContain("join our team");
		expect(LEAD_SECTIONS[4]?.text).toContain("release report");
		expect(LEAD_SECTIONS[5]?.text).toContain("release workflow");
		expect(BYLINE).toContain("AI");
		expect(intro).not.toMatch(/\b[0-9a-f]{7,40}\b/);
		expect(intro).not.toMatch(/\brun\s*#?\d|\b\d{9,}\b/i);
	});

	it("shows no commit hash and no live check", () => {
		renderLanding(root);

		expect(root.textContent).not.toMatch(/[0-9a-f]{40}/);
		expect(root.querySelector("[data-testid='live-check']")).toBeNull();
		expect(root.querySelector("[data-testid='page-build']")).toBeNull();
	});
});

describe("renderFlowchartPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	const node = (id: string) => FLOWCHART.find((entry) => entry.id === id);

	/* ST-023: its own h1, then the chart, the key and the link to each
	   step in full, as the landing page had them. */
	it("renders its h1 and the flowchart, and nothing else", () => {
		renderFlowchartPage(root);

		expect(
			[...root.querySelectorAll("h1")].map((h1) => h1.textContent),
		).toEqual([FLOWCHART_TITLE]);
		/* Sprint 8 follow-up: renamed for readers, address kept. */
		expect(FLOWCHART_TITLE).toBe("Deployment pipeline");
		expect(root.querySelectorAll("h2")).toHaveLength(0);
		expect(root.querySelectorAll("section")).toHaveLength(0);
		expect(root.querySelectorAll("figure")).toHaveLength(1);
		expect(root.querySelector("[data-testid='lead']")).toBeNull();
		expect(FLOWCHART_HREF).toBe("flowchart.html");
	});

	/* ST-009: an ordered list in reading order, one item per node, each
	   with its shape, and the diagram's link to the flow section kept. */
	it("draws the flowchart, linked to the full text", () => {
		renderFlowchartPage(root);

		const list = root.querySelector("[data-testid='flow-diagram']");
		expect(list?.tagName).toBe("OL");
		const items = [...(list?.querySelectorAll(":scope > li") ?? [])];
		expect(items).toHaveLength(FLOWCHART.length);
		const labels = items.map(
			(li) => li.querySelector(".fc-label")?.textContent,
		);
		expect(labels).toEqual(FLOWCHART.map((entry) => entry.label));
		expect(labels).not.toEqual([...FLOW_STEPS]);
		expect(
			root
				.querySelector("[data-testid='flow-detail-link']")
				?.getAttribute("href"),
		).toBe("detail.html#flow");
	});

	/* ST-022, page 2: every node, in order, with every exit said in words.
	   Nothing else is drawn. */
	it("reads every node of the corrected flow, in reading order", () => {
		renderFlowchartPage(root);

		const read = [
			...root.querySelectorAll("[data-testid='flow-diagram'] > li"),
		].map((li) => li.textContent?.replace(/\s+/g, " ").trim());
		expect(read).toEqual([
			"Start: change ready",
			"Pull request",
			"Decision: Checks pass? Yes: Merge to main. No: Back to author to fix.",
			"Back to author to fix Then: Pull request.",
			"Merge to main",
			"Release pull request: gathers merged changes, same checks",
			"Decision: Release approved? Yes: Release run: tag a draft release. No: Not merged: release pull request stays open, gathers later changes.",
			"Not merged: release pull request stays open, gathers later changes Then: Release pull request: gathers merged changes, same checks.",
			"Release run: tag a draft release",
			"Decision: Release checks pass? Yes: Publish release. No: Draft kept: the fix is a new change.",
			"Draft kept: the fix is a new change Then: Start: change ready.",
			"Publish release",
			"Decision: Deploy approved? Yes: Deploy stored build to live site. No: End: release published, previous release still live.",
			"End: release published, previous release still live",
			"Deploy stored build to live site",
			"Decision: Live checks pass? Yes: Backout record. No: Backout record: live site not verified.",
			"Backout record",
			"Decision: Release manager keeps it live? Yes: End: release stays live. No: Roll back: deploy the last good release by hand.",
			"End: release stays live",
			"Backout record: live site not verified",
			"Manual step: Roll back: deploy the last good release by hand",
			"Approval and live checks, as a deploy",
			"Backout record",
			"Previous release restored: the fix is a new change Then: Start: change ready.",
		]);
	});

	/* ST-022 AC 2 and 3: nothing that does not exist today, and no dead
	   end where work really goes on. */
	it("draws nothing the pipeline does not do today", () => {
		const labels = FLOWCHART.map((entry) => entry.label).join(" | ");
		expect(labels).not.toMatch(
			/nothing releases|stakeholder|second approver|routing|freeze|emergency|fix forward|automatic/i,
		);
		expect(node("release-approved")?.no).toBe("not-merged");
		expect(node("not-merged")?.next).toBe("release-pr");
		expect(node("checks")?.no).toBe("fix");
		expect(node("fix")?.next).toBe("pull-request");
	});

	/* ST-022 AC 4 to 9: publish before the deploy decision; a rejected
	   deploy ends; failed live checks go through their own record to the
	   rollback; the release manager's decision after the record; the
	   rollback's success path loops to the start. */
	it("publishes, then decides, then keeps the release or rolls it back", () => {
		expect(node("release-checks")).toMatchObject({
			yes: "publish",
			no: "draft-kept",
		});
		expect(node("draft-kept")?.next).toBe("start");
		expect(node("publish")?.next).toBe("deploy-approved");
		expect(node("deploy-approved")?.no).toBe("end-published");
		expect(node("end-published")?.shape).toBe("terminator");
		expect(node("live-checks")).toMatchObject({
			yes: "record-live",
			no: "not-verified",
		});
		expect(node("not-verified")?.next).toBe("roll-back");
		expect(node("record-live")?.next).toBe("keeps-live");
		expect(node("keeps-live")).toMatchObject({
			shape: "decision",
			yes: "end-live",
			no: "roll-back",
		});
		expect(node("roll-back")?.shape).toBe("manual");
		const path: string[] = [];
		for (let at = node("roll-back"); at; at = node(at.next ?? "")) {
			path.push(at.id);
			if (at.id === "start") {
				break;
			}
		}
		expect(path).toEqual([
			"roll-back",
			"rollback-checks",
			"record-restored",
			"restored",
			"start",
		]);
	});

	/* ST-022 AC 13: a node the start cannot reach, or one that is not an
	   end and has no way out, fails the unit gate. */
	it("has every node reachable from the start, and a way out of every node but an end", () => {
		expect(flowProblems(FLOWCHART)).toEqual([]);

		const sound = FLOWCHART.map((entry) => ({ ...entry }));
		const orphan = [
			...sound,
			{
				id: "orphan",
				shape: "process" as const,
				label: "Orphan",
				column: "side" as const,
				row: 30,
				next: "start",
			},
		];
		expect(flowProblems(orphan)).toEqual([
			"orphan cannot be reached from the start",
		]);

		const stuck = sound.map((entry) => {
			if (entry.id !== "publish") {
				return entry;
			}
			const { next: _next, ...rest } = entry;
			return rest;
		});
		expect(flowProblems(stuck)).toContain(
			"publish is not an end and has no way out",
		);
		expect(flowProblems(stuck)).toContain(
			"deploy-approved cannot be reached from the start",
		);

		expect(
			flowProblems([
				{
					id: "a",
					shape: "decision",
					label: "A?",
					column: "main",
					row: 1,
					yes: "b",
				},
				{
					id: "b",
					shape: "terminator",
					label: "End: b",
					column: "main",
					row: 2,
					next: "z",
				},
			]),
		).toEqual([
			"b goes to z, which is not in the chart",
			"a is a decision without a Yes and a No exit",
			"b is an end with a way out",
		]);
	});

	it("uses each shape for what ISO 5807 says it is for", () => {
		renderFlowchartPage(root);
		const shapeOf = (id: string) =>
			root.querySelector<HTMLElement>(
				`[data-testid='flow-diagram'] > li[data-node='${id}']`,
			)?.dataset.shape;

		for (const entry of FLOWCHART) {
			const expected = /^(Start|End):/.test(entry.label)
				? "terminator"
				: entry.label.endsWith("?")
					? "decision"
					: entry.id === "roll-back"
						? "manual"
						: "process";
			expect(entry.shape).toBe(expected);
			expect(shapeOf(entry.id)).toBe(expected);
		}
		/* No connector circles, no parallelograms, and no img. */
		expect(
			root.querySelectorAll(".flow-diagram img, circle, ellipse"),
		).toHaveLength(0);
		/* The diamonds and the trapezoid are SVG outlines, hidden from
		   screen readers: the label is the text. */
		for (const svg of root.querySelectorAll(".flow-diagram svg")) {
			expect(svg.getAttribute("aria-hidden")).toBe("true");
		}
	});

	it("gives every decision a Yes and a No exit, and every line a head", () => {
		renderFlowchartPage(root);

		for (const li of root.querySelectorAll<HTMLElement>(
			"[data-testid='flow-diagram'] > li[data-shape='decision']",
		)) {
			expect(
				[...li.querySelectorAll(".fc-exit-word")].map((n) => n.textContent),
			).toEqual(["Yes", "No"]);
		}
		/* One drawn line per flow line: a stem down or an arrow across. The
		   loops share one arrowhead, into the start. */
		const lines = flowLines(FLOWCHART);
		expect(root.querySelectorAll(".fc-stem, .fc-arrow")).toHaveLength(
			lines.length,
		);
		expect(lines.filter((line) => line.kind !== "down")).toEqual([
			{ from: "checks", to: "fix", kind: "right-up", exit: "No" },
			{ from: "fix", to: "pull-request", kind: "left" },
			{
				from: "release-approved",
				to: "not-merged",
				kind: "right-up",
				exit: "No",
			},
			{ from: "not-merged", to: "release-pr", kind: "left" },
			{
				from: "release-checks",
				to: "draft-kept",
				kind: "right",
				exit: "No",
			},
			{ from: "draft-kept", to: "start", kind: "loop" },
			{
				from: "deploy-approved",
				to: "end-published",
				kind: "right",
				exit: "No",
			},
			{ from: "live-checks", to: "not-verified", kind: "right", exit: "No" },
			{ from: "keeps-live", to: "roll-back", kind: "right", exit: "No" },
			{ from: "restored", to: "start", kind: "loop" },
		]);
	});

	/* ST-022 AC 10, D4: each loop to the start leaves from the box that
	   says why, as one side line in the gutter: across from each source,
	   one upright piece per row between, up from the lowest, and into the
	   start with the line's only arrowhead. */
	it("draws the loops to the start as one side line", () => {
		renderFlowchartPage(root);
		const li = (id: string) =>
			root.querySelector(
				`[data-testid='flow-diagram'] > li[data-node='${id}']`,
			);

		for (const id of ["draft-kept", "restored"]) {
			expect(li(id)?.querySelector(".fc-slot .fc-arrow--loop")).not.toBeNull();
			expect(li(id)?.textContent).toContain("Then: Start: change ready.");
		}
		expect(li("restored")?.querySelector(".fc-gutter--up")).not.toBeNull();
		expect(li("draft-kept")?.querySelector(".fc-gutter")).toBeNull();
		expect(li("start")?.querySelector(".fc-slot .fc-loop-in")).not.toBeNull();
		expect(li("start")?.querySelector(".fc-gutter--down")).not.toBeNull();
		expect(li("start")?.querySelector(".fc-stem .fc-gutter")).not.toBeNull();
		expect(root.querySelectorAll(".fc-loop-in")).toHaveLength(1);

		/* Rows 2 to 16: one piece each, drawn by the first node in the
		   row. */
		const pieces = [
			...root.querySelectorAll<HTMLElement>(
				"[data-testid='flow-diagram'] > li > .fc-gutter",
			),
		].map((piece) => piece.parentElement?.dataset.node);
		const rows = pieces.map((id) => node(id ?? "")?.row);
		expect(rows).toEqual(Array.from({ length: 15 }, (_, i) => i + 2));
		expect(pieces.at(-1)).toBe("record-restored");
	});

	/* ST-022: a down line passes empty rows, and the branch it reaches is
	   also beside a decision, so it starts at the top of its row. */
	it("lets a line down pass an empty row into a branch beside a decision", () => {
		renderFlowchartPage(root);
		const li = (id: string) =>
			root.querySelector<HTMLElement>(
				`[data-testid='flow-diagram'] > li[data-node='${id}']`,
			);

		expect(li("not-verified")?.style.gridRow).toBe("12 / span 2");
		expect(li("start")?.style.gridRow).toBe("1");
		expect(li("roll-back")?.querySelector(".fc-slot")?.className).toBe(
			"fc-slot fc-slot--beside fc-slot--top",
		);
		expect(li("draft-kept")?.querySelector(".fc-slot")?.className).toBe(
			"fc-slot fc-slot--beside",
		);
	});

	/* ST-022 AC 11: the admin bypass is one line under the chart, with a
	   link to the detail page's Honest limits, and no box or exit. */
	it("says under the chart that the admin can merge past the checks", () => {
		renderFlowchartPage(root);

		const bypass = root.querySelector("[data-testid='flowchart-bypass']");
		expect(bypass?.textContent).toBe(
			"The admin can merge past a red check or a missing review. See Honest limits.",
		);
		expect(bypass?.previousElementSibling?.tagName).toBe("OL");
		expect(bypass?.querySelector("a")?.getAttribute("href")).toBe(
			"detail.html#limits",
		);
		expect(FLOW_BYPASS_TEXT).toContain("admin");
		expect(FLOWCHART.some((entry) => /admin|bypass/i.test(entry.label))).toBe(
			false,
		);
		expect(
			[...root.querySelectorAll("a")].map((a) => a.getAttribute("href")),
		).toEqual(["detail.html#limits", "detail.html#flow"]);
	});

	it("says in the key that a process step is any step, not only the pipeline's", () => {
		expect(FLOW_KEY.find(({ shape }) => shape === "process")?.meaning).toBe(
			"a step in the process",
		);
	});

	/* ST-022 AC 14: the key lists every shape used, and no other. */
	it("shows a key with each shape used and no other", () => {
		renderFlowchartPage(root);

		const key = root.querySelector("[data-testid='flowchart-key']");
		const shapes = [...(key?.querySelectorAll("dl > div") ?? [])].map((div) =>
			div.getAttribute("data-shape"),
		);
		expect(shapes).toEqual([
			"terminator",
			"process",
			"decision",
			"manual",
			"line",
		]);
		expect(new Set(FLOWCHART.map((entry) => entry.shape))).toEqual(
			new Set(shapes.filter((shape) => shape !== "line")),
		);
		expect(
			[...(key?.querySelectorAll("dt") ?? [])].map((dt) => dt.textContent),
		).toEqual(FLOW_KEY.map(({ name }) => name));
	});

	it("refuses a flow line it cannot draw", () => {
		expect(() =>
			flowLines([
				{
					id: "a",
					shape: "process",
					label: "A",
					column: "main",
					row: 1,
					next: "c",
				},
				{ id: "b", shape: "process", label: "B", column: "main", row: 2 },
				{ id: "c", shape: "process", label: "C", column: "main", row: 3 },
			]),
		).toThrow("no way to draw a to c");
		expect(() =>
			flowLines([
				{
					id: "a",
					shape: "process",
					label: "A",
					column: "main",
					row: 1,
				},
				{
					id: "b",
					shape: "process",
					label: "B",
					column: "side",
					row: 3,
					next: "c",
				},
				{ id: "c", shape: "process", label: "C", column: "main", row: 2 },
			]),
		).toThrow("no way to draw b to c");
		expect(() =>
			flowLines([
				{
					id: "a",
					shape: "process",
					label: "A",
					column: "main",
					row: 1,
					next: "z",
				},
			]),
		).toThrow("not in the chart");
	});
});

describe("renderDetail", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	it("renders one h1 and the seven section h2s, Now live last", () => {
		renderDetail(root, content());

		expect(
			[...root.querySelectorAll("h1")].map((node) => node.textContent),
		).toEqual([DETAIL_TITLE]);
		expect(
			[...root.querySelectorAll("h2")].map((node) => node.textContent),
		).toEqual([
			"The flow",
			"The gate set",
			"Rollbacks",
			"Proof you can click",
			"Releases",
			"Honest limits",
			"Now live",
		]);
		expect([...SECTIONS]).toEqual(
			[...root.querySelectorAll("h2")].map((node) => node.textContent),
		);
	});

	/* ST-010: the way back moved to the footer. */
	it("leaves the way back to the footer", () => {
		renderDetail(root, content());

		expect(root.querySelector("[data-testid='landing-link']")).toBeNull();
		expect(
			[...root.querySelectorAll("a")].map((a) => a.getAttribute("href")),
		).not.toContain("./");
	});

	it("does not repeat the landing page's intro", () => {
		renderDetail(root, content());

		expect(root.querySelector("[data-testid='lead']")).toBeNull();
		expect(root.querySelector("[data-testid='byline']")).toBeNull();
	});

	it("gives every section a labelled landmark", () => {
		renderDetail(root, content());

		for (const section of root.querySelectorAll("section")) {
			const label = section.getAttribute("aria-labelledby");
			expect(label).toBeTruthy();
			expect(section.querySelector("h2")?.id).toBe(label);
		}
	});

	it("lists the six steps of the flow in order", () => {
		renderDetail(root, content());

		expect(
			[...root.querySelectorAll("[data-testid='flow'] > li strong")].map(
				(node) => node.textContent,
			),
		).toEqual([
			"Change",
			"Gates",
			"Release",
			"Human approval",
			"Deploy and live check",
			"Backout record",
		]);
	});

	it("renders one row per gate, in order", () => {
		renderDetail(root, content());

		const rows = [
			...root.querySelectorAll<HTMLElement>("[data-testid='gates'] > li"),
		].map((row) => row.dataset.gate);
		expect(rows).toEqual(GATES.map((entry) => entry.id));
	});

	it("derives the summary line rather than hard coding it", () => {
		renderDetail(root, content());

		expect(root.querySelector("[data-testid='summary']")?.textContent).toBe(
			summaryLine(summarise(GATES)),
		);
	});

	it("marks only the pull request gates as pull request only", () => {
		renderDetail(root, content());

		const noted = [
			...root.querySelectorAll<HTMLElement>("[data-testid='gates'] > li"),
		]
			.filter((row) => row.querySelector(".note"))
			.map((row) => row.dataset.gate);

		expect(noted).toEqual(
			GATES.filter((entry) => entry.trigger === "pull-request").map(
				(entry) => entry.id,
			),
		);
	});

	it("names the deploy gates and the written freeze window", () => {
		renderDetail(root, content());

		expect(
			[...root.querySelectorAll("[data-testid='deploy-gates'] code")].map(
				(node) => node.textContent,
			),
		).toEqual(["approval", "smoke", "live bytes"]);
		expect(root.querySelector("[data-testid='freeze']")?.textContent).toBe(
			"Freeze window: no deployments while an interview with a company is pending. This is written policy, not an automated check. See Deployment rules.",
		);
		expect(
			root.querySelector("[data-testid='freeze'] a")?.getAttribute("href"),
		).toBe("deployment-rules.html");
	});

	it("renders one release item per parsed release, with a generated count", () => {
		renderDetail(root, content());

		const items = [
			...root.querySelectorAll<HTMLElement>("[data-testid='releases'] > li"),
		];
		expect(items.map((item) => item.dataset.version)).toEqual(
			RELEASES.map((release) => release.version),
		);
		expect(items[0]?.textContent).toContain("Ship the thing");
		expect(items[0]?.querySelector("a")?.getAttribute("href")).toBe(
			"https://github.com/keonikaku/rm/releases/tag/v1.2.3",
		);
		expect(
			root.querySelector("[data-testid='release-count']")?.textContent,
		).toBe(releaseCountLine(RELEASES.length));
	});

	it("puts each evidence entry in its own section, with its tag visible", () => {
		const entries: Evidence[] = [
			{
				date: "2026-01-01",
				section: "limit",
				text: "A limit.",
				tag: "inferred",
				links: [{ text: "Run 1", href: "https://example.invalid/1" }],
			},
		];
		renderDetail(root, content({ evidence: entries }));

		expect(
			root.querySelectorAll("[data-testid='evidence-rollback'] > li"),
		).toHaveLength(0);
		const item = root.querySelector<HTMLElement>(
			"[data-testid='evidence-limit'] > li",
		);
		expect(item?.dataset.tag).toBe("inferred");
		expect(item?.querySelector(".tag")?.textContent).toBe("inferred");
		expect(item?.querySelector("time")?.getAttribute("datetime")).toBe(
			"2026-01-01",
		);
		expect(item?.querySelector("a")?.textContent).toBe("Run 1");
	});

	it("renders every evidence entry from the evidence file", () => {
		renderDetail(root, content());

		expect(root.querySelectorAll(".evidence > li")).toHaveLength(
			EVIDENCE.length,
		);
	});

	it("replaces previous content instead of appending to it", () => {
		renderDetail(root, content());
		renderDetail(root, content());

		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("[data-testid='gates'] > li")).toHaveLength(
			GATES.length,
		);

		renderLanding(root);
		renderLanding(root);
		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("section")).toHaveLength(6);
	});

	/* The page goes on a resume. These must never appear in it. The word is
	   assembled rather than written, so this file does not contain it either.
	   Employer names: the list is Nova's to supply, and is kept out of the
	   repository for the same reason. */
	it("renders no forbidden word and no home path, on any page", () => {
		const footers = PAGE_NAMES.map((name) => {
			const footer = document.createElement("footer");
			renderFooter(footer, name, page);
			return footer;
		});
		const header = document.createElement("header");
		renderHeader(header);

		const word = new RegExp(`\\b${["C", "A", "B"].join("")}\\b`, "i");
		const home = /\/Users\/|\/home\/|~\/|[A-Z]:\\/;
		const board = new RegExp(["change", "advisory"].join("\\s+"), "i");
		for (const page of [...everyPage(), header, ...footers]) {
			const text = page.textContent ?? "";
			const hrefs = [...page.querySelectorAll("a")]
				.map((anchor) => anchor.getAttribute("href") ?? "")
				.join(" ");
			for (const haystack of [text, hrefs]) {
				expect(haystack).not.toMatch(word);
				expect(haystack).not.toMatch(home);
				expect(haystack).not.toMatch(board);
			}
		}
	});

	/* Sprint 8: no em dash and no curly quote on any rendered page, in its
	   text or in the labels a screen reader reads. */
	it("renders no em dash and no curly quote, on any page", () => {
		const footer = document.createElement("footer");
		renderFooter(footer, "team", page);
		const header = document.createElement("header");
		renderHeader(header);
		for (const node of [...everyPage(), header, footer]) {
			const labels = [...node.querySelectorAll("[aria-label]")]
				.map((el) => el.getAttribute("aria-label") ?? "")
				.join(" ");
			for (const haystack of [node.textContent ?? "", labels]) {
				expect(haystack).not.toMatch(/[\u2014\u2018\u2019\u201c\u201d]/);
			}
		}
	});
});

describe("renderFooter on the template pages", () => {
	it("climbs out of docs/intake/ to reach the landing page", () => {
		const footer = document.createElement("footer");
		renderFooter(footer, "template", {
			version: "1.2.3",
			commit: "a".repeat(40),
		});

		expect(
			footer
				.querySelector("[data-testid='landing-link']")
				?.getAttribute("href"),
		).toBe("../../");
	});
});

describe("renderDeploymentRulesPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	const bullets = (id: string): string[] =>
		[...root.querySelectorAll(`[data-testid='rules-${id}'] li`)].map(
			(li) => li.textContent ?? "",
		);

	it("renders its h1, Deployment Rules, once, centred", () => {
		renderDeploymentRulesPage(root);

		expect(
			[...root.querySelectorAll("h1")].map((h1) => h1.textContent),
		).toEqual([DEPLOYMENT_RULES_HEADING]);
		expect(DEPLOYMENT_RULES_HEADING).toBe("Deployment Rules");
		/* The footer link and the <title> keep the older text, which the
		   rollback smoke looks for. */
		expect(DEPLOYMENT_RULES_TITLE).toBe("Deployment rules");
		expect(DEPLOYMENT_RULES_HREF).toBe("deployment-rules.html");
		expect(root.querySelector("h1")?.parentElement?.className).toContain(
			"intro--centred",
		);
	});

	/* Sprint 8: three sections, plain bullet lists, in Keoni's order. */
	it("lists the three sections as plain bullets, in order", () => {
		renderDeploymentRulesPage(root);

		expect(
			[...root.querySelectorAll("h2")].map((h2) => h2.textContent),
		).toEqual([
			"Restricted from deployment to prod",
			"Daytime deployment rules",
			"Portfolio freeze",
		]);
		for (const { id, rules } of DEPLOYMENT_RULES) {
			expect(bullets(id)).toEqual([...rules]);
		}
		expect(root.querySelectorAll("table, dl, .status")).toHaveLength(0);
		expect(root.querySelectorAll("a")).toHaveLength(0);
	});

	it("restricts what it says, and not the three bullets Keoni removed", () => {
		renderDeploymentRulesPage(root);

		const restricted = bullets("restricted");
		expect(restricted).toHaveLength(11);
		expect(restricted).toContain(
			"Items that skipped a required gate (CI, QA, smoke, sign-off) without Keoni's sign-off exception",
		);
		expect(restricted.at(-1)).toBe(
			"The rollback procedure has not been verified",
		);
		for (const removed of [
			/hotfix/i,
			/release notes|changelog/i,
			/rollback is in progress/i,
		]) {
			expect(restricted.some((rule) => removed.test(rule))).toBe(false);
		}
	});

	it("defines daytime and states the daytime and freeze rules", () => {
		renderDeploymentRulesPage(root);

		expect(
			root.querySelector("[data-testid='rules-daytime-intro']")?.textContent,
		).toBe("Daytime is 10:00 to 16:00 US Eastern, Monday to Friday.");
		expect(DAYTIME_WINDOW).toBe(
			"Daytime is 10:00 to 16:00 US Eastern, Monday to Friday.",
		);
		expect(bullets("daytime")).toEqual([
			"No deployments if the homepage is impacted",
			"No deployments if the functionality of the automation suite is changing",
			"No deployments that will impact user log-in for the automation suite",
		]);
		expect(bullets("freeze")).toEqual([
			"No deployments while an interview with a company is pending",
		]);
	});

	/* No "why", no status, and nothing says a rule is enforced, on any
	   page or in any header or footer: the daytime rules are written
	   policy, not a check. */
	it("never says why, gives no status, and never says a rule is enforced", () => {
		renderDeploymentRulesPage(root);
		const text = root.textContent ?? "";
		expect(text).not.toMatch(/\bwhy\b|status|not built|backlog|planned/i);

		const header = document.createElement("header");
		renderHeader(header);
		const footers = PAGE_NAMES.map((name) => {
			const footer = document.createElement("footer");
			renderFooter(footer, name, page);
			return footer;
		});
		for (const node of [root, header, ...footers, ...everyPage()]) {
			expect(node.textContent ?? "").not.toMatch(/enforc/i);
		}
	});

	it("replaces previous content instead of appending to it", () => {
		renderDeploymentRulesPage(root);
		renderDeploymentRulesPage(root);

		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("section")).toHaveLength(3);
	});
});

describe("renderTeamPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	it("renders its h1 and intro, then one group per lane, in order", () => {
		renderTeamPage(root);

		expect(root.querySelector("h1")?.textContent).toBe(TEAM_TITLE);
		expect(TEAM_TITLE).toBe("The team");
		expect(TEAM_HREF).toBe("team.html");
		expect(root.querySelector("[data-testid='team-intro']")?.textContent).toBe(
			TEAM_INTRO,
		);
		expect(
			[...root.querySelectorAll("h2")].map((h2) => h2.textContent),
		).toEqual(["Scrum Team", "Developer", "QA", "Release Manager"]);
		expect([...root.querySelectorAll("section")].map((s) => s.id)).toEqual([
			"scrum",
			"dev",
			"qa",
			"rm",
		]);
	});

	it("links each lane to its lane on the workflow page", () => {
		renderTeamPage(root);

		for (const { id, name } of LANES) {
			const link = root.querySelector(`[data-testid='team-lane-link-${id}']`);
			expect(link?.getAttribute("href")).toBe(`workflow.html#lane-${id}`);
			expect(link?.textContent).toBe(`${LANE_LINK_TEXT} (${name})`);
		}
	});

	it("lists each person under their lane, linked to their step", () => {
		renderTeamPage(root);

		const people = (lane: string) =>
			[...root.querySelectorAll(`#${lane} [data-testid='team-person']`)].map(
				(li) => [
					li.querySelector("strong")?.textContent,
					li.querySelector("a")?.getAttribute("href") ?? null,
				],
			);
		expect(people("scrum")).toEqual([
			["Luna", "workflow.html#step-2"],
			["Piper", "workflow.html#step-1"],
			["Tech sign-off", "workflow.html#step-tech"],
			["Business sign-off", "workflow.html#step-business"],
		]);
		expect(people("dev")).toEqual([
			["Ice", "workflow.html#step-build"],
			["Devon", "workflow.html#step-build"],
		]);
		expect(people("qa")).toEqual([
			["Nova", "workflow.html#step-qa"],
			["Otto", "workflow.html#step-otto"],
			["Keoni", "workflow.html#step-html"],
		]);
		expect(people("rm")).toEqual([
			["Keoni", "workflow.html#step-rm"],
			["Keoni", null],
		]);
	});

	it("links tech and business sign-off to their checkouts, and leaves Mira off", () => {
		renderTeamPage(root);

		const signoffs = [...root.querySelectorAll("li")].filter((li) =>
			li.querySelector("strong")?.textContent?.endsWith("sign-off"),
		);
		expect(
			signoffs.map((li) => li.querySelector("a")?.getAttribute("href")),
		).toEqual(["workflow.html#step-tech", "workflow.html#step-business"]);
		expect(root.textContent).not.toContain("not built");
		expect(root.textContent).not.toMatch(/mira/i);
		expect(TEAM.some(({ name }) => /mira/i.test(name))).toBe(false);
	});

	it("says in the QA group where a bug goes, linked to the two ways back", () => {
		renderTeamPage(root);

		const loop = root.querySelector("#qa [data-testid='team-loop']");
		expect(loop?.textContent).toBe(
			"When QA finds a bug: it goes back to the builder, gets fixed and retested. See the two ways back",
		);
		expect(loop?.querySelector("a")?.getAttribute("href")).toBe(
			"workflow.html#kickback",
		);
		expect(root.querySelectorAll("[data-testid='team-loop']")).toHaveLength(1);
	});

	it("replaces previous content instead of appending to it", () => {
		renderTeamPage(root);
		renderTeamPage(root);

		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("section")).toHaveLength(4);
	});
});

describe("renderWorkflowPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	it("renders its h1, its intro linking the team, the legend and the drawing", () => {
		renderWorkflowPage(root);

		expect(root.querySelector("h1")?.textContent).toBe(WORKFLOW_TITLE);
		expect(WORKFLOW_TITLE).toBe("Release workflow");
		expect(WORKFLOW_HREF).toBe("workflow.html");
		const intro = root.querySelector("[data-testid='workflow-intro']");
		expect(intro?.textContent).toBe(
			"Who does what, from sprint planning to the post-mortem. Read left to right. Each lane is a group on The team; click a lane name to see who is in it.",
		);
		expect(intro?.querySelector("a")?.getAttribute("href")).toBe("team.html");
		expect(
			[...root.querySelectorAll("[data-testid='workflow-legend'] li")].map(
				(li) => li.textContent,
			),
		).toEqual([...WORKFLOW_LEGEND]);
		expect(
			root
				.querySelector("[data-testid='workflow-drawing']")
				?.getAttribute("viewBox"),
		).toBe("0 0 2240 560");
	});

	it("draws four lanes, each linked to its group on the team page", () => {
		renderWorkflowPage(root);

		for (const { id, name } of LANES) {
			const lane = root.querySelector(`#lane-${id}`);
			expect(lane?.querySelector("a")?.getAttribute("href")).toBe(
				`team.html#${id}`,
			);
			expect(lane?.querySelector(".wf-lane-name")?.textContent).toBe(name);
		}
	});

	/* Keoni: the Scrum Team's label has no sub-text, the others name who
	   is in the lane. */
	it("gives the Scrum Team lane label no sub-text", () => {
		renderWorkflowPage(root);

		expect(root.querySelector("#lane-scrum .wf-lane-sub")).toBeNull();
		expect(root.querySelector("#lane-scrum")?.textContent).toBe("Scrum Team");
		expect(
			[...root.querySelectorAll("[data-testid='wf-lane-sub']")].map(
				(text) => text.textContent,
			),
		).toEqual(["Ice, Devon", "Nova, Otto, Keoni", "Keoni"]);
	});

	it("draws every step, numbered in order, in its lane, read as one sentence", () => {
		renderWorkflowPage(root);

		const steps = [...root.querySelectorAll(".wf-step")];
		expect(steps.map((step) => step.id)).toEqual(
			WORKFLOW_STEPS.map(({ id }) => id),
		);
		expect(WORKFLOW_STEPS.map(({ number }) => number)).toEqual(
			Array.from({ length: 14 }, (_, i) => i + 1),
		);
		expect(root.querySelector("#step-qa")?.getAttribute("aria-label")).toBe(
			"Step 4, decision: QA passes?. Nova.",
		);
		expect(root.querySelector("#step-1")?.getAttribute("aria-label")).toBe(
			"Step 1, start or end: Sprint planning.",
		);
		expect(root.querySelector("#step-roll")?.getAttribute("aria-label")).toBe(
			"Step 12, step: Roll back. Devon.",
		);
		for (const step of WORKFLOW_STEPS) {
			const shape = root.querySelector(`#${step.id} .wf-shape`);
			expect(shape?.tagName).toBe(
				{ terminator: "ellipse", step: "rect", decision: "polygon" }[
					step.shape
				],
			);
		}
		expect(root.querySelectorAll(".wf-step circle")).toHaveLength(0);
		expect(laneCentre("scrum")).toBe(99);
		expect(laneCentre("rm")).toBe(489);
	});

	it("draws every line between two steps, the kickbacks dashed and labelled", () => {
		renderWorkflowPage(root);

		expect(workflowProblems(WORKFLOW_STEPS, WORKFLOW_LINES, TEAM)).toEqual([]);
		const kickbacks = [
			...root.querySelectorAll(".wf-line[data-kind='kickback']"),
		].map((line) => line.textContent);
		expect(kickbacks).toEqual([
			"Fails: roll back",
			"Fails: roll back",
			"Rolled back: start over from the fix version",
			"Bug found: back to builder",
			"No-go: back to the fix version",
		]);
		expect(root.querySelectorAll(".wf-line")).toHaveLength(
			WORKFLOW_LINES.length,
		);
		for (const path of root.querySelectorAll(".wf-path")) {
			expect(path.getAttribute("marker-end")).toMatch(/^url\(#wf-head-/);
		}
	});

	it("checks out tech first, then business, either fail rolling back", () => {
		const from = (id: string) =>
			WORKFLOW_LINES.filter((line) => line.from === id).map(({ to, kind }) => [
				to,
				kind,
			]);

		expect(from("step-run")).toEqual([["step-tech", "forward"]]);
		expect(from("step-tech")).toEqual([
			["step-business", "forward"],
			["step-roll", "kickback"],
		]);
		expect(from("step-business")).toEqual([
			["step-roll", "kickback"],
			["step-close", "forward"],
		]);
		expect(WORKFLOW_STEPS.map(({ id }) => id)).not.toContain("step-results");
	});

	it("finds a line to nowhere, a dead end and a team link to no step", () => {
		const [first, second] = WORKFLOW_STEPS;
		if (!first || !second) {
			throw new Error("no steps");
		}
		expect(
			workflowProblems(
				[first, second],
				[{ from: first.id, to: "gone", kind: "forward", d: "" }],
				[
					{
						name: "Someone",
						role: "r",
						lane: "qa",
						step: { id: "step-x", text: "t" },
					},
				],
			),
		).toEqual([
			"a line joins gone, which is not drawn",
			"Someone links step-x, which is not drawn",
		]);
		expect(workflowProblems([first, second], [], [])).toEqual([
			"step-1 has no way out",
		]);
	});

	it("explains the two ways back, linked to the groups on the team page", () => {
		renderWorkflowPage(root);

		const kickback = root.querySelector("#kickback");
		expect(kickback?.querySelector("h2")?.textContent).toBe("Two ways back");
		const boxes = [...(kickback?.querySelectorAll("li") ?? [])];
		expect(boxes.map((box) => box.textContent?.replace("→", ""))).toEqual(
			KICKBACK_FLOW.map(({ link, text }) => `${link?.text ?? ""}${text}`),
		);
		expect(
			[...(kickback?.querySelectorAll("a") ?? [])].map((a) =>
				a.getAttribute("href"),
			),
		).toEqual(["team.html#dev", "team.html#qa", "team.html#rm"]);
		expect(kickback?.querySelectorAll("[aria-hidden='true']")).toHaveLength(5);
	});

	it("links every step the team page links to", () => {
		renderWorkflowPage(root);

		for (const member of TEAM) {
			if (member.step) {
				expect(root.querySelector(`#${member.step.id}`)).not.toBeNull();
			}
		}
	});

	it("replaces previous content instead of appending to it", () => {
		renderWorkflowPage(root);
		renderWorkflowPage(root);

		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("svg")).toHaveLength(1);
	});
});

describe("renderHeader", () => {
	let header: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		header = document.createElement("header");
		document.body.append(header);
	});

	it("names the site, linking home, then LinkedIn, Contact, QA and RM, in that order, in the same tab", () => {
		renderHeader(header);

		const name = header.querySelector(".site-header-name");
		expect(name?.getAttribute("data-testid")).toBe(HEADER_NAME_LINK.id);
		expect(name?.textContent).toBe(HEADER_NAME_LINK.text);
		expect(name?.getAttribute("href")).toBe("https://keonikaku.github.io/");

		const links = [...header.querySelectorAll("nav a")];
		expect(
			links.map((a) => ({
				id: a.getAttribute("data-testid"),
				text: a.textContent,
				href: a.getAttribute("href"),
			})),
		).toEqual([
			{
				id: "header-linkedin-link",
				text: "LinkedIn",
				href: "https://www.linkedin.com/in/keonikaku",
			},
			{
				id: "header-contact-link",
				text: "Contact",
				href: "mailto:keonikaku@gmail.com",
			},
			{
				id: "header-qa-link",
				text: "QA",
				href: "https://keonikaku.github.io/qa/",
			},
			{
				id: "header-rm-link",
				text: "RM",
				href: "https://keonikaku.github.io/rm/",
			},
		]);
		expect(name?.hasAttribute("target")).toBe(false);
		for (const link of links) {
			expect(link.hasAttribute("target")).toBe(false);
		}
		expect(HEADER_LINKS).toHaveLength(4);
	});

	it("opens a pop-up with the email and phone from Contact (ST-103)", () => {
		renderHeader(header);
		const dialog = header.querySelector("dialog");
		const showModal = vi.fn();
		Object.assign(dialog as HTMLDialogElement, { showModal });
		const click = new MouseEvent("click", { cancelable: true });

		header
			.querySelector("[data-testid='header-contact-link']")
			?.dispatchEvent(click);

		expect(showModal).toHaveBeenCalledOnce();
		expect(click.defaultPrevented).toBe(true);
		expect(dialog?.textContent).toContain("keonikaku@gmail.com");
		expect(dialog?.textContent).toContain("808-859-6554");
	});

	it("names its navigation differently from the footer's", () => {
		renderHeader(header);
		const footer = document.createElement("footer");
		renderFooter(footer, "landing", page);

		const name = header.querySelector("nav")?.getAttribute("aria-label");
		expect(name).toBe(HEADER_NAV_LABEL);
		expect(name).toBeTruthy();
		expect(name).not.toBe(
			footer.querySelector("nav")?.getAttribute("aria-label"),
		);
	});

	it("has no tracker link and replaces previous content", () => {
		renderHeader(header);
		renderHeader(header);

		expect(header.querySelectorAll("nav")).toHaveLength(1);
		expect(header.querySelectorAll("a")).toHaveLength(5);
		expect(header.textContent).not.toMatch(/tracker/i);
	});
});

describe("renderFooter", () => {
	const build: FooterBuild = {
		version: "1.2.3",
		commit: "a".repeat(40),
	};
	let footer: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		footer = document.createElement("footer");
		document.body.append(footer);
	});

	const links = () =>
		[...footer.querySelectorAll("nav a")].map((a) => ({
			id: a.getAttribute("data-testid"),
			text: a.textContent,
			href: a.getAttribute("href"),
		}));

	/* The body-links rework: three links on every page, the way between
	   the pages, the runbook and the releases, nothing else. The team,
	   the workflow, the deployment pipeline, the deployment rules and the
	   repository are linked from the lead (renderLanding, above). */
	const rest = [
		{
			id: "release-doc-link",
			text: "Runbook",
			href: `${REPO}/blob/main/docs/RELEASE.md`,
		},
		{ id: "releases-link", text: "Releases", href: `${REPO}/releases` },
	];

	it("links the detail page, the runbook and the releases on the landing page", () => {
		renderFooter(footer, "landing", build);

		expect(links()).toEqual([
			{ id: "detail-link", text: DETAIL_LINK_TEXT, href: "detail.html" },
			...rest,
		]);
		expect(DETAIL_LINK_TEXT).toBe("Details");
		expect(DETAIL_HREF).toBe("detail.html");
		expect(
			FOOTER_LINKS.map(({ id, text, href }) => ({ id, text, href })),
		).toEqual(rest);
		expect(footer.querySelector("nav")?.getAttribute("aria-label")).toBe(
			"Site",
		);
	});

	it("links back to the summary, the runbook and the releases on every other page", () => {
		for (const name of PAGE_NAMES.filter(
			(n) => n !== "landing" && n !== "template",
		)) {
			renderFooter(footer, name, build);
			expect(links()).toEqual([
				{ id: "landing-link", text: "Back to summary", href: "./" },
				...rest,
			]);
		}
		expect(LANDING_LINK_TEXT).toBe("Back to summary");
		expect(LANDING_HREF).toBe("./");
	});

	/* What left the footer: the repository, the team, the workflow (Sprint
	   8 follow-up), the deployment pipeline and the deployment rules, on
	   every page. */
	it("links none of the pages the lead links, on any page", () => {
		const gone = [
			REPO,
			TEAM_HREF,
			WORKFLOW_HREF,
			FLOWCHART_HREF,
			DEPLOYMENT_RULES_HREF,
		];
		for (const name of PAGE_NAMES) {
			renderFooter(footer, name, build);
			expect(links()).toHaveLength(3);
			for (const { href } of links()) {
				expect(gone).not.toContain(href);
			}
			for (const text of [
				"GitHub repository",
				TEAM_TITLE,
				WORKFLOW_TITLE,
				FLOWCHART_TITLE,
				DEPLOYMENT_RULES_TITLE,
			]) {
				expect(links().map((link) => link.text)).not.toContain(text);
			}
			for (const id of [
				"repo-link",
				"team-link",
				"workflow-link",
				"flowchart-link",
				"deployment-rules-link",
			]) {
				expect(footer.querySelector(`[data-testid='${id}']`)).toBeNull();
			}
		}
	});

	/* The portfolio's order: the build indicator first, at the left, the
	   links after it, at the right edge (src/style.css). */
	it("puts the build indicator before the links", () => {
		renderFooter(footer, "detail", build);

		expect([...footer.children].map((node) => node.tagName)).toEqual([
			"P",
			"NAV",
		]);
		expect(footer.querySelector("nav ul")?.className).toBe("footer-nav");
	});

	/* ST-036: the version and the short commit, as the build indicator. No
	   owner name and no copyright line, dropped from every footer on both
	   sites; the commit stays, at Keoni's request. */
	it("names the version and the commit from the build, nothing else", () => {
		renderFooter(footer, "landing", build);

		const text = (id: string) =>
			footer.querySelector(`[data-testid='${id}']`)?.textContent;
		expect(text("footer-version")).toBe("v1.2.3");
		expect(text("footer-commit")).toBe("aaaaaaa");
		expect(footer.querySelector("[data-testid='footer-owner']")).toBeNull();
		expect(footer.querySelector("[data-testid='footer-copyright']")).toBeNull();
		expect(footer.textContent).not.toMatch(/all rights reserved/i);
		expect(footer.textContent).not.toContain("Keoni Kakugawa");
		expect(footer.textContent).not.toContain("The application is the fixture");
	});

	it("hides the commit from a screen reader", () => {
		renderFooter(footer, "landing", build);

		expect(
			footer
				.querySelector("[data-testid='footer-commit']")
				?.getAttribute("aria-hidden"),
		).toBe("true");
	});

	it("replaces previous content instead of appending to it", () => {
		renderFooter(footer, "landing", build);
		renderFooter(footer, "detail", build);

		expect(footer.querySelectorAll("nav")).toHaveLength(1);
		expect(footer.querySelector("[data-testid='detail-link']")).toBeNull();
	});

	it("formats the version and the commit without typing either", () => {
		expect(versionLabel("0.6.0")).toBe("v0.6.0");
		expect(shortCommit("a".repeat(40))).toBe("aaaaaaa");
	});
});

describe("the live check", () => {
	const newer = { version: "1.2.4", commit: "b".repeat(40), dirty: false };

	describe("compareBuild", () => {
		it("matches only when the version and the commit both agree", () => {
			expect(compareBuild(page, { ...page, dirty: false })).toEqual({
				kind: "match",
				server: page,
			});
			expect(compareBuild(page, { ...page, commit: "c".repeat(40) }).kind).toBe(
				"mismatch",
			);
			expect(compareBuild(page, { ...page, version: "9.9.9" }).kind).toBe(
				"mismatch",
			);
		});

		it("reports a server answer that names no build as unreadable", () => {
			for (const answer of [null, "1.2.3", 42, {}, { version: "1.2.3" }]) {
				expect(compareBuild(page, answer).kind).toBe("unreadable");
			}
		});
	});

	describe("comparisonLine", () => {
		it("names both builds and says which way it went", () => {
			expect(comparisonLine(page, compareBuild(page, page))).toBe(
				`This page was built from 1.2.3 at ${page.commit}; the server now says 1.2.3 at ${page.commit}: match.`,
			);
			expect(comparisonLine(page, compareBuild(page, newer))).toContain(
				`the server now says 1.2.4 at ${newer.commit}: MISMATCH.`,
			);
			expect(
				comparisonLine(page, { kind: "unreadable", reason: "HTTP 404" }),
			).toBe(
				`This page was built from 1.2.3 at ${page.commit}; the server could not be read: HTTP 404.`,
			);
		});

		it("states the page's own build", () => {
			expect(builtFromLine(page)).toBe(
				`This page was built from 1.2.3 at ${page.commit}.`,
			);
		});
	});

	describe("readServerBuild", () => {
		it("asks past the browser cache and returns the parsed answer", async () => {
			const calls: [unknown, RequestInit | undefined][] = [];
			const fetcher = (async (url: unknown, init?: RequestInit) => {
				calls.push([url, init]);
				return new Response(JSON.stringify(newer), { status: 200 });
			}) as typeof fetch;

			await expect(readServerBuild(fetcher)).resolves.toEqual(newer);
			expect(calls).toEqual([["build-info.json", { cache: "no-store" }]]);
		});

		it("fails on an error status rather than parsing an error page", async () => {
			const fetcher = (async () =>
				new Response("not found", { status: 404 })) as typeof fetch;

			await expect(readServerBuild(fetcher)).rejects.toThrow("HTTP 404");
		});
	});

	describe("checkLive", () => {
		it("turns a failed read into an unreadable result, not an exception", async () => {
			await expect(
				checkLive({
					build: page,
					read: () => Promise.reject(new Error("offline")),
				}),
			).resolves.toEqual({ kind: "unreadable", reason: "offline" });
			await expect(
				checkLive({ build: page, read: () => Promise.reject("odd") }),
			).resolves.toEqual({ kind: "unreadable", reason: "odd" });
		});
	});

	describe("render with a live check", () => {
		let root: HTMLElement;

		beforeEach(() => {
			document.body.innerHTML = "";
			root = document.createElement("main");
			document.body.append(root);
		});

		const press = async (answer: () => Promise<unknown>) => {
			renderDetail(root, content({ live: { build: page, read: answer } }));
			const button = root.querySelector<HTMLButtonElement>(
				"[data-testid='check-live']",
			);
			const result = root.querySelector<HTMLElement>(
				"[data-testid='live-result']",
			);
			button?.click();
			await vi.waitFor(() => expect(result?.dataset.result).toBeDefined());
			return { button, result };
		};

		it("sits in the Now live section, the last on the detail page", () => {
			renderDetail(root, content());

			const section = root.querySelector("[data-testid='live-check']");
			expect(section?.querySelector("h2")?.textContent).toBe("Now live");
			expect(section?.querySelector("h3")?.textContent).toBe(
				"Is this the live build?",
			);
			expect([...root.querySelectorAll("section")].at(-1)).toBe(section);
		});

		it("links build-info.json and the GitHub release of the build", () => {
			renderDetail(root, content());

			const hrefs = [
				...root.querySelectorAll("[data-testid='live-check'] a"),
			].map((anchor) => anchor.getAttribute("href"));
			expect(hrefs).toEqual([
				"build-info.json",
				"https://github.com/keonikaku/rm/releases/tag/v1.2.3",
			]);
		});

		it("shows the page's own build and a labelled status region", () => {
			renderDetail(root, content());

			expect(
				root.querySelector("[data-testid='page-build']")?.textContent,
			).toBe(builtFromLine(page));
			expect(
				root.querySelector("[data-testid='live-result']")?.getAttribute("role"),
			).toBe("status");
			expect(
				root
					.querySelector("[data-testid='live-check']")
					?.getAttribute("aria-labelledby"),
			).toBe(root.querySelector("[data-testid='live-check'] h2")?.id);
		});

		it("reports a match", async () => {
			const { button, result } = await press(async () => ({
				...page,
				dirty: false,
			}));

			expect(result?.dataset.result).toBe("match");
			expect(result?.textContent).toMatch(/: match\.$/);
			expect(button?.hasAttribute("aria-disabled")).toBe(false);
		});

		it("marks itself busy while a check runs and ignores a second press", async () => {
			let calls = 0;
			let answer: (value: unknown) => void = () => {};
			const live: LiveCheck = {
				build: page,
				read: () => {
					calls += 1;
					return new Promise((resolve) => {
						answer = resolve;
					});
				},
			};
			renderDetail(root, content({ live }));
			const button = root.querySelector<HTMLButtonElement>(
				"[data-testid='check-live']",
			);
			const result = root.querySelector<HTMLElement>(
				"[data-testid='live-result']",
			);

			button?.click();
			expect(button?.getAttribute("aria-disabled")).toBe("true");
			expect(button?.disabled).toBe(false);
			button?.click();
			expect(calls).toBe(1);

			answer(page);
			await vi.waitFor(() => expect(result?.dataset.result).toBe("match"));
			expect(button?.hasAttribute("aria-disabled")).toBe(false);
		});

		it("reports a mismatch", async () => {
			const { result } = await press(async () => newer);

			expect(result?.dataset.result).toBe("mismatch");
			expect(result?.textContent).toContain("MISMATCH");
		});

		it("reports a server it could not read", async () => {
			const { result } = await press(() =>
				Promise.reject(new Error("HTTP 500")),
			);

			expect(result?.dataset.result).toBe("unreadable");
			expect(result?.textContent).toContain("HTTP 500");
		});
	});
});

describe("parseChangelog", () => {
	const changelog = [
		"# Changelog",
		"",
		"## [0.3.0](https://github.com/o/r/compare/v0.2.0...v0.3.0) (2026-11-24)",
		"",
		"",
		"### Features",
		"",
		"* verify the live site ([#21](https://github.com/o/r/issues/21)) ([49c01fc](https://github.com/o/r/commit/49c01fc))",
		"* a second feature ([#22](https://github.com/o/r/issues/22))",
		"",
		"### Documentation",
		"",
		"* record a thing ([#18](https://github.com/o/r/issues/18))",
		"",
		"## [0.2.1](https://github.com/o/r/compare/v0.2.0...v0.2.1) (2026-11-23)",
		"",
		"### Bug Fixes",
		"",
		"* mend the [button](https://example.invalid) ([#30](https://github.com/o/r/issues/30))",
		"",
		"## 0.1.0 (2026-11-21)",
		"",
		"### Features",
		"",
		"* add the gate set ([#1](https://github.com/o/r/issues/1))",
		"",
		"## [0.0.9](https://github.com/o/r/compare/x...y) (2026-11-20)",
	].join("\n");

	it("reads every release heading, newest first, with its date", () => {
		expect(
			parseChangelog(changelog).map(({ version, date }) => [version, date]),
		).toEqual([
			["0.3.0", "2026-11-24"],
			["0.2.1", "2026-11-23"],
			["0.1.0", "2026-11-21"],
			["0.0.9", "2026-11-20"],
		]);
	});

	it("summarises each release by its first Features entry, references stripped", () => {
		const [latest, , first] = parseChangelog(changelog);

		expect(latest?.summary).toBe("Verify the live site");
		expect(first?.summary).toBe("Add the gate set");
	});

	it("falls back to the first entry when a release has no Features", () => {
		expect(parseChangelog(changelog)[1]?.summary).toBe("Mend the button");
	});

	it("leaves the summary empty for a release with no entries at all", () => {
		expect(parseChangelog(changelog)[3]?.summary).toBe("");
	});

	it("parses nothing from text that is not a changelog", () => {
		expect(parseChangelog("* stray entry\n## not a version\n")).toEqual([]);
	});

	it("parses this repository's own CHANGELOG.md", async () => {
		const { readFileSync } = await import("node:fs");
		const releases = parseChangelog(readFileSync("CHANGELOG.md", "utf8"));

		expect(releases.length).toBeGreaterThan(0);
		for (const release of releases) {
			expect(release.version).toMatch(/^\d+\.\d+\.\d+/);
			expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(release.summary.length).toBeGreaterThan(0);
		}
	});
});

describe("releaseCountLine", () => {
	it("counts one and several", () => {
		expect(releaseCountLine(1)).toBe("1 release, newest first.");
		expect(releaseCountLine(3)).toBe("3 releases, newest first.");
	});
});

describe("renderOnboardingPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	it("renders the title, a summary, then the headed sections in order", () => {
		renderOnboardingPage(root);

		expect(root.querySelector("h1")?.textContent).toBe(ONBOARDING_TITLE);
		expect(ONBOARDING_TITLE).toBe("Welcome to the scrum team");
		expect(
			root.querySelector("[data-testid='onboarding-summary']")?.textContent,
		).toBe(ONBOARDING_SUMMARY);
		expect(
			[...root.querySelectorAll("h2")].map((h2) => h2.textContent),
		).toEqual([
			...ONBOARDING_SECTIONS.map((section) => section.title),
			ONBOARDING_INDEX_TITLE,
		]);
		expect(ONBOARDING_SECTIONS.map((section) => section.id)).toEqual([
			"welcome",
			"planning",
			"flow",
			"bug",
			"story",
			"after",
		]);
	});

	it("has a contents list whose links point at each section", () => {
		renderOnboardingPage(root);

		const contents = [
			...root.querySelectorAll("[data-testid='onboarding-contents'] a"),
		];
		expect(contents.map((a) => a.textContent)).toEqual(
			ONBOARDING_SECTIONS.map((section) => section.title),
		);
		for (const a of contents) {
			expect(root.querySelector(a.getAttribute("href") ?? "")).not.toBeNull();
		}
	});

	it("tabulates the four steps, then lists the whole workflow", () => {
		renderOnboardingPage(root);

		const flow = root.querySelector("[data-testid='onboarding-flow']");
		expect(flow?.querySelectorAll("tbody tr")).toHaveLength(4);
		expect(flow?.querySelectorAll("ol.onboarding-steps li")).toHaveLength(14);
		expect(flow?.textContent).toContain("our own short version");
	});

	it("shows a table and an info note where a section has them", () => {
		renderOnboardingPage(root);

		expect(root.querySelectorAll("table")).toHaveLength(3);
		expect(root.textContent).toContain("daily stand-up");
		expect(root.querySelectorAll(".onboarding-note")).toHaveLength(4);
		expect(
			root.querySelector("[data-testid='onboarding-after'] .onboarding-note")
				?.textContent,
		).toContain("The post-mortem is not built yet.");
		expect(root.textContent).not.toContain("Sprint 3 builds");
	});

	it("links the bug, story and epic templates, each once", () => {
		renderOnboardingPage(root);

		const hrefs = (id: string) =>
			root.querySelector(`[data-testid='${id}']`)?.getAttribute("href");
		expect(hrefs("onboarding-bug-link")).toBe(BUG_TEMPLATE_HREF);
		expect(hrefs("onboarding-story-link")).toBe(STORY_TEMPLATE_HREF);
		expect(hrefs("onboarding-epic-link")).toBe(EPIC_TEMPLATE_HREF);
		expect(
			root.querySelectorAll(
				"[data-testid^='onboarding-bug'][href], [data-testid^='onboarding-story'][href], [data-testid^='onboarding-epic'][href]",
			),
		).toHaveLength(3);
	});

	it("ends with an index of the team and the three templates", () => {
		renderOnboardingPage(root);

		const items = [
			...root.querySelectorAll("[data-testid='onboarding-index'] a"),
		];
		expect(items.map((a) => a.getAttribute("href"))).toEqual([
			TEAM_HREF,
			BUG_TEMPLATE_HREF,
			STORY_TEMPLATE_HREF,
			EPIC_TEMPLATE_HREF,
			FIELD_GUIDE_HREF,
		]);
		expect(ONBOARDING_INDEX).toHaveLength(5);
		expect([...root.querySelectorAll("h2")].at(-1)?.textContent).toBe(
			ONBOARDING_INDEX_TITLE,
		);
	});
});
