import { expect, test } from "@playwright/test";
import { EVIDENCE, type EvidenceSection, REPO } from "../src/evidence";
import {
	BYLINE,
	DETAIL_HREF,
	DETAIL_TITLE,
	FLOW_DETAIL_LINK_TEXT,
	GATES,
	LANDING_LINKS,
	LEAD,
	SECTIONS,
	summarise,
	summaryLine,
	TITLE,
} from "../src/main";

/*
 * In the `e2e` gate these run against `dist` as built by the build job and
 * downloaded here. In phase 3 the same file runs against the deployed address,
 * filtered to @smoke. Nothing in it knows which, which is the point: a spec
 * that behaves differently against production is not evidence about production.
 *
 * Pages are opened with "./", not "/". Against the deployed project site, "/"
 * is the root of the domain, which is a different site; "./" is this one.
 */

/* Set by deploy.yml for the live smoke: the version and commit prepare
   verified on the release it just deployed. Unset in the e2e gate. */
const expectedVersion = process.env.EXPECTED_VERSION;
const expectedCommit = process.env.EXPECTED_COMMIT;

/* How long to wait for the live site to serve the build just deployed. Pages
   answers through a CDN. Observed: `cache-control: max-age=600` and
   `x-cache: HIT`, and a query string does not get past it (same age and etag
   as the plain address). Inferred from that header, not observed: a cached
   copy can be served for up to ten minutes, so the first answer after a
   deploy can be the old build. Whether a deploy purges the cache is not
   observed. So the wait covers the whole max-age, 600 seconds, plus a minute.
   Visitors get the same cached copy, so this wait is part of the real time
   to restore, not test overhead. Bounded, so that a deploy which never shows
   up fails instead of hanging. Not a retry of the test: the test runs once
   and polls one value. */
const propagationMs =
	Number(process.env.SMOKE_PROPAGATION_SECONDS ?? "660") * 1000;

/* Set by deploy.yml for the live smoke, read from the stored build it just
   deployed: 0 when that build predates the landing page (v0.3.0 and
   earlier), so a rollback to it is smoked for what it has, not failed for
   what it never had. Unset in the e2e gate, and unset means expect the
   landing page: the build under test there is this commit's. The decision
   comes from the stored build, never from the live page, so a live page that
   lost the landing page because it is stale still fails. */
const expectLanding = process.env.EXPECT_LANDING !== "0";
const landingSkipReason =
	"the deployed build predates the landing page (EXPECT_LANDING=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-002): 0 when that build predates the new layout, the landing
   page plus a separate detail page (v0.4.0 and earlier). Its marker is
   <meta name="release-pipeline:page" content="detail" /> in detail.html.
   Unset in the e2e gate, and unset means expect the new layout. A build
   without the landing page cannot have the new layout, so EXPECT_LANDING=0
   implies it. */
const expectNewLayout = expectLanding && process.env.EXPECT_NEW_LAYOUT !== "0";
const newLayoutSkipReason =
	"the deployed build predates the new layout (EXPECT_NEW_LAYOUT=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-004): 0 when that build predates the flow diagram on the
   landing page (v0.5.0 and earlier). v0.5.0 has both page markers but no
   diagram, so the ST-002 marker alone cannot skip it; this one can. Its
   marker is <meta name="release-pipeline:feature" content="flow-diagram" />
   in index.html. Unset in the e2e gate, and unset means expect the diagram.
   A build without the new layout cannot have it, so EXPECT_NEW_LAYOUT=0
   implies it. */
const expectFlowDiagram =
	expectNewLayout && process.env.EXPECT_FLOW_DIAGRAM !== "0";
const flowDiagramSkipReason =
	"the deployed build predates the flow diagram (EXPECT_FLOW_DIAGRAM=0, read from the stored build)";

/* Where the gate set, the evidence and the live check are (ST-001): the
   detail page. A build from before the new layout had them on its only
   page, "./". */
const detail = expectNewLayout ? DETAIL_HREF : "./";

/* The h1 on that page: "The detail" in the new layout, the landing title on
   v0.4.0's single page, and "The gate set" before the landing page. */
