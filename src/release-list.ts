/**
 * The published releases, read from the GitHub API at build time (ST-102),
 * for the release report page. Only vite.config.ts imports this file, so
 * the page's bundle carries none of it.
 */
import type { PublishedRelease } from "./release-report";
import { type Fetch, ownerAndName } from "./release-reviews";

interface ApiRelease {
	readonly tag_name: string;
	readonly draft: boolean;
	readonly published_at: string | null;
}

/**
 * Every published release, a page of 100 at a time. A release workflow
 * builds before it publishes, so the version being built is added, dated
 * today, when the list does not have it yet. Throws, and so fails the build,
 * on an HTTP error or an answer with no releases in it.
 */
export async function readReleases(
	repo: string,
	token: string,
	fetchFn: Fetch,
	version: string,
	now: Date = new Date(),
): Promise<PublishedRelease[]> {
	const { owner, name } = ownerAndName(repo);
	const releases: PublishedRelease[] = [];
	for (let page = 1; ; page++) {
		const response = await fetchFn(
			`https://api.github.com/repos/${owner}/${name}/releases?per_page=100&page=${page}`,
			{ headers: { authorization: `bearer ${token}` } },
		);
		if (!response.ok) {
			throw new Error(
				`GitHub API answered ${response.status} reading releases`,
			);
		}
		const list = (await response.json()) as readonly ApiRelease[];
		for (const release of list) {
			if (!release.draft && release.published_at) {
				releases.push({
					tag: release.tag_name,
					date: release.published_at.slice(0, 10),
				});
			}
		}
		if (list.length < 100) {
			break;
		}
	}
	if (releases.length === 0) {
		throw new Error("no published releases found for the release report");
	}
	const current = `v${version}`;
	if (!releases.some(({ tag }) => tag === current)) {
		releases.push({ tag: current, date: now.toISOString().slice(0, 10) });
	}
	return releases;
}
