import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVIDENCE, type Evidence, REPO } from "../src/evidence";
import {
	BACKLOG_STATUS,
	type BuildId,
	BYLINE,
	builtFromLine,
	checkLive,
	compareBuild,
	comparisonLine,
	copyrightLine,
	DEPLOYMENT_RULES_HREF,
	DEPLOYMENT_RULES_LINK,
	DEPLOYMENT_RULES_TITLE,
	DETAIL_HREF,
	DETAIL_LINK_TEXT,
	DETAIL_TITLE,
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
	HEADER_NAV_LABEL,
	LANDING_HREF,
	LANDING_LINK_TEXT,
	LEAD,
	type LiveCheck,
	type PageContent,
	PLANNED_STATUS,
	parseChangelog,
	type Release,
	RULE_STATUS,
	RULES_GATES,
	RULES_LIMIT,
	RULES_NOTE,
	readServerBuild,
	releaseCountLine,
	renderDeploymentRulesPage,
	renderDetail,
	renderFlowchartPage,
	renderFooter,
	renderHeader,
	renderLanding,
	SECTIONS,
	shortCommit,
	summarise,
	summaryLine,
	TITLE,
	versionLabel,
} from "../src/main";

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

	it("renders the intro and nothing else: one h1, no sections", () => {
		renderLanding(root);

		expect(
			[...root.querySelectorAll("h1")].map((node) => node.textContent),
		).toEqual([TITLE]);
		expect(root.querySelectorAll("h2")).toHaveLength(0);
		expect(root.querySelectorAll("section")).toHaveLength(0);
	});

	it("carries the lead and the byline exactly", () => {
		renderLanding(root);

		expect(root.querySelector("[data-testid='lead']")?.textContent).toBe(
			"A release pipeline for a small site. Every change runs automated checks in GitHub Actions before it merges, and a person approves each release before it goes to production.",
		);
		expect(root.querySelector("[data-testid='byline']")?.textContent).toBe(
			"Release manager and product owner: Keoni Kakugawa. Built by an AI agent team under his direction.",
		);
		expect(LEAD).toBe(root.querySelector("[data-testid='lead']")?.textContent);
		expect(BYLINE).toBe(
			root.querySelector("[data-testid='byline']")?.textContent,
		);
	});

	/* ST-010: the links moved to the footer. ST-023: the flowchart, and
	   with it the diagram's link to the flow text, moved to its own page.
	   ST-025: the one link left in the body is the deployment rules note. */
	it("leaves its links to the footer and the flowchart to its own page", () => {
		renderLanding(root);

		expect(
			[...root.querySelectorAll("a")].map((a) => a.getAttribute("href")),
		).toEqual([DEPLOYMENT_RULES_HREF]);
		expect(root.querySelector("[data-testid='flow-diagram']")).toBeNull();
		expect(root.querySelector("figure")).toBeNull();
		expect(root.querySelector("[data-testid='detail-link']")).toBeNull();
		expect(root.querySelector("[data-testid='landing-links']")).toBeNull();
	});

	/* ST-003: the intro says what this is and how it works, not the title
	   again, and never names a build or a run. */
	it("does not repeat the title and names no hash or run", () => {
		renderLanding(root);
		const intro = root.querySelector(".intro")?.textContent ?? "";

		expect(LEAD.startsWith(TITLE)).toBe(false);
		expect(LEAD).toContain("GitHub Actions");
		expect(LEAD).not.toMatch(/weekly|sprint/i);
		expect(BYLINE).toContain("AI");
		expect(intro).not.toMatch(/\b[0-9a-f]{7,40}\b/);
		expect(intro).not.toMatch(/\brun\s*#?\d|\b\d{9,}\b/i);
	});

	/* ST-025 AC 11: one or two sentences that name "Deployment rules",
	   carry the status words and link to the page. */
	it("ends the intro with the deployment rules note, linked", () => {
		renderLanding(root);

		const note = root.querySelector(".intro [data-testid='rules-note']");
		expect(note?.textContent).toBe(RULES_NOTE);
		expect(RULES_NOTE).toBe(
			"Deployment rules: no production deploys 10:00-16:00 US Eastern on weekdays. Rule written, not enforced yet.",
		);
		expect(RULES_NOTE.split(/(?<=\.)\s/)).toHaveLength(2);
		const link = note?.querySelector("a");
		expect(link?.textContent).toBe("Deployment rules");
		expect(link?.getAttribute("href")).toBe("deployment-rules.html");
		expect(note?.textContent).toContain(RULE_STATUS);
		expect(root.querySelector(".intro")?.lastElementChild).toBe(note);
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

	it("names the deploy gates and the planned freeze window", () => {
		renderDetail(root, content());

		expect(
			[...root.querySelectorAll("[data-testid='deploy-gates'] code")].map(
				(node) => node.textContent,
			),
		).toEqual(["approval", "smoke", "live bytes"]);
		expect(root.querySelector("[data-testid='freeze']")?.textContent).toBe(
			"Freeze window: planned - rules being written by the release manager.",
		);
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
			"https://github.com/keonikaku/release-pipeline/releases/tag/v1.2.3",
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
		expect(root.querySelectorAll("section")).toHaveLength(0);
	});

	/* The page goes on a resume. These must never appear in it. The word is
	   assembled rather than written, so this file does not contain it either.
	   Employer names: the list is Nova's to supply, and is kept out of the
	   repository for the same reason. */
	it("renders no forbidden word and no home path, on any page", () => {
		const landing = document.createElement("main");
		renderLanding(landing);
		const chart = document.createElement("main");
		renderFlowchartPage(chart);
		const rules = document.createElement("main");
		renderDeploymentRulesPage(rules);
		renderDetail(root, content());
		const footers = (
			["landing", "detail", "flowchart", "deployment-rules"] as const
		).map((name) => {
			const footer = document.createElement("footer");
			renderFooter(footer, name, { ...page, year: 2026 });
			return footer;
		});
		const header = document.createElement("header");
		renderHeader(header);

		const word = new RegExp(`\\b${["C", "A", "B"].join("")}\\b`, "i");
		const home = /\/Users\/|\/home\/|~\/|[A-Z]:\\/;
		const board = new RegExp(["change", "advisory"].join("\\s+"), "i");
		for (const page of [landing, chart, rules, root, header, ...footers]) {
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
});

describe("renderDeploymentRulesPage", () => {
	let root: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		root = document.createElement("main");
		document.body.append(root);
	});

	const rows = (): Readonly<Record<string, string>> =>
		Object.fromEntries(
			[...root.querySelectorAll("[data-testid='rule-rows'] > div")].map(
				(row) => [
					row.querySelector("dt")?.textContent ?? "",
					row.querySelector("dd")?.textContent ?? "",
				],
			),
		);

	/* AC 1. */
	it("renders its h1, Deployment rules, once", () => {
		renderDeploymentRulesPage(root);

		expect(
			[...root.querySelectorAll("h1")].map((h1) => h1.textContent),
		).toEqual([DEPLOYMENT_RULES_TITLE]);
		expect(DEPLOYMENT_RULES_TITLE).toBe("Deployment rules");
		expect(DEPLOYMENT_RULES_HREF).toBe("deployment-rules.html");
	});

	/* AC 2, 3, 8: the rule, production, each site's status; the status
	   next to the rule, exactly. */
	it("states gate 1 with its status next to it and where it applies", () => {
		renderDeploymentRulesPage(root);

		const gate = root.querySelector("[data-testid='rules-gate-1']");
		expect(gate?.querySelector("h2")?.textContent).toBe(
			"Gate 1: no deploy during US business hours",
		);
		expect(gate?.querySelector("h2")?.nextElementSibling?.textContent).toBe(
			"Rule written, not enforced yet",
		);
		expect(RULE_STATUS).toBe("Rule written, not enforced yet");

		const table = rows();
		expect(table.Rule).toContain(
			"No release to production 10:00 to 16:00 US Eastern, Monday to Friday except US holidays.",
		);
		expect(table.Rule).toContain("10:00 counts as inside the window");
		expect(table.Rule).toContain("US holidays are open, like weekends.");
		expect(table.Rule).not.toMatch(/holidays count as weekdays/i);
		expect(table.Status?.startsWith(RULE_STATUS)).toBe(true);
		expect(table.Production).toContain("keonikaku.github.io");
		expect(table["Where it applies: RM site"]).toContain(
			"keonikaku.github.io/release-pipeline/",
		);
		expect(table["Where it applies: RM site"]).toContain(RULE_STATUS);
		expect(table["Where it applies: QA site"]).toContain(
			"Rule written; not gated",
		);
	});

	/* AC 4, 5, 6. */
	it("keeps merging open, allows rollback, shows Hawaii and the planned exception", () => {
		renderDeploymentRulesPage(root);

		const table = rows();
		expect(table["What it covers"]).toContain(
			"Merging to main stays open at any time.",
		);
		expect(table.Rollback).toContain("Allowed inside the window");
		expect(table["Hawaii time"]).toContain("05:00-11:00 HST in winter");
		expect(table["Hawaii time"]).toContain("04:00-10:00 HST in summer");
		expect(table["Hawaii time"]?.split(/(?<=\.)\s/)).toHaveLength(2);
		const exception = table["Exception: email sign-off"] ?? "";
		expect(exception.startsWith(PLANNED_STATUS)).toBe(true);
		expect(PLANNED_STATUS).toBe("Planned, not built");
		for (const part of [
			"what is deploying",
			"why it must go in business hours",
			"a short summary of the tickets",
			"the rollback plan",
		]) {
			expect(exception).toContain(part);
		}
	});

	/* AC 6, 7: every gate with its status, word for word. */
	it("lists every gate with its exact status", () => {
		renderDeploymentRulesPage(root);

		const items = [
			...root.querySelectorAll("[data-testid='rule-gates'] > li"),
		].map((li) => [
			li.querySelector("strong")?.textContent,
			li.querySelector(".status")?.textContent,
		]);
		expect(items).toEqual([
			["Gate 1: no deploy during US business hours", RULE_STATUS],
			["Exception: email sign-off", PLANNED_STATUS],
			["Freeze window", BACKLOG_STATUS],
			["Release-blocking bugs", BACKLOG_STATUS],
			["Release scope", BACKLOG_STATUS],
			["Deploy window", BACKLOG_STATUS],
			["Rollback ready", BACKLOG_STATUS],
		]);
		expect(BACKLOG_STATUS).toBe("Not started / backlog");
		expect(RULES_GATES).toHaveLength(7);
	});

	/* AC 8: the single-account limit, linked to the detail page's. */
	it("states the single-account limit", () => {
		renderDeploymentRulesPage(root);

		expect(
			root.querySelector("[data-testid='rules-limit-text']")?.textContent,
		).toBe(
			"One account runs this pipeline. A gate can stop a deploy; it is not a second person's sign-off.",
		);
		expect(RULES_LIMIT).toContain("One account");
		const link = [...root.querySelectorAll("a")].map((a) => [
			a.textContent,
			a.getAttribute("href"),
		]);
		expect(link).toEqual([["Honest limits", "detail.html#limits"]]);
	});

	/* AC 9: "enforced" appears only in "Rule written, not enforced yet",
	   on every page and in every footer and header, and nothing says a
	   deploy is held, refused or checked by the time of day today. */
	it("never says a rule is enforced, on any page", () => {
		renderDeploymentRulesPage(root);
		const landing = document.createElement("main");
		renderLanding(landing);
		const chart = document.createElement("main");
		renderFlowchartPage(chart);
		const detail = document.createElement("main");
		renderDetail(detail, content());
		const header = document.createElement("header");
		renderHeader(header);
		const footer = document.createElement("footer");
		renderFooter(footer, "deployment-rules", { ...page, year: 2026 });

		for (const node of [root, landing, chart, detail, header, footer]) {
			const text = (node.textContent ?? "").replaceAll(RULE_STATUS, "");
			expect(text).not.toMatch(/enforc/i);
		}
		expect(root.textContent).toContain(
			"Today nothing stops a deploy because of the time of day.",
		);
	});

	it("replaces previous content instead of appending to it", () => {
		renderDeploymentRulesPage(root);
		renderDeploymentRulesPage(root);

		expect(root.querySelectorAll("h1")).toHaveLength(1);
		expect(root.querySelectorAll("section")).toHaveLength(3);
	});
});

describe("renderHeader", () => {
	let header: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		header = document.createElement("header");
		document.body.append(header);
	});

	it("links Home, QA, Flowchart and LinkedIn, in that order, in the same tab", () => {
		renderHeader(header);

		const links = [...header.querySelectorAll("nav a")];
		expect(
			links.map((a) => ({
				id: a.getAttribute("data-testid"),
				text: a.textContent,
				href: a.getAttribute("href"),
			})),
		).toEqual([
			{
				id: "header-home-link",
				text: "Home",
				href: "https://keonikaku.github.io/",
			},
			{
				id: "header-qa-link",
				text: "QA",
				href: "https://keonikaku.github.io/",
			},
			{
				id: "header-flowchart-link",
				text: "Flowchart",
				href: "flowchart.html",
			},
			{
				id: "header-linkedin-link",
				text: "LinkedIn",
				href: "https://www.linkedin.com/in/keonikaku",
			},
		]);
		for (const link of links) {
			expect(link.hasAttribute("target")).toBe(false);
		}
		expect(HEADER_LINKS).toHaveLength(4);
	});

	/* ST-023 AC 6: on its own page the Flowchart link is the current page;
	   on the others no header link is. */
	it("marks the Flowchart link current on the flowchart page only", () => {
		const current = () =>
			[...header.querySelectorAll("a[aria-current]")].map((a) => [
				a.getAttribute("data-testid"),
				a.getAttribute("aria-current"),
			]);

		renderHeader(header, "flowchart");
		expect(current()).toEqual([["header-flowchart-link", "page"]]);
		for (const page of [
			"landing",
			"detail",
			"deployment-rules",
			undefined,
		] as const) {
			renderHeader(header, page);
			expect(current()).toEqual([]);
		}
	});

	it("names its navigation differently from the footer's", () => {
		renderHeader(header);
		const footer = document.createElement("footer");
		renderFooter(footer, "landing", { ...page, year: 2026 });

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
		expect(header.querySelectorAll("a")).toHaveLength(4);
		expect(header.textContent).not.toMatch(/tracker/i);
	});
});

