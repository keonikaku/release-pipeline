# Production smoke check by hand (ST-069)

After each release goes live, a person opens the live RM site and confirms the
pages work. It is a physical check, the way a visitor would use the site. It is
not a backend check: the automated `smoke` job in `deploy.yml` already covers
the deployed bytes and the version, and this does not repeat it.

Defined by Keoni, 2026-12-17. The business sign-off (ST-068,
[`business-signoff.md`](business-signoff.md)) is a separate ticket and a
separate email.

## Who

The business analyst (the BA). If the BA is not available, Keoni runs the same
checks himself.

## When

After the release is live, on keonikaku.github.io/rm.

## The check

Open each page from the site's own links, the way a visitor would, and confirm
it loads, reads normally and has no broken look:

1. The landing page.
2. The detail page.
3. The release workflow page.
4. The team page.
5. The onboarding page, and from it the bug, story and epic templates and the
   field guide.
6. The deployment pipeline page.
7. The deployment rules page.
8. The footer links on each page open the page they name.

## The result

Pass: every page loads and every link goes where its words say. Fail: note the
page and what was seen, and file it as a bug.

The pages listed are the ones the site has today; when a release adds or removes
a page, this list changes with it.
