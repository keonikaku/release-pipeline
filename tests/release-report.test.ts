import { describe, expect, it, vi } from "vitest";
import { RELEASE_REPORT_NO_DATA, renderReleaseReportPage } from "../src/main";
import { readReleases } from "../src/release-list";
import { ROLLBACKS, releaseReport } from "../src/release-report";

const releases = [
	{ tag: "v0.1.0", date: "2026-11-21" },
	{ tag: "v0.2.0", date: "2026-12-07" },
	{ tag: "v0.2.1", date: "2026-12-13" },
];

describe("releaseReport", () => {
	it("counts by week from Monday, empty weeks kept, and leaves drills out", () => {
		const report = releaseReport(releases, ROLLBACKS);

		expect(report.weeks).toEqual([
			{ start: "2026-11-16", feature: 1, fix: 0 },
			{ start: "2026-11-23", feature: 0, fix: 0 },
			{ start: "2026-11-30", feature: 0, fix: 0 },
			{ start: "2026-12-07", feature: 1, fix: 1 },
		]);
		expect([report.total, report.feature, report.fix]).toEqual([3, 2, 1]);
		expect(report.rollbacks).toBe(1);
		expect(report.failRate).toBeCloseTo(33.3, 1);
		expect(report.minutes).toBe(16);
		expect(releaseReport(releases, []).minutes).toBeNull();
	});
});

describe("renderReleaseReportPage", () => {
	it("shows the figures, a bar pair a week and the drill marked", () => {
		const root = document.createElement("main");
		renderReleaseReportPage(root, releases);

		expect(
			[...root.querySelectorAll("dd")].map((dd) => dd.textContent),
		).toEqual(["3", "1", "33.3%", "16 min"]);
		expect(root.querySelectorAll(".report-bar")).toHaveLength(8);
		expect(root.textContent).toContain("v0.1.0 (drill, not counted)");
	});

	it("says so when there is no build data", () => {
		const root = document.createElement("main");
		renderReleaseReportPage(root, null);

		expect(root.textContent).toContain(RELEASE_REPORT_NO_DATA);
	});
});

describe("readReleases", () => {
	const answer = (body: unknown, ok = true) =>
		vi.fn(
			async () =>
				new Response(JSON.stringify(body), { status: ok ? 200 : 500 }),
		);
	const published = {
		tag_name: "v0.1.0",
		draft: false,
		published_at: "2026-11-21T07:48:19Z",
	};
	const draft = { tag_name: "v0.2.0", draft: true, published_at: null };
	const repo = "https://github.com/o/n";
	const now = new Date("2026-12-18T00:00:00Z");

	it("drops drafts and adds the version being built", async () => {
		await expect(
			readReleases(repo, "t", answer([published, draft]), "0.2.0", now),
		).resolves.toEqual([
			{ tag: "v0.1.0", date: "2026-11-21" },
			{ tag: "v0.2.0", date: "2026-12-18" },
		]);
	});

	it("reads past a full page", async () => {
		const fetchFn = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(JSON.stringify(Array(100).fill(published))),
			)
			.mockResolvedValueOnce(new Response("[]"));

		await readReleases(repo, "t", fetchFn, "0.1.0", now);
		expect(fetchFn).toHaveBeenCalledTimes(2);
	});

	it("fails on an error or an empty list", async () => {
		await expect(
			readReleases(repo, "t", answer([], false), "0.1.0"),
		).rejects.toThrow("500");
		await expect(readReleases(repo, "t", answer([]), "0.1.0")).rejects.toThrow(
			"no published releases",
		);
	});
});
