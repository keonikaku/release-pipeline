/*
 * Design rules that are checked, not just written down (ST-020). The rules
 * themselves are in docs/design-rules.md; this file is the static half of
 * their check. The other half runs in the browser, in e2e/gates.spec.ts,
 * and reads the computed style of every element on every built page.
 *
 * Nothing here is imported by the site. It is pure string work on the build
 * output, so the unit gate can show what it catches and what it allows.
 */

/* Link colour: reserved for links (an `a` with an href), nothing else. */
export const LINK_COLOR = "#4fd1ff";
/* The same colour as sRGB channels, which is how getComputedStyle reports
   it and what a canvas reads back for any other notation. */
export const LINK_RGB_CHANNELS = [79, 209, 255] as const;
export const LINK_RGB = `rgb(${LINK_RGB_CHANNELS.join(", ")})`;

/* The literal notations a stylesheet, page, drawing or script can carry
   the colour in: the hex in any case (with or without an alpha pair) and
   rgb()/rgba() with commas or spaces. Other notations (hsl, oklch, a named
   mix) are left to the browser half, which resolves every value to pixels
   before comparing. */
const LITERAL =
	/#4fd1ff(?:[0-9a-f]{2})?(?![0-9a-f])|rgba?\(\s*79\s*[,\s]\s*209\s*[,\s]\s*255\b[^)]*\)?/gi;

export function hasLinkColorLiteral(text: string): boolean {
	LITERAL.lastIndex = 0;
	return LITERAL.test(text);
}

export interface Finding {
	/* The file, relative to the build output. */
	file: string;
	/* What used the colour: a selector and property, or a line. */
	where: string;
	/* How the colour appeared. */
	value: string;
}

interface Declaration {
	selector: string;
	property: string;
	value: string;
}

/* Splits on a separator at the top level only: not inside parentheses,
   brackets or quotes. */