describe("renderFooter", () => {
	const build: FooterBuild = {
		version: "1.2.3",
		commit: "0123456789abcdef0123456789abcdef01234567",
		year: 2031,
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

	it("links the detail page, the repository, the runbook and the releases on the landing page", () => {
		renderFooter(footer, "landing", build);

		expect(links()).toEqual([
			{ id: "detail-link", text: DETAIL_LINK_TEXT, href: "detail.html" },
			{ id: "repo-link", text: "GitHub repository", href: REPO },
			{
				id: "release-doc-link",
				text: "Release runbook",
				href: `${REPO}/blob/main/docs/RELEASE.md`,
			},
			{ id: "releases-link", text: "Releases", href: `${REPO}/releases` },
			{
				id: "deployment-rules-link",
				text: "Deployment rules",
				href: "deployment-rules.html",
			},
		]);
		expect(DETAIL_HREF).toBe("detail.html");
		expect(footer.querySelector("nav")?.getAttribute("aria-label")).toBe(
			"Site",
		);
	});

	it("links back to the summary first on the detail page", () => {
		renderFooter(footer, "detail", build);

		expect(links()[0]).toEqual({
			id: "landing-link",
			text: "Back to summary",
			href: "./",
		});
		expect(LANDING_LINK_TEXT).toBe("Back to summary");
		expect(LANDING_HREF).toBe("./");
		expect(links().slice(1)).toEqual(
			[...FOOTER_LINKS, DEPLOYMENT_RULES_LINK].map(({ id, text, href }) => ({
				id,
				text,
				href,
			})),
		);
	});

	/* ST-023 AC 9: the flowchart page's footer starts with the way back,
	   as the detail page's does. */
	it("links back to the summary first on the flowchart page", () => {
		renderFooter(footer, "flowchart", build);

		expect(links()).toEqual([
			{ id: "landing-link", text: "Back to summary", href: "./" },
			...[...FOOTER_LINKS, DEPLOYMENT_RULES_LINK].map(({ id, text, href }) => ({
				id,
				text,
				href,
			})),
		]);
	});

	/* ST-025 AC 10: every page's footer links the deployment rules page,
	   and its own footer starts with the way back. */
	it("links the deployment rules last on every page, back first on its own", () => {
		for (const name of [
			"landing",
			"detail",
			"flowchart",
			"deployment-rules",
		] as const) {
			renderFooter(footer, name, build);
			expect(links().at(-1)).toEqual({
				id: "deployment-rules-link",
				text: "Deployment rules",
				href: "deployment-rules.html",
			});
		}
		expect(links()[0]).toEqual({
			id: "landing-link",
			text: "Back to summary",
			href: "./",
		});
	});

	it("names the owner, the version and the year from the build", () => {
		renderFooter(footer, "landing", build);

		const text = (id: string) =>
			footer.querySelector(`[data-testid='${id}']`)?.textContent;
		expect(text("footer-owner")).toBe("Keoni Kakugawa");
		expect(text("footer-version")).toBe("v1.2.3");
		expect(text("footer-copyright")).toBe("\u00a9 2031 Keoni Kakugawa");
		expect(footer.textContent).not.toMatch(/all rights reserved/i);
		expect(footer.textContent).not.toContain("The application is the fixture");
	});

	it("shows only the short commit, aria-hidden, with nothing else in its element", () => {
		renderFooter(footer, "landing", build);

		const commit = footer.querySelector("[data-testid='footer-commit']");
		expect(commit?.textContent).toBe("0123456");
		expect(commit?.childNodes).toHaveLength(1);
		expect(commit?.getAttribute("aria-hidden")).toBe("true");
		expect(footer.textContent).not.toContain(build.commit);
	});

	it("replaces previous content instead of appending to it", () => {
		renderFooter(footer, "landing", build);
		renderFooter(footer, "detail", build);

		expect(footer.querySelectorAll("nav")).toHaveLength(1);
		expect(footer.querySelector("[data-testid='detail-link']")).toBeNull();
	});

	it("formats the build fields without typing any of them", () => {
		expect(versionLabel("0.6.0")).toBe("v0.6.0");
		expect(shortCommit("abcdef0123")).toBe("abcdef0");
		expect(copyrightLine(2027)).toBe("\u00a9 2027 Keoni Kakugawa");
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
				"https://github.com/keonikaku/release-pipeline/releases/tag/v1.2.3",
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
