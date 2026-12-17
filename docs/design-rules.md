# Design rules

Rules for how the site looks that hold for every change, not just the one
that introduced them. Each rule says what it is, how it is checked, and
where. Every story that adds or restyles a visible element is checked
against them. New rules are added here.

---

## Link colour

`#4fd1ff` is reserved for links: an element that takes you to another page
or website, or another place on the page. Nothing else may use it in any
form: no lines, borders, decorative text, graphics, icons, gradients,
accents, highlights or diagram elements. A link's own focus outline may
use it. Every story that adds or restyles a visible element is checked
against this rule.

**Scope (ST-038):** every link uses it, *except* the site header and
footer (`#site-header`, `#site-footer`): app chrome - a name link home, a
mailto, an outer link - is out of this rule's scope, not an exception to
it, and may use its own colour. A link in page body content, such as a
hyperlink written in prose, always uses it; nothing in this scope change
narrows that. Since ST-043 the header's four nav links (LinkedIn,
Contact, QA, RM) are muted grey (`#8b9bb0`), white on hover and not
underlined, matching the portfolio header; that is this scope at work,
not an exception, so neither the rule nor its check changed. Since the
body-links rework the footer's three links were grey the same way, as on
the portfolio site's footer; since Sprint 1 of Iteration 2 (Keoni's call,
2026-12-16) they use the link colour, like the header's name, not
underlined. Still chrome, still out of the rule's scope. The header's name
link is still styled `#4fd1ff` and underlined, by choice, not because
the rule requires it. The "nothing else may use it" half is
unaffected: a non-link element inside the header or footer still may not
use the colour, exactly as anywhere else on the page.

Why: a reader can tell what is clickable in body content by its colour
alone, and no change quietly takes that away. The header and footer are
navigation, not body content a reader reads for links; Keoni's call,
2026-12-11.

In the stylesheet the colour is `--link` in `src/style.css`, used only under
link selectors. Decoration uses `--decor`; focus outlines use `--focus`.

**What counts as a link.** An `a` element with an `href`, internal (such as
`#flow`) or external, and everything inside it, including its `::before`
and `::after`. An `a` without an `href` is not a link.

**How it is checked.** One spec in the `e2e` gate,
`e2e/gates.spec.ts`, "keeps the link colour for links on every built page",
added by ST-020. It finds the pages itself, from the build output, so a new
page is checked without editing the check. It has two halves and reports
every finding from both in one failure, one line per finding, each naming
the file or page, the element or rule, and the property.

| | What it reads | What it catches |
|---|---|---|
| The build output on disk (`src/design-rules.ts`, unit tested in `tests/design-rules.test.ts`) | Every `.css`, `.html`, `.svg` and `.js` file in `dist` | A stylesheet rule that uses the colour, as `#4fd1ff` in any case (with or without an alpha pair), `rgb()`/`rgba()`, or a custom property that holds it directly or through another (`--accent: var(--link)`), under a selector that is not only links. Pseudo-elements, `:hover`, `:focus`, `:active`, `:visited` and `@media` rules are read like any other rule. A `<style>` block in a page is read the same way. The colour written anywhere else in a page, in a drawing or in a script is a finding. |
| Every built page in Chromium | Every element that is not a link and each of its pseudo-elements (`::before`, `::after`, `::marker`, `::selection`, `::placeholder`, `::first-line`, `::first-letter`), every computed property | The colour in any property and any notation: each colour in a computed value is painted to a pixel and compared, so `hsl()`, `oklch()`, `color(srgb ...)`, gradient stops and translucent forms are caught as well as hex and `rgb()`. Read twice: at rest, then with `:hover`, `:active` and `:focus-within` forced on every element at once, and `:focus` and `:focus-visible` on every focusable one. |

Allowed: links, at rest and hovered, visited, focused and pressed.

Limits, stated rather than hidden:

- `:visited` styles cannot be read back by a page script (browsers hide
  them on purpose). The stylesheet half covers them, as it covers rules for
  any state.
- A colour written in a notation other than hex or `rgb()` is caught only by
  the browser half, which sees only what the pages render. Vite writes
  colours to the built stylesheet as hex, so in practice both halves see it.
- The stylesheet half is strict where a selector is uncertain: `:is(a, .x)`
  counts as not a link. Write link rules with `a` as the subject.
- The browser half reads each page as it first renders; it presses no
  buttons. What a script shows after an interaction (the live check's
  result on the detail page, after its button is pressed) is covered by the
  stylesheet half, which reads the rules for it (`.result[data-result=...]`)
  like any other.

**When it skips.** On a build that predates the site header (ST-018),
which is when the site was made to follow the rule (`v0.8.0` and earlier
use `#4fd1ff` for decoration). It reuses the site header's marker,
`<meta name="release-pipeline:feature" content="site-header" />`: it skips
when `EXPECT_SITE_HEADER=0` (read from a stored build by `deploy.yml`, see
`docs/RELEASE.md`) or when `dist/index.html` has no such marker. The
marker cannot be removed to switch the check off quietly: "carries the
markers the rollback smoke reads" fails the same gate without it. In a
run against a deployed address (`BASE_URL` set) it reads the build's files
from `STORED_SITE_DIR` instead of `dist`, and skips only if that is unset
too.

**In the rollback smoke (ST-033).** The check is `@smoke`, so every deploy
and every rollback runs it against the build that went live: `deploy.yml`
points `STORED_SITE_DIR` at the release's stored build (the same files its
live bytes check compares with the live site) and the browser half opens
the live pages. It also checks, loosely, that the header and the footer are
there on every page it scans, each with at least one link. Loosely means
present and linked only, at the level ST-034 set: nothing about their font,
colour, order or placement. Without that, a page that lost its header or
footer would pass this check by having nothing in them to flag. Observed
locally only (see the pull request): `main`'s smoke, this check included,
passes against every stored build from `v0.9.0` to `v0.15.0`.