function splitTop(text: string, separator: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote = "";
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text.charAt(i);
		if (quote) {
			if (c === "\\") {
				i++;
			} else if (c === quote) {
				quote = "";
			}
		} else if (c === '"' || c === "'") {
			quote = c;
		} else if (c === "(" || c === "[") {
			depth++;
		} else if (c === ")" || c === "]") {
			depth--;
		} else if (c === separator && depth === 0) {
			parts.push(text.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(text.slice(start));
	return parts;
}

/* Finds the matching close brace for the open brace at `open`, skipping
   strings. Comments are stripped before this runs. */
function closeOf(css: string, open: number): number {
	let depth = 0;
	let quote = "";
	for (let i = open; i < css.length; i++) {
		const c = css.charAt(i);
		if (quote) {
			if (c === "\\") {
				i++;
			} else if (c === quote) {
				quote = "";
			}
		} else if (c === '"' || c === "'") {
			quote = c;
		} else if (c === "{") {
			depth++;
		} else if (c === "}") {
			depth--;
			if (depth === 0) {
				return i;
			}
		}
	}
	return css.length;
}

/* At-rules whose block holds rules for the page's elements. Anything else
   with a block (@font-face, @keyframes, @property) has no selector that
   could name a link, so its declarations are read as belonging to no
   element, and the colour there is a finding. */
const GROUPING = /^@(media|supports|layer|container|scope|document)\b/i;

/* Every declaration in a stylesheet, with the selector it applies under.
   Nested style rules (CSS nesting) are joined to their parent: `&` is
   replaced, otherwise the child is a descendant. */
function declarations(css: string, parent = ""): Declaration[] {
	const out: Declaration[] = [];
	let i = 0;
	let pending = "";
	const flush = (text: string) => {
		for (const raw of splitTop(text, ";")) {
			const colon = raw.indexOf(":");
			if (colon > 0) {
				out.push({
					selector: parent,
					property: raw.slice(0, colon).trim().toLowerCase(),
					value: raw.slice(colon + 1).trim(),
				});
			}
		}
	};
	while (i < css.length) {
		const c = css.charAt(i);
		if (c === '"' || c === "'") {
			const end = css.indexOf(c, i + 1);
			const stop = end === -1 ? css.length : end + 1;
			pending += css.slice(i, stop);
			i = stop;
			continue;
		}
		if (c === ";") {
			flush(pending);
			pending = "";
			i++;
			continue;
		}
		if (c === "{") {
			const close = closeOf(css, i);
			const prelude = pending.trim();
			const body = css.slice(i + 1, close);
			pending = "";
			i = close + 1;
			if (prelude.startsWith("@")) {
				out.push(
					...declarations(body, GROUPING.test(prelude) ? parent : `${prelude}`),
				);
			} else {
				out.push(...declarations(body, nest(parent, prelude)));
			}
			continue;
		}
		pending += c;
		i++;
	}
	flush(pending);
	return out;
}

function nest(parent: string, child: string): string {
	if (!parent) {
		return child;
	}
	const parents = splitTop(parent, ",").map((s) => s.trim());
	return splitTop(child, ",")
		.flatMap((part) => {
			const own = part.trim();
			return parents.map((p) =>
				own.includes("&") ? own.replaceAll("&", p) : `${p} ${own}`,
			);
		})
		.join(", ");
}

/* True when every selector in the list can only match a link, or a part
   of one (its ::before, ::after and so on). The subject, the last compound
   selector, must be `a` (with any classes, attributes or states) or must
   use :link, :any-link or :visited, which match only links (and not
   inside :not()). Anything less certain, :is(a, .x) for one, counts as
   not a link: the check would rather be strict than guess. */
export function isLinkSelector(selectorList: string): boolean {
	const selectors = splitTop(selectorList, ",").map((s) => s.trim());
	if (selectors.length === 0 || selectors.some((s) => s === "")) {
		return false;
	}
	return selectors.every((selector) => {
		const compounds = splitTop(selector.replace(/\s*[>+~]\s*/g, " "), " ")
			.map((s) => s.trim())
			.filter(Boolean);
		const subject = (compounds.at(-1) ?? "")
			.replace(/:not\((?:[^()]|\([^()]*\))*\)/gi, "")
			.replace(
				/::?(before|after|marker|selection|first-line|first-letter)\b/gi,
				"",
			)
			.trim();
		return (
			/^a(?=$|[.#[:])/i.test(subject) ||
			/:(any-link|link|visited)\b/i.test(subject)
		);
	});
}

/* The custom properties that hold the link colour, directly or through
   another custom property: `--link: #4fd1ff`, and then `--accent:
   var(--link)` too. Read across the whole stylesheet, by name: a property
   that holds the colour anywhere is treated as holding it everywhere,
   which can only make the check stricter. */
function linkColorProperties(all: Declaration[]): Set<string> {
	const names = new Set<string>();
	let grew = true;
	while (grew) {
		grew = false;
		for (const { property, value } of all) {
			if (
				property.startsWith("--") &&
				!names.has(property) &&
				(hasLinkColorLiteral(value) || usesAny(value, names))
			) {
				names.add(property);
				grew = true;
			}
		}
	}
	return names;
}

function usesAny(value: string, names: Set<string>): string | undefined {
	for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
		const name = match[1] ?? "";
		if (names.has(name)) {
			return name;
		}
	}
	return undefined;
}

/* The stylesheet half of the link colour check. Every declaration that
   puts the colour on something, as a literal or through a custom property
   that holds it, must sit under a selector that matches only links.
   Defining a custom property is not using it, so `--link: #4fd1ff` in
   :root is fine; using it on anything that is not a link is the finding. */
export function scanCss(file: string, css: string): Finding[] {
	const all = declarations(css.replace(/\/\*[\s\S]*?\*\//g, ""));
	const tokens = linkColorProperties(all);
	const findings: Finding[] = [];
	for (const { selector, property, value } of all) {
		if (property.startsWith("--")) {
			continue;
		}
		const viaProperty = usesAny(value, tokens);
		if (!hasLinkColorLiteral(value) && !viaProperty) {
			continue;
		}
		if (selector && isLinkSelector(selector)) {
			continue;
		}
		findings.push({
			file,
			where: `${selector || "(no selector)"} { ${property} }`,
			value: viaProperty
				? `${value} (${viaProperty} holds ${LINK_COLOR})`
				: value,
		});
	}
	return findings;
}

/* Lines of a file that carry the colour literally, for the files where a
   literal is always a finding: a drawing, a script, or a page outside its
   <style> blocks. Styling a link belongs in the stylesheet, under a link
   selector, where scanCss can see it. */
function literalLines(file: string, text: string, why: string): Finding[] {
	return text.split("\n").flatMap((line, index) => {
		LITERAL.lastIndex = 0;
		const found = line.match(LITERAL);
		return found
			? found.map((value) => ({
					file,
					where: `line ${index + 1}, ${why}`,
					value,
				}))
			: [];
	});
}

/* One file of the build output, by extension. Source maps are skipped:
   they carry the stylesheet's source, which is checked as built. */
export function scanBuiltFile(file: string, text: string): Finding[] {
	const lower = file.toLowerCase();
	if (lower.endsWith(".css")) {
		return scanCss(file, text);
	}
	if (lower.endsWith(".html")) {
		const styles = [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
		const outside = text.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (block) =>
			block.replace(/[^\n]/g, " "),
		);
		return [
			...styles.flatMap((match) => scanCss(`${file} <style>`, match[1] ?? "")),
			...literalLines(
				file,
				outside,
				"in the markup (an attribute or inline style)",
			),
		];
	}
	if (lower.endsWith(".svg")) {
		return literalLines(file, text, "in a drawing");
	}
	if (/\.(m?js)$/.test(lower)) {
		return literalLines(file, text, "in a script");
	}
	return [];
}

export function describeFinding({ file, where, value }: Finding): string {
	return `${file}: ${where} uses the link colour (${value}); only links may`;
}
