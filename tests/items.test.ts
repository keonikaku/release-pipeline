import { describe, expect, it } from "vitest";
import {
	type Item,
	lastSprintItems,
	NOT_RECORDED,
	parseItem,
	releasesByItem,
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

		expect(root.querySelector("h1")?.textContent).toBe("A bug");
		expect(root.querySelectorAll("dt")).toHaveLength(14);
		expect(root.textContent).toContain(NOT_RECORDED);
		expect(root.textContent).toContain("v0.26.0");

		renderItemPage(root, shipped, "RP-010");
		expect(root.textContent).toContain("Item not found");
	});
});