const detailHeading = expectNewLayout
	? DETAIL_TITLE
	: expectLanding
		? TITLE
		: "The gate set";

test.describe("the gate set page", () => {
	test("renders the gate set @smoke", async ({ page }) => {
		const response = await page.goto(detail);

		/* The page is served, not just rendered. A 404 that renders a nice
		   looking shell is the failure this catches. */
		expect(response?.status()).toBe(200);

		/* Older builds have another h1 on this page; see detailHeading.
		   Each is rendered by the script, so any one asserts the bundle
		   loaded. */
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			detailHeading,
		);

		/* The count and the summary come from the same GATES the page is
		   built from, not a typed number, so adding a gate changes the page
		   and this spec together. */
		await expect(page.getByTestId("gates").locator("li")).toHaveCount(
			GATES.length,
		);
		await expect(page.getByTestId("summary")).toHaveText(
			summaryLine(summarise(GATES)),
		);
	});

	test("names every gate the pipeline runs", async ({ page }) => {
		await page.goto(detail);

		for (const { id } of GATES) {
			await expect(page.locator(`li[data-gate="${id}"]`)).toBeVisible();
		}
	});

	test("marks the pull request only gate", async ({ page }) => {
		await page.goto(detail);

		await expect(page.locator('li[data-gate="pr-title"] .note')).toHaveText(
			"pull requests only",
		);
		await expect(page.locator('li[data-gate="lint"] .note')).toHaveCount(0);
	});

	/* REQ-4.2. The artifact names the commit it was built from. Tagged @smoke
	   because the question it answers, "what is actually running here", is the
	   first question to ask of a deployed site.

	   In the e2e gate the values are checked for shape only: which commit is
	   right depends on the build being tested. After a deploy, EXPECTED_VERSION
	   and EXPECTED_COMMIT name the release just deployed, and the live site
	   must serve exactly that build. It is polled until it does or the wait
	   above runs out. */
	test("names the version and commit it was built from @smoke", async ({
		request,
	}) => {
		const read = async () => {
			const response = await request.get("build-info.json");
			return response.ok() ? await response.json() : null;
		};

		if (expectedVersion && expectedCommit) {
			await expect
				.poll(
					async () => {
						const info = await read();
						return info && `${info.version} ${info.commit} ${info.dirty}`;
					},
					{
						message: `the live site to serve ${expectedVersion} at ${expectedCommit}, clean`,
						timeout: propagationMs,
						intervals: [2_000, 5_000, 10_000],
					},
				)
				.toBe(`${expectedVersion} ${expectedCommit} false`);
			return;
		}

		const info = await read();
		expect(info).not.toBeNull();
		expect(info.version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
		expect(info.commit).toMatch(/^[0-9a-f]{40}$/);
		expect(typeof info.dirty).toBe("boolean");
	});

	/* Phase 3, slice 6: the manual live check, the button a person can press
	   on the site itself. In the e2e gate the page and build-info.json come
	   from the same dist, so they must match. After a deploy the page must
	   also name exactly the build just deployed.

	   A build made before this check existed has no button. deploy.yml looks
	   in the stored build it is about to smoke and sets EXPECT_LIVE_CHECK=0
	   when the button is not there, so a rollback to such a release skips
	   this test, with the reason, instead of failing it. The decision comes
	   from the stored build, never from the live page: a live page that is
	   missing the button because it is stale must fail, not skip. */
	test("says which build it is and checks it against the server @smoke", async ({
		page,
	}) => {
		test.skip(
			process.env.EXPECT_LIVE_CHECK === "0",
			"the deployed build predates the live check (EXPECT_LIVE_CHECK=0, read from the stored build)",
		);

		await page.goto(detail);

		const built = page.getByTestId("page-build");
		if (expectedVersion && expectedCommit) {
			await expect(built).toHaveText(
				`This page was built from ${expectedVersion} at ${expectedCommit}.`,
			);
		} else {
			await expect(built).toHaveText(
				/^This page was built from \d+\.\d+\.\d+\S* at [0-9a-f]{40}\.$/,
			);
		}

		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();

		const result = page.getByRole("status");
		await expect(result).toHaveAttribute("data-result", "match");
		await expect(result).toHaveText(/: match\.$/);
	});

	/* The other answer, in a real browser: the server names a different
	   build than the one the page was built from. Not @smoke, because it
	   intercepts the request rather than asking the live server. */
	test("says MISMATCH when the server names another build", async ({
		page,
	}) => {
		await page.route("**/build-info.json", (route) =>
			route.fulfill({
				json: { version: "0.0.0", commit: "0".repeat(40), dirty: false },
			}),
		);
		await page.goto(detail);
		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();

		const result = page.getByRole("status");
		await expect(result).toHaveAttribute("data-result", "mismatch");
		await expect(result).toContainText(
			`the server now says 0.0.0 at ${"0".repeat(40)}: MISMATCH.`,
		);
	});

	/* The landing page (0.4.0). The words are imported from the source that
	   renders them, so the spec cannot drift from the page. Skipped, with
	   the reason, when the stored build predates it; see expectLanding. */
	test("leads with the title, the lead and the byline @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		/* ST-003 rewrote the lead after v0.4.0, so a build from before the new
		   layout carries the old words. Skipped by the ST-002 marker. */
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");

		await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
		await expect(page.getByTestId("lead")).toHaveText(LEAD);
		await expect(page.getByTestId("byline")).toHaveText(BYLINE);
	});

	test("has every section on the detail page, Now live last @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto(DETAIL_HREF);

		await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
		await expect(page.getByRole("heading", { level: 2 })).toHaveText([
			...SECTIONS,
		]);
	});

	/* ST-001: the short version first, the detail one click away, and a way
	   back. Followed by clicking, not by typing the address, so a broken href
	   fails here. */
	test("links the landing page and the detail page both ways @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
		await page.getByTestId("detail-link").click();
		await expect(page).toHaveURL(/\/detail\.html$/);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			DETAIL_TITLE,
		);

		await page.getByTestId("landing-link").click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
		await expect(page.getByTestId("lead")).toHaveText(LEAD);
	});

	/* ST-003: the intro's links, each to the real place on GitHub. The hrefs
	   are checked rather than followed, so the gate does not depend on
	   github.com; the detail link is followed above. */
	test("links the repository, docs/RELEASE.md and the releases @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		await expect(page.getByTestId("detail-link")).toBeVisible();
		for (const { id, text, href } of LANDING_LINKS) {
			const link = page.getByTestId(id);
			await expect(link).toBeVisible();
			await expect(link).toHaveText(text);
			await expect(link).toHaveAttribute("href", href);
		}
	});

	/* ST-004: the flow as a diagram on the landing page, six labels in the
	   order of FLOW in src/main.ts, as text in an ordered list, with a link
	   to the full flow text that is followed by clicking. */
	test("shows the six flow steps in order, linked to the full text @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);
		test.skip(!expectFlowDiagram, flowDiagramSkipReason);

		await page.goto("./");

		const diagram = page.getByRole("figure", {
			name: /How a change reaches production/,
		});
		await expect(diagram.getByRole("listitem")).toHaveText([
			"Change",
			"Gates",
			"Release",
			"Human approval",
			"Deploy and live check",
			"Backout record",
		]);

		await diagram.getByRole("link", { name: FLOW_DETAIL_LINK_TEXT }).click();
		await expect(page).toHaveURL(/\/detail\.html#flow$/);
		await expect(page.getByTestId("flow")).toBeVisible();
	});

	/* The commit hash belongs to the live check, on the detail page. The
	   landing page names no build at all. */
	test("shows no commit hash on the landing page @smoke", async ({ page }) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		await expect(page.getByTestId("lead")).toBeVisible();

		expect(await page.locator("body").textContent()).not.toMatch(
			/[0-9a-f]{40}/,
		);
		await expect(page.getByTestId("page-build")).toHaveCount(0);
	});

	/* ST-002: the build under test carries both markers deploy.yml greps
	   for, byte for byte, in the served HTML rather than the DOM, because
	   deploy.yml reads the stored files, not a rendered page. Not @smoke:
	   the stored build is what deploy.yml reads, and this gate is where a
	   rename would be caught before a release. */
	test("carries the markers the rollback smoke reads", async ({ request }) => {
		const landing = await request.get("./");
		expect(landing.status()).toBe(200);
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:page" content="landing" />',
		);

		const detailPage = await request.get(DETAIL_HREF);
		expect(detailPage.status()).toBe(200);
		expect(await detailPage.text()).toContain(
			'<meta name="release-pipeline:page" content="detail" />',
		);
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:feature" content="flow-diagram" />',
		);
	});

	/* 360px is the narrowest common phone width. Neither page may scroll
	   sideways there: long hashes and addresses must wrap, not push. */
	for (const [name, path] of [
		["landing", "./"],
		["detail", DETAIL_HREF],
	] as const) {
		test(`the ${name} page does not scroll sideways at 360px`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: 360, height: 780 });
			await page.goto(path);
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
			if (name === "landing") {
				await expect(page.getByTestId("flow-diagram")).toBeVisible();
			}
			if (name === "detail") {
				await expect(page.getByTestId("page-build")).toBeVisible();
			}

			const overflow = await page.evaluate(
				() =>
					document.documentElement.scrollWidth -
					document.documentElement.clientWidth,
			);
			expect(overflow).toBe(0);
		});
	}

	/* Every evidence link the page shows is an absolute link into this
	   repository, and the page shows exactly the links the evidence file
	   holds for that section: none dropped, none added by hand. Read from
	   the href attribute, not the resolved property, so a relative link
	   cannot pass by being resolved against the site. */
	test("links every piece of evidence to this repository @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);

		await page.goto(detail);

		const sections: readonly EvidenceSection[] = ["rollback", "proof", "limit"];
		for (const section of sections) {
			const expected = EVIDENCE.filter(
				(entry) => entry.section === section,
			).flatMap((entry) => entry.links.map((link) => link.href));
			expect(expected.length).toBeGreaterThan(0);

			const shown = await page
				.getByTestId(`evidence-${section}`)
				.locator("a")
				.evaluateAll((anchors) =>
					anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
				);

			expect(shown).toEqual(expected);
			for (const href of shown) {
				expect(href.startsWith(`${REPO}/`)).toBe(true);
			}
		}
	});

	/* The page's claim is that what is served is what was tested. Anything
	   fetched from another origin, a font, a script or an image, is outside
	   that check, so the page must not fetch any. Every request the browser
	   makes, including the live check's fetch of build-info.json, must go
	   to the page's own origin. Not @smoke: it asks nothing of the live
	   server that the bytes check does not already, and the answer depends
	   only on the build. Links are not requests, so links to GitHub are
	   fine. */
	test("requests nothing from any other origin", async ({ page }) => {
		const requested: string[] = [];
		page.on("request", (request) => requested.push(request.url()));

		await page.goto("./", { waitUntil: "networkidle" });
		await page.goto(DETAIL_HREF, { waitUntil: "networkidle" });
		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();
		await expect(page.getByRole("status")).toHaveAttribute("data-result", /.+/);
		await page.waitForLoadState("networkidle");

		const own = new URL(page.url()).origin;
		const web = requested.filter((url) => /^https?:/.test(url));
		expect(web.length).toBeGreaterThan(0);
		expect(web.filter((url) => new URL(url).origin !== own)).toEqual([]);
	});

	test("logs nothing to the console @smoke", async ({ page }) => {
		const problems: string[] = [];
		page.on("console", (message) => {
			if (message.type() === "error" || message.type() === "warning") {
				problems.push(`${message.type()}: ${message.text()}`);
			}
		});
		page.on("pageerror", (error) =>
			problems.push(`pageerror: ${error.message}`),
		);

		if (expectLanding) {
			await page.goto("./");
			await expect(page.getByTestId("lead")).toBeVisible();
		}
		await page.goto(detail);
		await expect(page.getByTestId("gates").locator("li").first()).toBeVisible();

		expect(problems).toEqual([]);
	});
});
