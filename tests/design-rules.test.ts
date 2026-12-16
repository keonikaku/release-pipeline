import { describe, expect, it } from "vitest";
import {
	describeFinding,
	hasLinkColorLiteral,
	isLinkSelector,
	LINK_COLOR,
	LINK_RGB,
	scanBuiltFile,
	scanCss,
} from "../src/design-rules";

/* ST-020: the static half of the link colour check, against the catch and
   allow table in the story. The browser half is in e2e/gates.spec.ts. */

describe("the link colour", () => {
	it("is #4fd1ff, rgb(79, 209, 255)", () => {
		expect(LINK_COLOR).toBe("#4fd1ff");
		expect(LINK_RGB).toBe("rgb(79, 209, 255)");
	});

	it.each([
		"#4fd1ff",
		"#4FD1FF",
		"#4Fd1fF",
		"#4fd1ff80",
		"rgb(79, 209, 255)",
		"rgb(79 209 255)",
		"rgba(79,209,255,.5)",
		"RGB( 79 , 209 , 255 )",
		"linear-gradient(120deg, #4fd1ff 0%, red 100%)",
	])("is found written as %s", (text) => {
		expect(hasLinkColorLiteral(text)).toBe(true);
	});

	it.each([
		"#4fd1fe",
		"#4fd1ffa",
		"#14fd1ff",
		"rgb(79, 209, 254)",
		"rgb(179, 209, 255)",
		"var(--link)",
	])("is not found in %s", (text) => {
		expect(hasLinkColorLiteral(text)).toBe(false);
	});
});

describe("isLinkSelector", () => {
	it.each([
		"a",
		"A",
		"a:hover",
		"a:visited, a:hover, a:focus-visible, a:active",
		"a[href]",
		"a.repo",
		"a#home",
		".site-header-links a:focus-visible",
		".footer-nav a",
		".footer-nav a:visited",
		".footer-nav a:hover",
		"nav > a",
		"li + a",
		"p ~ a",
		"a::after",
		"a:before",
		":any-link",
		":link",
		".footer :visited",
		"a:nth-child(2n+1)",
	])("allows %s", (selector) => {
		expect(isLinkSelector(selector)).toBe(true);
	});

	it.each([
		"",
		".tag",
		":focus-visible",
		"a .icon",
		"a > span",
		"a, .tag",
		"abbr",
		"article",
		"div:not(:link)",
		":is(a, .tag)",
		".x:has(a)",
		"a,",
	])("refuses %s", (selector) => {
		expect(isLinkSelector(selector)).toBe(false);
	});
});

