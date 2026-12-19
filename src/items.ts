/**
 * The bug and story records behind the release report (ST-106). One file per
 * item in items/. Only the last shipped sprint's items are built into the
 * site; older files stay in the repository as the record.
 */
export type ItemKind = "bug" | "story" | "epic";

export interface Item {
	readonly id: string;
	readonly kind: ItemKind;
	readonly iteration: number;
	readonly sprint: number;
	readonly title: string;
	readonly fields: Readonly<Record<string, string>>;
}

export interface ShippedItem extends Item {
	/** The release that first named the item, such as v0.26.0. */
	readonly releasedIn: string;
}

export const NOT_RECORDED = "Not recorded";

type Field = readonly [name: string, label: string];

export interface Template {
	readonly heading: string;
	readonly prefix: string;
	/** The title, then these, down the wide column. */
	readonly main: readonly Field[];
	/** The "Details" column. */
	readonly details: readonly Field[];
	readonly required: readonly string[];
}

/** The three templates in docs/intake/: their fields, order and required marks. */
export const TEMPLATES: Readonly<Record<ItemKind, Template>> = {
	bug: {
		heading: "Bug report",
		prefix: "RP-",
		main: [
			["steps", "Steps to reproduce"],
			["expected", "Expected behavior"],
			["actual", "Actual behavior"],
			["evidence", "Evidence (link)"],
			["notes", "Notes"],
		],
		details: [
			["status", "Status"],
			["severity", "Severity (1-4)"],
			["release_blocking", "Release-blocking"],
			["date_found", "Date found"],
			["owner", "Owner"],
			["version_seen", "Version seen"],
			["browser_device", "Browser and device"],
			["fix_pr_link", "Fix PR link"],
			["fixed_in_version", "Fixed in version"],
		],
		required: [
			"steps",
			"actual",
			"status",
			"severity",
			"release_blocking",
			"date_found",
		],
	},
	story: {
		heading: "User story",
		prefix: "ST-",
		main: [
			["as_a", "As a"],
			["i_want", "I want"],
			["so_that", "So that"],
			["description", "Description"],
			["acceptance_criteria", "Acceptance criteria"],
			["out_of_scope", "Out of scope"],
		],
		details: [
			["epic_id", "Epic ID"],
			["status", "Status"],
			["priority", "Priority (0-4)"],
			["owner", "Owner"],
			["reporter", "Reporter"],
			["date_created", "Date created"],
			["target_release", "Target release"],
			["released_in", "Released in"],
			["pr_link", "PR link"],
			["linked_bugs", "Linked bugs"],
		],
		required: [
			"as_a",
			"i_want",
			"so_that",
			"acceptance_criteria",
			"status",
			"date_created",
		],
	},
	epic: {
		heading: "Epic",
		prefix: "EP-",
		main: [
			["goal", "Goal"],
			["who_for", "Who it is for"],
			["in_scope", "In scope"],
			["out_of_scope", "Out of scope"],
			["done_when", "Done when"],
		],
		details: [
			["status", "Status"],
			["owner", "Owner"],
			["date_created", "Date created"],
			["target_release", "Target release"],
		],
		required: [
			"goal",
			"who_for",
			"in_scope",
			"status",
			"date_created",
			"target_release",
		],
	},
};

/* The field the build fills from CHANGELOG.md, never typed. */
const RELEASE_FIELD: Partial<Record<ItemKind, string>> = {
	bug: "fixed_in_version",
	story: "released_in",
};

/** Throws on a file that does not fill its template, so the build fails. */
export function parseItem(name: string, json: string): Item {
	const item = JSON.parse(json) as Item;
	const missing = [
		...(name === `${item.id}.json` ? [] : ["id matching the file name"]),
		...(item.kind in TEMPLATES ? [] : ["kind"]),
		...(Number.isInteger(item.iteration) ? [] : ["iteration"]),
		...(Number.isInteger(item.sprint) ? [] : ["sprint"]),
		...(item.title ? [] : ["title"]),
		...(TEMPLATES[item.kind]?.required ?? []).filter(
			(field) => !item.fields?.[field],
		),
	];
	if (missing.length > 0) {
		throw new Error(`items/${name} is missing: ${missing.join(", ")}`);
	}
	return item;
}

/** Item ID to the oldest release whose CHANGELOG.md entries name it. */
export function releasesByItem(changelog: string): Map<string, string> {
	const found = new Map<string, string>();
	let version = "";
	for (const line of changelog.split(/\r?\n/)) {
		const heading = /^##+ \[?(\d+\.\d+\.\d+)/.exec(line);
		if (heading) {
			version = `v${heading[1]}`;
		} else if (version && line.startsWith("* ")) {
			for (const [id] of line.matchAll(/\b(?:ST|RP|EP)-\d{3}\b/g)) {
				found.set(id, version);
			}
		}
	}
	return found;
}

const order = ({ iteration, sprint }: Item): number =>
	iteration * 1000 + sprint;

/** The released items of the newest sprint that has any. */
export function lastSprintItems(
	items: readonly Item[],
	released: ReadonlyMap<string, string>,
): ShippedItem[] {
	const shipped = items.flatMap((item) => {
		const releasedIn = released.get(item.id);
		return releasedIn
			? [
					{
						...item,
						releasedIn,
						fields: {
							...item.fields,
							...(RELEASE_FIELD[item.kind]
								? { [RELEASE_FIELD[item.kind] as string]: releasedIn }
								: {}),
						},
					},
				]
			: [];
	});
	const latest = Math.max(...shipped.map(order));
	return shipped
		.filter((item) => order(item) === latest)
		.sort((a, b) => a.id.localeCompare(b.id));
}
