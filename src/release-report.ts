/**
 * The release report's figures (ST-102). The releases come from the GitHub
 * API at build time; rollbacks and drills are kept here by hand, from the
 * record in docs/RELEASE.md. Add a line when one happens. No simulated data.
 */
export interface PublishedRelease {
	readonly tag: string;
	/** YYYY-MM-DD, as GitHub reports it (UTC). */
	readonly date: string;
}

export interface Rollback {
	readonly date: string;
	readonly from: string;
	readonly to: string;
	/** A rehearsal: listed, and left out of the figures. */
	readonly drill: boolean;
	/** From the release going live to the older one passing smoke. */
	readonly minutes?: number;
}

export const ROLLBACKS: readonly Rollback[] = [
	{ date: "2026-11-23", from: "v0.2.0", to: "v0.1.0", drill: true },
	{
		date: "2026-12-08",
		from: "v0.11.0",
		to: "v0.10.0",
		drill: false,
		minutes: 16,
	},
];

/** What is being built now (ST-104), kept here by hand. The sprint's name
    is left out until Keoni decides it. The date is a placeholder. */
export const IN_PROGRESS: readonly (readonly [string, string])[] = [
	["ST-104", "Adding more detail to the release report."],
	[
		"ST-105",
		"Moving the onboarding sentence above the release report sentence on the homepage.",
	],
	[
		"ST-103 (bug)",
		"Making the Contact link open a pop-up with email and phone.",
	],
];
export const TARGET_RELEASE =
	"Target release: 1/1/2027 (placeholder, not yet scheduled)";

export interface Week {
	/** The Monday it starts on, YYYY-MM-DD. */
	readonly start: string;
	readonly feature: number;
	readonly fix: number;
}

export interface ReleaseReport {
	readonly weeks: readonly Week[];
	readonly total: number;
	readonly feature: number;
	readonly fix: number;
	readonly rollbacks: number;
	/** Percent of releases rolled back, drills left out. */
	readonly failRate: number;
	/** The mean of the real rollbacks' minutes, or null with none. */
	readonly minutes: number | null;
}

const DAY = 86_400_000;

function monday(date: string): number {
	const time = Date.parse(`${date}T00:00:00Z`);
	return time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;
}

/** A patch number of 0 is a feature release; any other is a fix. */
export function releaseReport(
	releases: readonly PublishedRelease[],
	rollbacks: readonly Rollback[],
): ReleaseReport {
	const starts = releases.map(({ date }) => monday(date));
	const weeks: Week[] = [];
	for (let at = Math.min(...starts); at <= Math.max(...starts); at += 7 * DAY) {
		const inWeek = releases.filter((_, index) => starts[index] === at);
		const feature = inWeek.filter(({ tag }) => tag.endsWith(".0")).length;
		weeks.push({
			start: new Date(at).toISOString().slice(0, 10),
			feature,
			fix: inWeek.length - feature,
		});
	}
	const real = rollbacks.filter(({ drill }) => !drill);
	const timed = real.flatMap(({ minutes }) =>
		minutes === undefined ? [] : [minutes],
	);
	const total = releases.length;
	const feature = releases.filter(({ tag }) => tag.endsWith(".0")).length;
	return {
		weeks,
		total,
		feature,
		fix: total - feature,
		rollbacks: real.length,
		failRate: total === 0 ? 0 : (real.length / total) * 100,
		minutes:
			timed.length === 0
				? null
				: Math.round(timed.reduce((a, b) => a + b, 0) / timed.length),
	};
}
