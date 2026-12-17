import { describe, expect, it, vi } from "vitest";
import { REPO } from "../src/evidence";
import {
	type Fetch,
	GRAPHQL_URL,
	ownerAndName,
	RELEASE_APP_LOGIN,
	readReleaseReviews,
	tallyReleaseReviews,
} from "../src/release-reviews";

const pr = (number: number, reviewDecision: string | null, login: string) => ({
	number,
	reviewDecision,
	author: { login },
});

const page = (
	nodes: readonly unknown[],
	hasNextPage = false,
	endCursor: string | null = null,
) =>
	new Response(
		JSON.stringify({
			data: {
				repository: {
					pullRequests: { pageInfo: { hasNextPage, endCursor }, nodes },
				},
			},
		}),
	);

const NOW = new Date("2026-12-17T05:00:00Z");

describe("ownerAndName", () => {
	it("splits this repository's address", () => {
		expect(ownerAndName(REPO)).toEqual({ owner: "keonikaku", name: "rm" });
	});

	it("refuses anything that is not a GitHub repository address", () => {
		expect(() => ownerAndName("https://example.com/a/b")).toThrow(
			/not a GitHub repository address/,
		);
	});
});

describe("tallyReleaseReviews", () => {
	it("keeps only the release App's pull requests, sorted, split by approval", () => {
		expect(
			tallyReleaseReviews(
				[
					pr(42, "REVIEW_REQUIRED", RELEASE_APP_LOGIN),
					pr(11, "APPROVED", RELEASE_APP_LOGIN),
					pr(12, "APPROVED", "someone-else"),
					pr(6, null, RELEASE_APP_LOGIN),
					{ number: 7, reviewDecision: "APPROVED", author: null },
				],
				"2026-12-17",
			),
		).toEqual({ date: "2026-12-17", approved: [11], unapproved: [6, 42] });
	});
});

describe("readReleaseReviews", () => {
	it("reads every page, with the token, and dates the record in UTC", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValueOnce(
				page([pr(6, "REVIEW_REQUIRED", RELEASE_APP_LOGIN), null], true, "c1"),
			)
			.mockResolvedValueOnce(page([pr(11, "APPROVED", RELEASE_APP_LOGIN)]));

		await expect(
			readReleaseReviews(REPO, "t0k", fetchFn, NOW),
		).resolves.toEqual({ date: "2026-12-17", approved: [11], unapproved: [6] });
		expect(fetchFn).toHaveBeenCalledTimes(2);
		const [url, init] = fetchFn.mock.calls[1] ?? [];
		expect(url).toBe(GRAPHQL_URL);
		expect(init?.method).toBe("POST");
		expect(
			(init?.headers as Record<string, string> | undefined)?.authorization,
		).toBe("bearer t0k");
		expect(JSON.parse(String(init?.body)).variables).toEqual({
			owner: "keonikaku",
			name: "rm",
			after: "c1",
		});
	});

	it("uses today when no date is given", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValue(page([pr(11, "APPROVED", RELEASE_APP_LOGIN)]));
		const reviews = await readReleaseReviews(REPO, "t", fetchFn);
		expect(reviews.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it("fails on an HTTP error", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValue(new Response("no", { status: 401 }));
		await expect(readReleaseReviews(REPO, "t", fetchFn, NOW)).rejects.toThrow(
			/answered 401/,
		);
	});

	it("fails on a GraphQL error", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValue(
				new Response(JSON.stringify({ errors: [{ message: "bad" }] })),
			);
		await expect(readReleaseReviews(REPO, "t", fetchFn, NOW)).rejects.toThrow(
			/API error reading pull requests: bad/,
		);
	});

	it("fails on an answer without pull requests in it", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValue(new Response(JSON.stringify({ data: {} })));
		await expect(readReleaseReviews(REPO, "t", fetchFn, NOW)).rejects.toThrow(
			/no pull requests in it/,
		);
	});

	it("fails rather than report that no release pull request exists", async () => {
		const fetchFn = vi
			.fn<Fetch>()
			.mockResolvedValue(page([pr(1, "APPROVED", "someone-else")]));
		await expect(readReleaseReviews(REPO, "t", fetchFn, NOW)).rejects.toThrow(
			/no merged pull requests by release-pipeline-releaser/,
		);
	});
});
