/**
 * The release pull requests' review record, read from the GitHub API at
 * build time (ST-053).
 *
 * The page used to say, by hand, that release pull requests are approved and
 * then merged. Many were merged with no approving review, so the sentence
 * was wrong and nothing noticed. The counts are now generated: vite.config.ts
 * calls `readReleaseReviews` once per build and hands the result to the page
 * as `__RELEASE_REVIEWS__`, and evidence.ts turns it into the entry. A count
 * that is read when the page is built cannot drift from the repository the
 * way a typed one did.
 *
 * Only what the API returns is reported: which merged pull requests the
 * release App authored, and which of them GitHub records as approved
 * (at least one review in `reviews(states: APPROVED)`; not `reviewDecision`,
 * which is worked out from today's rules and so could move a past pull
 * request if the ruleset changed). Whether a merge without an approval went
 * through by admin bypass is not read here: the ruleset's rule-suites API
 * that records a bypass needs an admin token, which a build does not have.
 *
 * Kept out of evidence.ts so the page's bundle carries none of it: only
 * vite.config.ts imports this file.
 */

import type { ReleaseReviews } from "./evidence";

/** The release App's login, as the GraphQL API reports a pull request's author. */
export const RELEASE_APP_LOGIN = "release-pipeline-releaser";

export const GRAPHQL_URL = "https://api.github.com/graphql";

const QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { number author { login } reviews(states: APPROVED) { totalCount } }
    }
  }
}`;

interface PullRequestNode {
	readonly number: number;
	readonly reviews: { readonly totalCount: number } | null;
	readonly author: { readonly login: string } | null;
}

interface PullRequestPage {
	readonly data?: {
		readonly repository?: {
			readonly pullRequests?: {
				readonly pageInfo: {
					readonly hasNextPage: boolean;
					readonly endCursor: string | null;
				};
				readonly nodes: readonly (PullRequestNode | null)[];
			} | null;
		} | null;
	};
	readonly errors?: readonly { readonly message: string }[];
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Splits "https://github.com/owner/name" into its owner and name. */
export function ownerAndName(repo: string): { owner: string; name: string } {
	const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec(repo);
	if (!match?.[1] || !match[2]) {
		throw new Error(`not a GitHub repository address: ${repo}`);
	}
	return { owner: match[1], name: match[2] };
}

/** Sorts the release App's merged pull requests by whether they were approved. */
export function tallyReleaseReviews(
	nodes: readonly PullRequestNode[],
	date: string,
): ReleaseReviews {
	const release = nodes
		.filter((node) => node.author?.login === RELEASE_APP_LOGIN)
		.sort((a, b) => a.number - b.number);
	return {
		date,
		approved: release
			.filter((node) => (node.reviews?.totalCount ?? 0) > 0)
			.map((node) => node.number),
		unapproved: release
			.filter((node) => (node.reviews?.totalCount ?? 0) === 0)
			.map((node) => node.number),
	};
}

/**
 * Reads every merged pull request in the repository, a page of 100 at a
 * time, and tallies the release App's. Throws, and so fails the build, on
 * an HTTP error, a GraphQL error, an answer without the expected shape, or
 * no release pull requests at all: a page that says nothing was ever
 * reviewed is the quiet failure this exists to prevent.
 */
export async function readReleaseReviews(
	repo: string,
	token: string,
	fetchFn: Fetch,
	now: Date = new Date(),
): Promise<ReleaseReviews> {
	const { owner, name } = ownerAndName(repo);
	const nodes: PullRequestNode[] = [];
	let after: string | null = null;
	for (;;) {
		const response = await fetchFn(GRAPHQL_URL, {
			method: "POST",
			headers: {
				authorization: `bearer ${token}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({ query: QUERY, variables: { owner, name, after } }),
		});
		if (!response.ok) {
			throw new Error(
				`GitHub API answered ${response.status} reading pull requests`,
			);
		}
		const page = (await response.json()) as PullRequestPage;
		if (page.errors?.length) {
			throw new Error(
				`GitHub API error reading pull requests: ${page.errors.map((error) => error.message).join("; ")}`,
			);
		}
		const pulls = page.data?.repository?.pullRequests;
		if (!pulls) {
			throw new Error("GitHub API answer has no pull requests in it");
		}
		for (const node of pulls.nodes) {
			if (node) {
				nodes.push(node);
			}
		}
		if (!pulls.pageInfo.hasNextPage) {
			break;
		}
		after = pulls.pageInfo.endCursor;
	}
	const reviews = tallyReleaseReviews(nodes, now.toISOString().slice(0, 10));
	if (reviews.approved.length + reviews.unapproved.length === 0) {
		throw new Error(
			`no merged pull requests by ${RELEASE_APP_LOGIN} found; refusing to build a page that says none were ever reviewed`,
		);
	}
	return reviews;
}
