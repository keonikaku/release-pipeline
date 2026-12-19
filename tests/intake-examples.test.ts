import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* ST-096: each template links its filled-in example just left of Submit, and
   each example has a value in every required field. */
const page = (name: string): Document =>
	new DOMParser().parseFromString(
		readFileSync(`docs/intake/${name}.html`, "utf8"),
		"text/html",
	);

describe.each(["bug", "story", "epic"])("the %s example", (kind) => {
	it("is linked on the template, just left of Submit", () => {
		const submit = page(`${kind}-template`).querySelector(
			"button[type=submit]",
		);
		const link = submit?.previousElementSibling;
		expect(link?.getAttribute("href")).toBe(`example-${kind}.html`);
		expect(link?.textContent).toBe(`Example ${kind}`);
	});

	it("fills every field the template requires", () => {
		const example = page(`example-${kind}`);
		const required = [
			...page(`${kind}-template`).querySelectorAll("[required]"),
		].map((field) => field.getAttribute("name"));
		for (const name of required) {
			const field = example.querySelector(`[name="${name}"]`);
			const value =
				field?.tagName === "TEXTAREA"
					? field.textContent
					: field?.tagName === "SELECT"
						? field.querySelector("option[selected]")?.textContent
						: field?.getAttribute("value");
			expect(value, `${kind}: ${name}`).toBeTruthy();
		}
	});

	it("cannot be edited", () => {
		const editable = page(`example-${kind}`).querySelectorAll(
			"input:not([readonly]), textarea:not([readonly]), select:not([disabled])",
		);
		expect(editable).toHaveLength(0);
	});

	it("links back to its template", () => {
		const links = [...page(`example-${kind}`).querySelectorAll("main a")].map(
			(a) => a.getAttribute("href"),
		);
		expect(links).toContain(`${kind}-template.html`);
	});
});
