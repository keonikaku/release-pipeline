import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVIDENCE, type Evidence, REPO } from "../src/evidence";
import {
	type BuildId,
	BYLINE,
	builtFromLine,
	checkLive,
	compareBuild,
	comparisonLine,
	copyrightLine,
	DETAIL_HREF,
	DETAIL_LINK_TEXT,
	DETAIL_TITLE,
	FLOW_KEY,
	FLOW_STEPS,
	FLOWCHART,
	FOOTER_LINKS,
	type FooterBuild,
	flowLines,
	GATES,
	type Gate,
	HEADER_LINKS,
	HEADER_NAV_LABEL,
	LANDING_HREF,
	LANDING_LINK_TEXT,
	LEAD,
	type LiveCheck,
	NOT_READY_TEXT,
	type PageContent,
	parseChangelog,
	RELEASE_HISTORY_BODY,
	RELEASE_HISTORY_TITLE,
	type Release,
	readServerBuild,
	releaseCountLine,
	renderDetail,
	renderFooter,
	renderHeader,
	renderLanding,
	renderNotReady,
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

	/* ST-010: the links moved to the footer. The diagram's link to the
	   flow text (ST-004) is the only link left in the page body. */
	it("leaves its links to the footer, but for the diagram's", () => {
		renderLanding(root);

		expect(
			[...root.querySelectorAll("a")].map((a) => a.getAttribute("href")),
		).toEqual(["detail.html#flow"]);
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

	/* ST-009: the six-step list is gone, replaced by an ISO 5807 flowchart:
	   an ordered list in reading order, one item per node, each with its
	   shape, and the diagram's link to the flow section kept. */
	it("replaces the six-step list with the flowchart, linked to the full text", () => {
		renderLanding(root);

		const list = root.querySelector("[data-testid='flow-diagram']");
		expect(list?.tagName).toBe("OL");
		const items = [...(list?.querySelectorAll(":scope > li") ?? [])];
		expect(items).toHaveLength(FLOWCHART.length);
		const labels = items.map(
			(li) => li.querySelector(".fc-label")?.textContent,
		);
		expect(labels).toEqual(FLOWCHART.map((node) => node.label));
		expect(labels).not.toEqual([...FLOW_STEPS]);
		for (const step of ["Change", "Gates", "Human approval"]) {
			expect(labels).not.toContain(step);
		}
		expect(
			root
				.querySelector("[data-testid='flow-detail-link']")
				?.getAttribute("href"),
		).toBe("detail.html#flow");
	});

	it("draws every item of the approved flow, in reading order", () => {
		renderLanding(root);

		const read = [
			...root.querySelectorAll("[data-testid='flow-diagram'] > li"),
		].map((li) => li.textContent?.replace(/\s+/g, " ").trim());
		expect(read).toEqual([
			"Start: change ready",
			"Pull request",
			"Decision: Checks pass? Yes: Merge to main. No: Back to author to fix.",
			"Back to author to fix Then: Pull request.",
			"Merge to main",
			"Release pull request",
			"Decision: Release approved? Yes: Release run: tag a draft release. No: End: nothing releases.",
			"End: nothing releases",
			"Release run: tag a draft release",
			"Decision: Release checks pass? Yes: Deploy approved? No: End: release left as draft.",
			"End: release left as draft",
			"Decision: Deploy approved? Yes: Deploy stored build to live site. No: End: nothing deploys.",
			"End: nothing deploys",
			"Deploy stored build to live site",
			"Decision: Live checks pass? Yes: Backout record. No: Roll back to last good release.",
			"Backout record",
			"End: release live",
			"Manual step: Roll back to last good release",
			"Backout record",
			"End: previous release restored",
		]);
	});

	it("uses each shape for what ISO 5807 says it is for", () => {
		renderLanding(root);
		const shapeOf = (label: string) =>
			[
				...root.querySelectorAll<HTMLElement>(
					"[data-testid='flow-diagram'] > li",
				),
			]
				.filter((li) => li.querySelector(".fc-label")?.textContent === label)
				.map((li) => li.dataset.shape);

		for (const node of FLOWCHART) {
			const expected = /^(Start|End):/.test(node.label)
				? "terminator"
				: node.label.endsWith("?")
					? "decision"
					: node.id === "roll-back"
						? "manual"
						: "process";
			expect(node.shape).toBe(expected);
			expect(shapeOf(node.label)).toContain(expected);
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
		renderLanding(root);

		for (const li of root.querySelectorAll<HTMLElement>(
			"[data-testid='flow-diagram'] > li[data-shape='decision']",
		)) {
			expect(
				[...li.querySelectorAll(".fc-exit-word")].map((n) => n.textContent),
			).toEqual(["Yes", "No"]);
		}
		/* One drawn line per flow line: a stem down or an arrow across, each
		   with its arrowhead in style.css, none dashed. */
		const lines = flowLines(FLOWCHART);
		expect(root.querySelectorAll(".fc-stem, .fc-arrow")).toHaveLength(
			lines.length,
		);
		expect(lines.filter((line) => line.kind !== "down")).toEqual([
			{ from: "checks", to: "fix", kind: "right-up", exit: "No" },
			{ from: "fix", to: "pull-request", kind: "left" },
			{
				from: "release-approved",
				to: "end-no-release",
				kind: "right",
				exit: "No",
			},
			{
				from: "release-checks",
				to: "end-release-draft",
				kind: "right",
				exit: "No",
			},
			{
				from: "deploy-approved",
				to: "end-no-deploy",
				kind: "right",
				exit: "No",
			},
			{ from: "live-checks", to: "roll-back", kind: "right", exit: "No" },
		]);
	});

	/* release.yml: the release is tagged as a draft, the gates run again on
	   the tagged commit, and only then is it published and deployed. If
	   anything in that run fails, the release stays a draft. */
	it("checks the release run before the deploy, or leaves it a draft", () => {
		const node = (id: string) => FLOWCHART.find((entry) => entry.id === id);
		const run = node("release-run");
		expect(run?.label).not.toMatch(/check/i);
		const checks = node(run?.next ?? "");
		expect(checks).toMatchObject({
			shape: "decision",
			label: "Release checks pass?",
			yes: "deploy-approved",
		});
		expect(node(checks?.no ?? "")).toMatchObject({
			shape: "terminator",
			label: "End: release left as draft",
		});
		expect(node(checks?.yes ?? "")?.label).toBe("Deploy approved?");
	});

	it("says in the key that a process step is any step, not only the pipeline's", () => {
		expect(FLOW_KEY.find(({ shape }) => shape === "process")?.meaning).toBe(
			"a step in the process",
		);
	});

	it("rolls back by hand, then the backout record, then previous release restored", () => {
		const next = (id: string) => FLOWCHART.find((node) => node.id === id);
		const rollBack = next(next("live-checks")?.no ?? "");
		expect(rollBack?.shape).toBe("manual");
		const record = next(rollBack?.next ?? "");
		expect(record?.label).toBe("Backout record");
		const end = next(record?.next ?? "");
		expect(end).toMatchObject({
			shape: "terminator",
			label: "End: previous release restored",
		});
		const live = next(next(next("live-checks")?.yes ?? "")?.next ?? "");
		expect(live).toMatchObject({
			shape: "terminator",
			label: "End: release live",
		});
	});

	it("shows a key with each shape used, including the trapezoid", () => {
		renderLanding(root);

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
		expect(new Set(FLOWCHART.map((node) => node.shape))).toEqual(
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
					next: "b",
				},
				{ id: "b", shape: "process", label: "B", column: "main", row: 3 },
			]),
		).toThrow("no way to draw a to b");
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

	it("shows no commit hash and no live check", () => {
		renderLanding(root);

		expect(root.textContent).not.toMatch(/[0-9a-f]{40}/);
		expect(root.querySelector("[data-testid='live-check']")).toBeNull();
		expect(root.querySelector("[data-testid='page-build']")).toBeNull();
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
	it("renders no forbidden word and no home path, on either page", () => {
		const landing = document.createElement("main");
		renderLanding(landing);
		renderDetail(root, content());
		const footers = (["landing", "detail"] as const).map((name) => {
			const footer = document.createElement("footer");
			renderFooter(footer, name, { ...page, year: 2026 });
			return footer;
		});
		const header = document.createElement("header");
		renderHeader(header);

		const word = new RegExp(`\\b${["C", "A", "B"].join("")}\\b`, "i");
		const home = /\/Users\/|\/home\/|~\/|[A-Z]:\\/;
		const board = new RegExp(["change", "advisory"].join("\\s+"), "i");
		for (const page of [landing, root, header, ...footers]) {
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

describe("renderNotReady", () => {
	let container: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		container = document.createElement("div");
		document.body.append(container);
	});

	/* ST-021: the strip's exact words, then the empty Release history
	   heading with only TODO under it. No link, and no h1 or h2, so the
	   landing page's headings are unchanged. */
	it("renders the strip, then the heading with only TODO under it", () => {
		renderNotReady(container);

		const strip = container.querySelector("[data-testid='not-ready-strip']");
		expect(strip?.textContent).toBe(
			"Release history: coming soon. This section is not finished yet.",
		);
		expect(NOT_READY_TEXT).toBe(strip?.textContent);
		expect(container.firstElementChild).toBe(strip);

		const section = container.querySelector("[data-testid='release-history']");
		expect(section?.previousElementSibling).toBe(strip);
		const heading = section?.querySelector("h3");
		expect(heading?.textContent).toBe(RELEASE_HISTORY_TITLE);
		expect(RELEASE_HISTORY_TITLE).toBe("Release history");
		expect(section?.getAttribute("aria-labelledby")).toBe(heading?.id);
		expect(
			[...(section?.children ?? [])].map((node) => [
				node.tagName,
				node.textContent,
			]),
		).toEqual([
			["H3", "Release history"],
			["P", RELEASE_HISTORY_BODY],
		]);
		expect(RELEASE_HISTORY_BODY).toBe("TODO");

		expect(container.querySelectorAll("a")).toHaveLength(0);
		expect(container.querySelectorAll("h1, h2")).toHaveLength(0);
	});

	it("replaces previous content instead of appending to it", () => {
		renderNotReady(container);
		renderNotReady(container);

		expect(
			container.querySelectorAll("[data-testid='not-ready-strip']"),
		).toHaveLength(1);
		expect(container.querySelectorAll("h3")).toHaveLength(1);
	});
});

describe("renderHeader", () => {
	let header: HTMLElement;

	beforeEach(() => {
		document.body.innerHTML = "";
		header = document.createElement("header");
		document.body.append(header);
	});

	it("links Home, QA and LinkedIn, in that order, in the same tab", () => {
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
				id: "header-linkedin-link",
				text: "LinkedIn",
				href: "https://www.linkedin.com/in/keonikaku",
			},
		]);
		for (const link of links) {
			expect(link.hasAttribute("target")).toBe(false);
		}
		expect(HEADER_LINKS).toHaveLength(3);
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
		expect(header.querySelectorAll("a")).toHaveLength(3);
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
			FOOTER_LINKS.map(({ id, text, href }) => ({ id, text, href })),
		);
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
