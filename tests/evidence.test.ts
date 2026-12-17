import { describe, expect, it } from "vitest";
import {
	EVIDENCE,
	evidenceFor,
	fileUrl,
	listNumbers,
	REPO,
	releaseReviewEvidence,
	releaseReviewText,
	releaseUrl,
	runUrl,
	UNAPPROVED_RELEASES_LINK,
	withReleaseReviews,
} from "../src/evidence";

const OWN_REPO = "https://github.com/keonikaku/rm/";

describe("the evidence file", () => {
	it("is not empty in any section", () => {
		for (const section of ["rollback", "proof", "limit"] as const) {
			expect(evidenceFor(section).length).toBeGreaterThan(0);
		}
	});

	it("dates every entry, as a real calendar date", () => {
		for (const entry of EVIDENCE) {
			expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(new Date(`${entry.date}T00:00:00Z`).toISOString()).toBe(
				`${entry.date}T00:00:00.000Z`,
			);
		}
	});

	it("tags every entry observed or inferred, nothing else", () => {
		for (const entry of EVIDENCE) {
			expect(["observed", "inferred"]).toContain(entry.tag);
		}
	});

	it("links every entry to this repository, absolutely", () => {
		for (const entry of EVIDENCE) {
			expect(entry.links.length).toBeGreaterThan(0);
			expect(entry.links.some((link) => link.href.startsWith(OWN_REPO))).toBe(
				true,
			);
			for (const link of entry.links) {
				expect(link.href.startsWith(OWN_REPO)).toBe(true);
				expect(link.text.length).toBeGreaterThan(0);
			}
		}
	});

	it("names the run a run link points to", () => {
		for (const entry of EVIDENCE) {
			for (const link of entry.links) {
				const run = /\/actions\/runs\/(\d+)$/.exec(link.href)?.[1];
				if (run) {
					expect(link.text).toContain(run);
				}
			}
		}
	});

	it("labels the rollback as a drill, not an incident", () => {
		const drill = evidenceFor("rollback").filter((entry) =>
			/\bdrill\b/i.test(entry.text),
		);

		expect(drill.length).toBeGreaterThan(0);
		expect(drill[0]?.text).toContain("Drill, not an incident.");
		expect(drill[0]?.tag).toBe("observed");
	});

	it("keeps an inferred claim out of an observed entry", () => {
		for (const entry of EVIDENCE.filter((item) => item.tag === "observed")) {
			expect(entry.text).not.toMatch(/\binferred\b/i);
		}
	});

	it("cites the drill's two runs", () => {
		const hrefs = evidenceFor("rollback").flatMap((entry) =>
			entry.links.map((link) => link.href),
		);

		expect(hrefs).toContain(runUrl("45278248966"));
		expect(hrefs).toContain(runUrl("45281128227"));
	});

	it("filters a supplied list by section", () => {
		const [first] = EVIDENCE;
		expect(first).toBeDefined();
		if (first) {
			expect(evidenceFor(first.section, [first])).toEqual([first]);
			expect(
				evidenceFor(first.section === "limit" ? "proof" : "limit", [first]),
			).toEqual([]);
		}
	});
});

describe("link builders", () => {
	it("build absolute links to this repository", () => {
		expect(REPO).toBe("https://github.com/keonikaku/rm");
		expect(runUrl("1")).toBe(`${OWN_REPO}actions/runs/1`);
		expect(fileUrl("docs/RELEASE.md")).toBe(
			`${OWN_REPO}blob/main/docs/RELEASE.md`,
		);
		expect(releaseUrl("0.3.0")).toBe(`${OWN_REPO}releases/tag/v0.3.0`);
	});
});

describe("the release pull requests' review record (ST-053)", () => {
	const reviews = {
		date: "2026-12-17",
		approved: [11, 19],
		unapproved: [6, 42, 44],
	};

	it("no longer says by hand that release pull requests are approved", () => {
		for (const entry of EVIDENCE) {
			expect(entry.text).not.toMatch(/release pull requests?.*approved/i);
			expect(entry.text).not.toContain("without a bypass");
		}
	});

	it("lists numbers the way the page writes them", () => {
		expect(listNumbers([])).toBe("");
		expect(listNumbers([6])).toBe("6");
		expect(listNumbers([6, 42])).toBe("6 and 42");
		expect(listNumbers([6, 42, 44])).toBe("6, 42 and 44");
	});

	it("states the counts and names every unapproved pull request", () => {
		expect(releaseReviewText(reviews)).toBe(
			"5 release pull requests, authored by the release App, have been merged: 2 with an approving review and 3 with none, pull requests 6, 42 and 44. Counted from the GitHub API when this page was built.",
		);
	});

	it("speaks of one pull request in the singular, and names none when all were approved", () => {
		expect(
			releaseReviewText({ date: "2026-12-17", approved: [], unapproved: [6] }),
		).toBe(
			"1 release pull request, authored by the release App, has been merged: 0 with an approving review and 1 with none, pull request 6. Counted from the GitHub API when this page was built.",
		);
		expect(
			releaseReviewText({ date: "2026-12-17", approved: [11], unapproved: [] }),
		).toBe(
			"1 release pull request, authored by the release App, has been merged: 1 with an approving review and 0 with none. Counted from the GitHub API when this page was built.",
		);
	});

	it("makes an observed limit, dated the day it was read, linked to GitHub's own search", () => {
		const entry = releaseReviewEvidence(reviews);
		expect(entry.section).toBe("limit");
		expect(entry.tag).toBe("observed");
		expect(entry.date).toBe("2026-12-17");
		expect(entry.links).toEqual([UNAPPROVED_RELEASES_LINK]);
		expect(UNAPPROVED_RELEASES_LINK.href).toBe(
			`${OWN_REPO}pulls?q=is%3Apr%20is%3Amerged%20author%3Aapp%2Frelease-pipeline-releaser%20-review%3Aapproved`,
		);
	});

	it("is appended as the last limit when there is a record, and left out when there is none", () => {
		expect(withReleaseReviews(EVIDENCE, null)).toBe(EVIDENCE);
		const shown = withReleaseReviews(EVIDENCE, reviews);
		expect(shown.slice(0, EVIDENCE.length)).toEqual(EVIDENCE);
		expect(evidenceFor("limit", shown).at(-1)).toEqual(
			releaseReviewEvidence(reviews),
		);
	});
});
