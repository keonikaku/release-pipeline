# Business sign-off (ST-068)

After a release is live, the business analyst (the BA) checks the live site and
sends a sign-off by email. It is the business half of the sign-off; the tech
half is the green checks, recorded on the release pull request (ST-067).

Defined by Keoni, 2026-12-17. For now the BA checks the RM site only.

## When

After the release is live. Not before the deploy, and it does not block one.

## The check, in order

1. Open the portfolio homepage, keonikaku.github.io.
2. Go to the QA page and confirm the three projects are listed.
3. Go back to the homepage by pressing Keoni's name.
4. Go to the RM site and confirm the version in the footer is the version that
   was just released.
5. Read the tickets in the release, from the release notes of that version, and
   confirm each change is on the live site.

## The sign-off

If every step passes, the BA emails keonikaku@gmail.com with the subject and
first line:

> Business sign-off for version X.Y.Z

If a step fails, the BA does not send the sign-off. The email says which step
failed and what was seen instead, and the failure is filed as a bug.

## Who and what

- The BA runs the check and sends the email. Keoni receives it.
- Nothing here changes a repository setting, a ruleset or a deploy approval.
- Where the sign-off is recorded beyond the email, and how this differs from
  the production smoke check (ST-069), are open for Keoni.
