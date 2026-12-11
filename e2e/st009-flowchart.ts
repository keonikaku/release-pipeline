/*
 * The release flowchart as ST-009 drew it, v0.8.0 to v0.11.1: what main's
 * @smoke specs expect on a rollback to a build without the
 * flowchart-loops marker (ST-022). Copied from src/main.ts at v0.11.1, the
 * layout left out: only what the page says. Kept while those releases are
 * rollback targets, as the six-step list is kept in gates.spec.ts.
 */
export interface St009Node {
	readonly id: string;
	readonly shape: "terminator" | "process" | "decision" | "manual";
	readonly label: string;
	readonly yes?: string;
	readonly no?: string;
}

export const ST009_FLOWCHART: readonly St009Node[] = [
	{ id: "start", shape: "terminator", label: "Start: change ready" },
	{ id: "pull-request", shape: "process", label: "Pull request" },
	{
		id: "checks",
		shape: "decision",
		label: "Checks pass?",
		yes: "merge",
		no: "fix",
	},
	{ id: "fix", shape: "process", label: "Back to author to fix" },
	{ id: "merge", shape: "process", label: "Merge to main" },
	{ id: "release-pr", shape: "process", label: "Release pull request" },
	{
		id: "release-approved",
		shape: "decision",
		label: "Release approved?",
		yes: "release-run",
		no: "end-no-release",
	},
	{ id: "end-no-release", shape: "terminator", label: "End: nothing releases" },
	{
		id: "release-run",
		shape: "process",
		label: "Release run: tag a draft release",
	},
	{
		id: "release-checks",
		shape: "decision",
		label: "Release checks pass?",
		yes: "deploy-approved",
		no: "end-release-draft",
	},
	{
		id: "end-release-draft",
		shape: "terminator",
		label: "End: release left as draft",
	},
	{
		id: "deploy-approved",
		shape: "decision",
		label: "Deploy approved?",
		yes: "deploy",
		no: "end-no-deploy",
	},
	{ id: "end-no-deploy", shape: "terminator", label: "End: nothing deploys" },
	{
		id: "deploy",
		shape: "process",
		label: "Deploy stored build to live site",
	},
	{
		id: "live-checks",
		shape: "decision",
		label: "Live checks pass?",
		yes: "record-live",
		no: "roll-back",
	},
	{ id: "record-live", shape: "process", label: "Backout record" },
	{ id: "end-live", shape: "terminator", label: "End: release live" },
	{
		id: "roll-back",
		shape: "manual",
		label: "Roll back to last good release",
	},
	{ id: "record-restored", shape: "process", label: "Backout record" },
	{
		id: "end-restored",
		shape: "terminator",
		label: "End: previous release restored",
	},
];