describe("scanCss", () => {
	const scan = (css: string) =>
		scanCss("style.css", css).map(({ where }) => where);

	it("allows the colour on links, at rest and in every state", () => {
		expect(
			scan(
				":root{--link:#4fd1ff}a{color:var(--link)}a:hover,a:visited{color:var(--link);text-decoration-color:#4FD1FF}.site a:focus-visible{outline:2px solid var(--link)}",
			),
		).toEqual([]);
	});

	/* ST-038, ST-043 and the body-links rework: the header's nav links
	   and the footer's links are app chrome, grey rather than the link
	   colour, and that is no finding. Chrome is out of the rule's scope,
	   not out of its check: a non-link inside the header or the footer
	   that uses the colour is still caught. */
	it("allows grey chrome links in the header and the footer, and still catches a non-link there", () => {
		expect(
			scan(
				":root{--link:#4fd1ff;--muted:#8b9bb0;--txt:#eef2f7}a{color:var(--link)}.site-header-links a,.site-header-links a:visited{color:var(--muted);text-decoration:none}.site-header-links a:hover{color:var(--txt)}.footer-nav a,.footer-nav a:visited{color:var(--muted);text-decoration:none}.footer-nav a:hover{color:var(--txt)}.site-footer{color:var(--muted)}",
			),
		).toEqual([]);
		expect(
			scan(
				":root{--link:#4fd1ff}.footer-nav a{color:var(--link)}.footer-nav{border-top:1px solid var(--link)}.site-footer .colophon{color:#4fd1ff}.site-header{border-color:#4FD1FF}",
			),
		).toEqual([
			".footer-nav { border-top }",
			".site-footer .colophon { color }",
			".site-header { border-color }",
		]);
	});

	it("does not count defining a custom property as using it", () => {
		expect(scan(":root{--link:#4fd1ff;--accent:var(--link)}")).toEqual([]);
	});

	it("catches the colour on anything that is not a link, in any property", () => {
		expect(
			scan(
				".tag{border:1px solid #4fd1ff}.intro:before{background-image:linear-gradient(#4fd1ff,red)}svg path{fill:rgb(79 209 255);stroke:#4FD1FF}:focus-visible{outline-color:#4fd1ff}",
			),
		).toEqual([
			".tag { border }",
			".intro:before { background-image }",
			"svg path { fill }",
			"svg path { stroke }",
			":focus-visible { outline-color }",
		]);
	});

	it("catches the colour through a custom property, however many steps away", () => {
		const findings = scanCss(
			"style.css",
			":root{--link:#4fd1ff;--accent:var(--link);--edge:var( --accent )}.box{border-color:var(--edge)}h2{color:var(--accent, red)}",
		);
		expect(findings.map(({ where }) => where)).toEqual([
			".box { border-color }",
			"h2 { color }",
		]);
		expect(findings[0]?.value).toBe("var(--edge) (--edge holds #4fd1ff)");
	});

	it("does not follow a custom property that never holds the colour", () => {
		expect(
			scan(":root{--decor:#7c9cff}.tag{border-color:var(--decor)}"),
		).toEqual([]);
	});

	it("catches a selector list with one non-link in it", () => {
		expect(scan("a,.tag{color:var(--x,#4fd1ff)}")).toEqual([
			"a,.tag { color }",
		]);
	});

	it("reads inside @media and @supports, and refuses @keyframes and @font-face", () => {
		expect(
			scan(
				"@media (max-width:30rem){a{color:#4fd1ff}.tag{color:#4fd1ff}}@supports (display:grid){@layer x{a:hover{color:#4fd1ff}}}@keyframes pulse{0%{color:#4fd1ff}to{color:red}}@font-face{font-family:x;color:#4fd1ff}",
			),
		).toEqual([
			".tag { color }",
			"@keyframes pulse 0% { color }",
			"@font-face { color }",
		]);
	});

	it("joins nested rules to their parent", () => {
		expect(
			scan(
				"nav{&:hover{color:#4fd1ff} a{color:#4fd1ff} a, &.x{color:#4fd1ff}}",
			),
		).toEqual(["nav:hover { color }", "nav a, nav.x { color }"]);
	});

	it("ignores comments and is not fooled by braces in strings", () => {
		expect(
			scan(
				"/* .tag{color:#4fd1ff} */.q:before{content:\"}{\";color:#4fd1ff}a{content:'a\\'}';color:#4fd1ff}",
			),
		).toEqual([".q:before { color }"]);
	});

	it("reports a declaration outside any rule", () => {
		expect(scan("color:#4fd1ff")).toEqual(["(no selector) { color }"]);
	});

	it("survives an unclosed block or string", () => {
		expect(scan(".tag{color:#4fd1ff")).toEqual([".tag { color }"]);
		expect(scan('.q:before{content:"x')).toEqual([]);
	});
});

describe("scanBuiltFile", () => {
	it("scans a stylesheet as CSS", () => {
		expect(
			scanBuiltFile("assets/main.CSS", ".tag{color:#4fd1ff}"),
		).toHaveLength(1);
	});

	it("scans a page's <style> blocks as CSS and refuses the colour anywhere else in it", () => {
		const html = [
			"<style>a{color:#4fd1ff}</style>",
			'<style media="print">.tag{color:#4fd1ff}</style>',
			'<p style="color: rgb(79, 209, 255)">x</p>',
			'<a href="#flow" style="color:#4fd1ff">ok in CSS only</a>',
		].join("\n");
		expect(scanBuiltFile("index.html", html).map(describeFinding)).toEqual([
			"index.html <style>: .tag { color } uses the link colour (#4fd1ff); only links may",
			"index.html: line 3, in the markup (an attribute or inline style) uses the link colour (rgb(79, 209, 255)); only links may",
			"index.html: line 4, in the markup (an attribute or inline style) uses the link colour (#4fd1ff); only links may",
		]);
	});

	it("refuses the colour in a drawing or a script", () => {
		expect(
			scanBuiltFile("assets/flow.svg", '<path fill="#4FD1FF"/>').map(
				({ where }) => where,
			),
		).toEqual(["line 1, in a drawing"]);
		expect(
			scanBuiltFile(
				"assets/main.js",
				'const a = 1;\nel.style.color = "#4fd1ff";',
			).map(({ where }) => where),
		).toEqual(["line 2, in a script"]);
		expect(scanBuiltFile("assets/x.mjs", "rgb(79,209,255)")).toHaveLength(1);
	});

	it("passes files that do not carry the colour, and skips source maps and data", () => {
		expect(scanBuiltFile("index.html", "<p>plain</p>")).toEqual([]);
		expect(scanBuiltFile("assets/main.js", "const a = 1;")).toEqual([]);
		expect(scanBuiltFile("assets/main.js.map", '"#4fd1ff"')).toEqual([]);
		expect(scanBuiltFile("build-info.json", '"#4fd1ff"')).toEqual([]);
	});
});
