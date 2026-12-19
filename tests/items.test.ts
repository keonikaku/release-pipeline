import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	type Item,
	lastSprintItems,
	NOT_RECORDED,
	parseItem,
	releasesByItem,
	type ShippedItem,
} from "../src/items";
import { renderItemPage, renderReleaseReportPage } from "../src/main";

const bug: Item = {
	id: "RP-009",
	kind: "bug",
	iteration: 3,
	sprint: 1,
	title: "A bug",
	fields: {
		steps: "1. Look.",
		actual: "Wrong.",
		status: "Closed",
		severity: "3",
		release_blocking: "No",
		date_found: "2026-12-18",
	},
};
const older: Item = { ...bug, id: "RP-008", iteration: 2, sprint: 4 };
const unreleased: Item = { ...bug, id: "RP-010", sprint: 2 };
const released = releasesByItem(`## [0.27.0](x) (2027-01-02)

* follow-up (RP-009)

## [0.26.0](x) (2027-01-01)

* drop it (RP-009) and (RP-008)
`);
const shipped = lastSprintItems([older, bug, unreleased], released);

describe("lastSprintItems", () => {
	it("keeps only the newest released sprint, in its first release", () => {
		expect(shipped.map(({ id, releasedIn }) => [id, releasedIn])).toEqual([
			["RP-009", "v0.26.0"],
		]);
		expect(lastSprintItems([unreleased], released)).toEqual([]);
	});
});

describe("parseItem", () => {
	it("refuses a file that leaves a required field empty", () => {
		expect(parseItem("RP-009.json", JSON.stringify(bug)).id).toBe("RP-009");
		expect(() =>
			parseItem("RP-009.json", JSON.stringify({ ...bug, fields: {} })),
		).toThrow("steps");
	});
});

describe("item links", () => {
	it("lists the sprint on the report, linking each page", () => {
		const root = document.createElement("main");
		renderReleaseReportPage(root, [], shipped);
		const link = root.querySelector('[data-testid="report-shipped"] a');

		expect(link?.getAttribute("href")).toBe("item.html?id=RP-009");
		renderReleaseReportPage(root, []);
		expect(root.querySelector('[data-testid="report-shipped"]')).toBeNull();
	});

	it("shows every template field, saying when one is not recorded", () => {
		const root = document.createElement("main");
		renderItemPage(root, shipped, "RP-009");

		const value = (name: string) =>
			root.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value;
		expect(root.querySelector("h1")?.textContent).toBe("Bug report");
		expect(value("id")).toBe("009");
		expect(value("title")).toBe("A bug");
		expect(value("owner")).toBe(NOT_RECORDED);
		expect(value("status")).toBe("Closed");
		expect(value("fixed_in_version")).toBe("v0.26.0");
		/* Every field of the template, and no other. */
		const names = (node: ParentNode) =>
			[...node.querySelectorAll("[name]")].map((field) =>
				field.getAttribute("name"),
			);
		const template = new DOMParser().parseFromString(
			readFileSync("docs/intake/bug-template.html", "utf8"),
			"text/html",
		);
		expect(names(root).sort()).toEqual(names(template.body).sort());

		renderItemPage(root, shipped, "RP-010");
		expect(root.textContent).toContain("Item not found");
	});

	it("lays an epic out with its stories", () => {
		const epic: ShippedItem = {
			...bug,
			id: "EP-009",
			kind: "epic",
			title: "An epic",
			fields: { goal: "A goal", status: "Done" },
			releasedIn: "v0.26.0",
		};
		const story: ShippedItem = {
			...epic,
			id: "ST-900",
			kind: "story",
			title: "Its story",
			fields: { epic_id: "EP-009" },
		};
		const root = document.createElement("main");
		renderItemPage(root, [epic, story], "EP-009");

		expect(root.querySelector("h1")?.textContent).toBe("Epic");
		expect(root.querySelector("tbody")?.textContent).toContain("Its story");
	});
});
