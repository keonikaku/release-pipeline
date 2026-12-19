import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import {
	describeFinding,
	LINK_COLOR,
	LINK_RGB,
	LINK_RGB_CHANNELS,
	scanBuiltFile,
} from "../src/design-rules";
import {
	EVIDENCE,
	type EvidenceSection,
	REPO,
	UNAPPROVED_RELEASES_LINK,
} from "../src/evidence";
import {
	BYLINE,
	DEPLOYMENT_RULES,
	DEPLOYMENT_RULES_HEADING,
	DEPLOYMENT_RULES_HREF,
	DEPLOYMENT_RULES_TITLE,
	DETAIL_HREF,
	DETAIL_LINK_TEXT,
	DETAIL_TITLE,
	FLOW_BYPASS_LINK,
	FLOW_BYPASS_TEXT,
	FLOW_DETAIL_LINK_TEXT,
	FLOW_KEY,
	FLOWCHART,
	FLOWCHART_HREF,
	FLOWCHART_TITLE,
	FOOTER_LINKS,
	GATES,
	HEADER_LINKS,
	HEADER_NAME_LINK,
	HEADER_NAV_LABEL,
	KICKBACK_FLOW,
	LANDING_HREF,
	LANDING_LINK_TEXT,
	LANES,
	LEAD_LINK,
	LEAD_SECTIONS,
	ONBOARDING_HREF,
	ONBOARDING_TITLE,
	OWNER,
	PORTFOLIO_URL,
	QA_URL,
	RELEASE_REPORT_HREF,
	RELEASE_REPORT_TITLE,
	RM_URL,
	SECTIONS,
	summarise,
	summaryLine,
	TEAM,
	TEAM_HREF,
	TEAM_TITLE,
	TITLE,
	WORKFLOW_HREF,
	WORKFLOW_LINES,
	WORKFLOW_STEPS,
	WORKFLOW_TITLE,
} from "../src/main";
import { ST009_FLOWCHART } from "./st009-flowchart";

/*
 * In the `e2e` gate these run against `dist` as built by the build job and
 * downloaded here. In phase 3 the same file runs against the deployed address,
 * filtered to @smoke. Nothing in it knows which, which is the point: a spec
 * that behaves differently against production is not evidence about production.
 *
 * Pages are opened with "./", not "/". Against the deployed project site, "/"
 * is the root of the domain, which is a different site; "./" is this one.
 */

/* Set by deploy.yml for the live smoke: the version and commit prepare
   verified on the release it just deployed. Unset in the e2e gate. */
const expectedVersion = process.env.EXPECTED_VERSION;
const expectedCommit = process.env.EXPECTED_COMMIT;

/* How long to wait for the live site to serve the build just deployed. Pages
   answers through a CDN. Observed: `cache-control: max-age=600` and
   `x-cache: HIT`, and a query string does not get past it (same age and etag
   as the plain address). Inferred from that header, not observed: a cached
   copy can be served for up to ten minutes, so the first answer after a
   deploy can be the old build. Whether a deploy purges the cache is not
   observed. So the wait covers the whole max-age, 600 seconds, plus a minute.
   Visitors get the same cached copy, so this wait is part of the real time
   to restore, not test overhead. Bounded, so that a deploy which never shows
   up fails instead of hanging. Not a retry of the test: the test runs once
   and polls one value. */
const propagationMs =
	Number(process.env.SMOKE_PROPAGATION_SECONDS ?? "660") * 1000;

/* Set by deploy.yml for the live smoke, read from the stored build it just
   deployed: 0 when that build predates the landing page (v0.3.0 and
   earlier), so a rollback to it is smoked for what it has, not failed for
   what it never had. Unset in the e2e gate, and unset means expect the
   landing page: the build under test there is this commit's. The decision
   comes from the stored build, never from the live page, so a live page that
   lost the landing page because it is stale still fails. */
const expectLanding = process.env.EXPECT_LANDING !== "0";
const landingSkipReason =
	"the deployed build predates the landing page (EXPECT_LANDING=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-002): 0 when that build predates the new layout, the landing
   page plus a separate detail page (v0.4.0 and earlier). Its marker is
   <meta name="release-pipeline:page" content="detail" /> in detail.html.
   Unset in the e2e gate, and unset means expect the new layout. A build
   without the landing page cannot have the new layout, so EXPECT_LANDING=0
   implies it. */
const expectNewLayout = expectLanding && process.env.EXPECT_NEW_LAYOUT !== "0";
const newLayoutSkipReason =
	"the deployed build predates the new layout (EXPECT_NEW_LAYOUT=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-004): 0 when that build predates the flow diagram on the
   landing page (v0.5.0 and earlier). v0.5.0 has both page markers but no
   diagram, so the ST-002 marker alone cannot skip it; this one can. Its
   marker is <meta name="release-pipeline:feature" content="flow-diagram" />
   in index.html. Unset in the e2e gate, and unset means expect the diagram.
   A build without the new layout cannot have it, so EXPECT_NEW_LAYOUT=0
   implies it. */
const expectFlowDiagram =
	expectNewLayout && process.env.EXPECT_FLOW_DIAGRAM !== "0";
const flowDiagramSkipReason =
	"the deployed build predates the flow diagram (EXPECT_FLOW_DIAGRAM=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-010): 0 when that build predates the site footer (v0.6.0
   and earlier). Its marker is <meta name="release-pipeline:feature"
   content="site-footer" />, in both index.html and detail.html. Unset in
   the e2e gate, and unset means expect the footer. A build without the flow
   diagram cannot have it, so EXPECT_FLOW_DIAGRAM=0 implies it.

   The links ST-003 put in the landing page's intro moved into the footer
   with the same data-testid, so the link specs below find them on either
   side of the move. Only one label changed: "docs/RELEASE.md" became
   "Release runbook". A build without the footer is checked for the old
   label. */
const expectSiteFooter =
	expectFlowDiagram && process.env.EXPECT_SITE_FOOTER !== "0";
const siteFooterSkipReason =
	"the deployed build predates the site footer (EXPECT_SITE_FOOTER=0, read from the stored build)";
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-009): 0 when that build predates the flowchart that replaced
   ST-004's six-step list (v0.7.0 and earlier). v0.7.0 has every earlier
   marker, including flow-diagram, so only this one can tell the two
   drawings apart. Its marker is <meta name="release-pipeline:feature"
   content="flowchart" /> in index.html. Unset in the e2e gate, and unset
   means expect the flowchart. A build without the site footer cannot have
   it, so EXPECT_SITE_FOOTER=0 implies it. */
const expectFlowchart =
	expectSiteFooter && process.env.EXPECT_FLOWCHART !== "0";
const flowchartSkipReason =
	"the deployed build predates the flowchart (EXPECT_FLOWCHART=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-018): 0 when that build predates the fixed site header and
   the single link color (v0.8.0 and earlier). Its marker is <meta
   name="release-pipeline:feature" content="site-header" />, in both
   index.html and detail.html. Unset in the e2e gate, and unset means
   expect the header. A build without the flowchart cannot have it, so
   EXPECT_FLOWCHART=0 implies it. */
const expectSiteHeader =
	expectFlowchart && process.env.EXPECT_SITE_HEADER !== "0";
const siteHeaderSkipReason =
	"the deployed build predates the site header (EXPECT_SITE_HEADER=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-032): 0 when that build has the ST-018/ST-023 header
   (Home, QA, [Flowchart], LinkedIn) rather than the unified one (a name
   link plus LinkedIn, Contact, QA, RM). Its marker is <meta
   name="release-pipeline:feature" content="unified-header" />, in
   index.html, detail.html, flowchart.html and deployment-rules.html, all
   four. Unset in the e2e gate, and unset means expect the unified header.
   A build without the site header cannot have it, so
   EXPECT_SITE_HEADER=0 implies it. */
const expectUnifiedHeader =
	expectSiteHeader && process.env.EXPECT_UNIFIED_HEADER !== "0";

/* The pre-ST-032 header's shape (Home, QA, [Flowchart], LinkedIn), kept
   here only so a rollback to an older release can still be checked
   against what that build actually shows. Not exported from src/main.ts
   any more: ST-032 replaced it there for good. */
const LEGACY_HEADER_LINKS: readonly {
	readonly id: string;
	readonly text: string;
	readonly href: string;
}[] = [
	{
		id: "header-home-link",
		text: "Home",
		href: PORTFOLIO_URL,
	},
	/* Its href is set by build below (expectQaPageLink): every stored
	   build with this header shape links QA to the portfolio home. */
	{ id: "header-qa-link", text: "QA", href: PORTFOLIO_URL },
	{ id: "header-flowchart-link", text: "Flowchart", href: FLOWCHART_HREF },
	{
		id: "header-linkedin-link",
		text: "LinkedIn",
		href: "https://www.linkedin.com/in/keonikaku",
	},
];

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-022): 0 when that build predates the corrected flowchart
   (v0.11.1 and earlier draw ST-009's chart). Its marker is <meta
   name="release-pipeline:feature" content="flowchart-loops" /> in
   flowchart.html. Unset in the e2e gate, and unset means expect the
   corrected chart. A build without the site header cannot have it, so
   EXPECT_SITE_HEADER=0 implies it. Without it the flowchart specs expect
   ST-009's chart, kept in e2e/st009-flowchart.ts. */
const expectFlowchartLoops =
	expectSiteHeader && process.env.EXPECT_FLOWCHART_LOOPS !== "0";
const flowchartLoopsSkipReason =
	"the deployed build predates the corrected flowchart (EXPECT_FLOWCHART_LOOPS=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-023): 0 when that build has no flowchart page, and so draws
   the flowchart on the landing page (v0.11.1 and earlier). Its marker is
   <meta name="release-pipeline:page" content="flowchart" /> in
   flowchart.html. Unset in the e2e gate, and unset means expect the page.
   EXPECT_FLOWCHART_LOOPS=0 implies it: both came in the same release. */
const expectFlowchartPage =
	expectFlowchartLoops && process.env.EXPECT_FLOWCHART_PAGE !== "0";
const flowchartPageSkipReason =
	"the deployed build predates the flowchart page (EXPECT_FLOWCHART_PAGE=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-023): 0 when that build's header has three links, Home, QA
   and LinkedIn (v0.11.1 and earlier). Its marker is <meta
   name="release-pipeline:feature" content="header-flowchart-link" /> in
   index.html, detail.html and flowchart.html. The site-header marker is
   unchanged, so without this one the header specs expect three links.
   Unset in the e2e gate, and unset means expect four.
   EXPECT_FLOWCHART_PAGE=0 implies it: there is no page to link to. */
const expectHeaderFlowchartLink =
	expectFlowchartPage && process.env.EXPECT_HEADER_FLOWCHART_LINK !== "0";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-025): 0 when that build has no deployment rules page, so
   no footer link to it (v0.12.0 and earlier). Its marker is <meta name="release-pipeline:feature"
   content="deployment-rules" /> in index.html, detail.html,
   flowchart.html and deployment-rules.html, all four. Unset in the e2e
   gate, and unset means expect the page. Chained from expectSiteHeader,
   not expectHeaderFlowchartLink (ST-032 drops that marker from every
   future build, which would otherwise wrongly imply no deployment-rules
   page either): a build needs a header and footer to carry the page's
   footer link, nothing about Flowchart specifically. */
const expectDeploymentRules =
	expectSiteHeader && process.env.EXPECT_DEPLOYMENT_RULES !== "0";
const deploymentRulesSkipReason =
	"the deployed build predates the deployment rules page (EXPECT_DEPLOYMENT_RULES=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-036): 0 when that build has the ST-010 footer (owner,
   version, copyright line and short commit, no flowchart link) rather
   than the universal one (links plus a flowchart link, version only).
   Its marker is <meta name="release-pipeline:feature"
   content="universal-footer" />, in index.html, detail.html,
   flowchart.html and deployment-rules.html, all four. Unset in the e2e
   gate, and unset means expect the universal footer. A build without the
   deployment rules page cannot have it, so EXPECT_DEPLOYMENT_RULES=0
   implies it. */
const expectUniversalFooter =
	expectDeploymentRules && process.env.EXPECT_UNIVERSAL_FOOTER !== "0";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Sprint 8): 0 when that build's deployment rules page is
   ST-025's, gate 1's table and every gate's status (v0.13.0 to v0.17.0),
   rather than the three bullet lists. Its marker is <meta
   name="release-pipeline:feature" content="rules-lists" /> in
   deployment-rules.html. Unset in the e2e gate, and unset means expect
   the lists. A build without the page has neither, so
   EXPECT_DEPLOYMENT_RULES=0 implies it. */
const expectRulesLists =
	expectDeploymentRules && process.env.EXPECT_RULES_LISTS !== "0";
/* ST-025's status next to gate 1, kept here only so a rollback to an
   older release is checked against what that build shows. */
const LEGACY_RULE_STATUS = "Rule written, not enforced yet";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Sprint 8): 0 when that build has no team page and no
   workflow page, and so no footer links to them (v0.17.0 and earlier).
   Its marker is <meta name="release-pipeline:feature"
   content="team-workflow" /> in index.html, detail.html,
   deployment-rules.html, team.html and workflow.html, all five
   (flowchart.html is kept as it was). Unset in the e2e gate, and unset
   means expect both pages. The two links sit before the universal
   footer's last two, so a build without the universal footer cannot have
   them: EXPECT_UNIVERSAL_FOOTER=0 implies it. */
const expectTeamWorkflow =
	expectUniversalFooter && process.env.EXPECT_TEAM_WORKFLOW !== "0";
const teamWorkflowSkipReason =
	"the deployed build predates the team and workflow pages (EXPECT_TEAM_WORKFLOW=0, read from the stored build)";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Sprint 8 follow-up): 0 when that build titles the flowchart
   page "The release flowchart", links the workflow page from its footer
   and links the lead's "release workflow" to flowchart.html (v0.18.0 and
   earlier). Its marker is <meta name="release-pipeline:feature"
   content="deployment-pipeline" /> in index.html, detail.html,
   flowchart.html, deployment-rules.html and team.html, all five
   (workflow.html is kept as it was). Unset in the e2e gate, and unset
   means expect the new shape. The footer change needs the team and
   workflow pages, so EXPECT_TEAM_WORKFLOW=0 implies it for the footer.
   The title and the lead link are read from the env var itself, since
   v0.11.1 to v0.17.0 have the old title, and v0.17.0 the lead link to
   flowchart.html, without the team pages. */
const expectDeploymentPipeline =
	expectTeamWorkflow && process.env.EXPECT_DEPLOYMENT_PIPELINE !== "0";
const legacyDeploymentPipeline = process.env.EXPECT_DEPLOYMENT_PIPELINE === "0";
/* What v0.11.1 to v0.18.0 call the flowchart page, kept here only so a
   rollback to one of them is checked against what that build shows. */
const LEGACY_FLOWCHART_TITLE = "The release flowchart";
const builtFlowchartTitle = legacyDeploymentPipeline
	? LEGACY_FLOWCHART_TITLE
	: FLOWCHART_TITLE;
/* The footer links v0.14.0 to v0.18.1 carry and the body-links rework
   moved into the landing page's lead, kept here only so a rollback to one
   of them is checked against what that build shows. */
const LEGACY_REPO_LINK = {
	id: "repo-link",
	text: "GitHub repository",
	href: REPO,
} as const;
const LEGACY_TEAM_LINK = {
	id: "team-link",
	text: TEAM_TITLE,
	href: TEAM_HREF,
} as const;
const LEGACY_FLOWCHART_LINK = {
	id: "flowchart-link",
	text: FLOWCHART_TITLE,
	href: FLOWCHART_HREF,
} as const;
const LEGACY_DEPLOYMENT_RULES_LINK = {
	id: "deployment-rules-link",
	text: DEPLOYMENT_RULES_TITLE,
	href: DEPLOYMENT_RULES_HREF,
} as const;
const builtFlowchartLink = {
	...LEGACY_FLOWCHART_LINK,
	text: builtFlowchartTitle,
};

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (the body-links rework): 0 when that build has the
   two-paragraph lead and the seven-link footer (v0.18.1 and earlier)
   rather than the lead's three headed paragraphs, which link the team,
   the workflow, the deployment rules, the deployment pipeline and the
   repository, and the slim footer, three links on every page. Its marker
   is <meta name="release-pipeline:feature" content="body-links" /> in
   all six pages. Unset in the e2e gate, and unset means expect the new
   shape. The footer it slims is v0.18.1's, so EXPECT_DEPLOYMENT_PIPELINE=0
   implies it. */
const expectBodyLinks =
	expectDeploymentPipeline && process.env.EXPECT_BODY_LINKS !== "0";
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Iteration 2, Sprint 1): 0 when that build's footer reads "The
   detail", "Release runbook" and "Releases" (v0.19.1 and earlier) rather
   than "Details", "Runbook" and "Releases". Its marker is <meta
   name="release-pipeline:feature" content="footer-words" /> in all six
   pages. Unset in the e2e gate, and unset means expect the new words. */
const expectFooterWords =
	expectBodyLinks && process.env.EXPECT_FOOTER_WORDS !== "0";
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Iteration 2, Sprint 1): 0 when that build's lead is three
   headed paragraphs, "release workflow" closing the first (v0.19.1 and
   earlier), rather than four, the last opening the swim-lane in place.
   Its marker is <meta name="release-pipeline:feature"
   content="workflow-inline" /> in all six pages. Unset in the e2e gate,
   and unset means expect the four. */
const expectWorkflowInline =
	expectBodyLinks && process.env.EXPECT_WORKFLOW_INLINE !== "0";
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-098): 0 when that build's workflow drawing has "Results
   OK?" (v0.22.0 and earlier) rather than the tech and business checkouts.
   Its marker is <meta name="release-pipeline:feature"
   content="checkout-boxes" /> in workflow.html. Unset in the e2e gate, and
   unset means expect the checkouts. */
const expectCheckoutBoxes = process.env.EXPECT_CHECKOUT_BOXES !== "0";
const workflowStepIds = expectCheckoutBoxes
	? WORKFLOW_STEPS.map(({ id }) => id)
	: [
			"step-1",
			"step-2",
			"step-build",
			"step-qa",
			"step-otto",
			"step-html",
			"step-rm",
			"step-merge",
			"step-run",
			"step-results",
			"step-roll",
			"step-close",
			"step-post",
		];
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-101): 0 when that build's team page still says tech and
   business sign-off are "not built yet". Its marker is <meta
   name="release-pipeline:feature" content="signoffs-built" /> in
   team.html. Unset in the e2e gate, and unset means expect neither. */
const expectSignoffsBuilt = process.env.EXPECT_SIGNOFFS_BUILT !== "0";
const LEGACY_DETAIL_LINK_TEXT = "The detail";
const LEGACY_RUNBOOK_TEXT = "Release runbook";
const detailLinkText = expectFooterWords
	? DETAIL_LINK_TEXT
	: LEGACY_DETAIL_LINK_TEXT;
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (Iteration 2, Sprint 2): 0 when that build's lead has no "Join
   the team" paragraph linking the onboarding page (v0.20.0 and earlier).
   Its marker is <meta name="release-pipeline:feature"
   content="onboarding-link" /> in all six pages. Unset in the e2e gate,
   and unset means expect the paragraph. */
const expectOnboardingLink =
	expectWorkflowInline && process.env.EXPECT_ONBOARDING_LINK !== "0";
/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-053): 0 when that build's Honest limits have no generated
   entry counting the release pull requests' approving reviews (v0.21.0
   and earlier, which say by hand that release pull requests are approved).
   Its marker is <meta name="release-pipeline:feature"
   content="release-review-counts" /> in detail.html. Unset in the e2e
   gate, and unset means expect the entry. */
const expectReleaseReviewCounts =
	expectOnboardingLink && process.env.EXPECT_RELEASE_REVIEW_COUNTS !== "0";
/* Set by deploy.yml for the live smoke (ST-102): 0 when that build has no
   release report page and no lead paragraph for it. Its marker is <meta
   name="release-pipeline:feature" content="release-report" /> in
   index.html and releases.html. Unset means expect them. */
const expectReleaseReport =
	expectOnboardingLink && process.env.EXPECT_RELEASE_REPORT !== "0";
/* Set by deploy.yml for the live smoke (ST-105): 0 when that build's lead
   has the release report above "Join the team". Its marker is <meta
   name="release-pipeline:feature" content="join-first" /> in index.html.
   Unset means the current order. */
const expectJoinFirst =
	expectReleaseReport && process.env.EXPECT_JOIN_FIRST !== "0";
const reportThenJoin = (id: string) =>
	id === "report" ? 0 : id === "join" ? 1 : -1;
const orderedLead = expectJoinFirst
	? LEAD_SECTIONS
	: [...LEAD_SECTIONS].sort((a, b) =>
			reportThenJoin(a.id) < 0 || reportThenJoin(b.id) < 0
				? 0
				: reportThenJoin(a.id) - reportThenJoin(b.id),
		);
const currentLead = orderedLead.filter(
	({ id }) =>
		(expectOnboardingLink || id !== "join") &&
		(expectReleaseReport || id !== "report"),
);
/* Set by deploy.yml for the live smoke (ST-104): 0 when that build's
   release report has no In progress box. Its marker is <meta
   name="release-pipeline:feature" content="in-progress-box" /> in
   releases.html. Unset means expect the box. */
const expectInProgress =
	expectReleaseReport && process.env.EXPECT_IN_PROGRESS !== "0";
/* Set by deploy.yml for the live smoke (ST-103): 0 when that build's
   Contact is a plain mailto link. Its marker is <meta
   name="release-pipeline:feature" content="contact-popup" /> in
   index.html. Unset means expect the pop-up. */
const expectContactPopup = process.env.EXPECT_CONTACT_POPUP !== "0";
/* Every link in the lead, in reading order. */
const leadSections = expectWorkflowInline
	? currentLead
	: [
			{
				...(LEAD_SECTIONS[0] as (typeof LEAD_SECTIONS)[number]),
				text: `${LEAD_SECTIONS[0]?.text.replace(
					" Meet the team.",
					"",
				)} Meet the team, and see the full process, drawn from ITIL 4, in our release workflow.`,
				links: [...(LEAD_SECTIONS[0]?.links ?? []), LEAD_LINK],
			},
			...LEAD_SECTIONS.slice(1, 3),
		];
const LEAD_LINKS = leadSections.flatMap(({ links }) => links);
/* v0.18.0's footer link to the workflow page, dropped since. */
const LEGACY_WORKFLOW_LINK = {
	id: "workflow-link",
	text: WORKFLOW_TITLE,
	href: WORKFLOW_HREF,
} as const;

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-040): 0 when that build links the repository under its old
   name, keonikaku/release-pipeline, rather than keonikaku/rm. Its marker
   is <meta name="release-pipeline:feature" content="rm-url" />, in
   index.html, detail.html, flowchart.html and deployment-rules.html, all
   four. Unset in the e2e gate, and unset means expect the new name.
   Independent of the flags above: every build before the rename lacks it,
   whatever else it has. It covers the repository links (footer, evidence)
   and the header's RM link to this site's own address. GitHub redirects
   the old github.com address after a rename, so a rolled-back build's
   repository links still work; the old keonikaku.github.io address is
   not redirected (Keoni's call), so a rolled-back build's RM link is dead
   until it is rolled forward again. The smoke checks the hrefs the build
   actually ships either way. */
const expectRmUrl = process.env.EXPECT_RM_URL !== "0";
const LEGACY_REPO = "https://github.com/keonikaku/release-pipeline";
const LEGACY_RM_URL = "https://keonikaku.github.io/release-pipeline/";
const builtRepo = expectRmUrl ? REPO : LEGACY_REPO;
/* A repository or RM-site link as the build under test writes it. */
const asBuilt = (href: string): string => {
	if (expectRmUrl) {
		return href;
	}
	if (href === RM_URL) {
		return LEGACY_RM_URL;
	}
	return href === REPO || href.startsWith(`${REPO}/`)
		? `${LEGACY_REPO}${href.slice(REPO.length)}`
		: href;
};
/* The footer's runbook and releases links, and before the body-links
   rework the repository link ahead of them. */
const builtFooterLinks = (
	expectBodyLinks ? FOOTER_LINKS : [LEGACY_REPO_LINK, ...FOOTER_LINKS]
).map((link) => ({
	...link,
	text:
		!expectFooterWords && link.id === "release-doc-link"
			? LEGACY_RUNBOOK_TEXT
			: link.text,
	href: asBuilt(link.href),
}));

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-027, its marker added by ST-033): 0 when that build's
   header links QA to the portfolio home rather than to the QA site's own
   page (v0.13.1 and earlier). Its marker is <meta
   name="release-pipeline:feature" content="qa-page-link" />, in
   index.html, detail.html, flowchart.html and deployment-rules.html, all
   four; v0.14.0 and v0.15.0 predate the marker and deploy.yml reads them
   by their unified-header marker instead. Unset in the e2e gate, and
   unset means expect /qa/. A build without the site header has no QA
   link, so EXPECT_SITE_HEADER=0 implies it. */
const expectQaPageLink =
	expectSiteHeader && process.env.EXPECT_QA_PAGE_LINK !== "0";

/* Set by deploy.yml for the live smoke, read from the stored build the
   same way (ST-050): 0 when that build has the one-paragraph lead and the
   old title (v0.16.1 and earlier, back to v0.5.0), not the two-paragraph
   lead about the sprint team. Its marker is <meta
   name="release-pipeline:feature" content="sprint-lead" /> in index.html.
   Unset in the e2e gate, and unset means expect the new copy. A build
   without the landing page has neither, so EXPECT_LANDING=0 implies it. */
const expectSprintLead =
	expectLanding && process.env.EXPECT_SPRINT_LEAD !== "0";
/* The landing copy before ST-050, kept here only so a rollback to an older
   release is checked against what that build shows. The title is v0.4.0's
   to v0.16.1's; the lead is v0.5.0's to v0.16.1's (ST-003). */
const LEGACY_TITLE = "An ongoing release-management project";
const LEGACY_LEAD =
	"A release pipeline for a small site. Every change runs automated checks in GitHub Actions before it merges, and a person approves each release before it goes to production.";
/* The two-paragraph lead ST-050 wrote, v0.17.0 to v0.18.1's, kept here
   only so a rollback to one of them is checked against what that build
   shows. Its second paragraph links "release workflow". */
const LEGACY_SPRINT_LEAD = [
	"I built a team of AI agents to plan, build, and ship this site, and I lead it as I would a human Scrum team. Every sprint opens with planning, where I set the goal and the scope. The agents then take on stories within their defined roles, and I review what ships at the close of each sprint. Four sprints are complete, and the fifth is in planning now.",
	"On top of that sprint rhythm, I run the release management. I designed a set of rules and gates that copy a real release cycle: work is scoped in sprint planning, automated CI checks run on every change, and a written release policy sets when changes should go out. The final gate is mine. Every production deploy now waits for my go/no-go approval, and production here means you. The page you're reading made it through each of those gates. The full process, drawn from ITIL 4, lives in our release workflow, and I tighten it as the project grows.",
] as const;
const builtTitle = expectSprintLead ? TITLE : LEGACY_TITLE;
/* The lead as the build under test writes it: since the body-links
   rework three headed paragraphs, each a region named by its heading,
   with exactly its links, each to its own address (the href is read,
   not only followed); from ST-050 to v0.18.1 two paragraphs, the second
   linking "release workflow" to the workflow page (to the flowchart page
   in v0.17.0 and v0.18.0); before, one paragraph and no link. */
const expectBuiltLead = async (page: Page): Promise<void> => {
	const lead = page.getByTestId("lead");
	if (!expectSprintLead) {
		await expect(lead).toHaveText(LEGACY_LEAD);
		return;
	}
	if (!expectBodyLinks) {
		await expect(lead.locator("p")).toHaveText([...LEGACY_SPRINT_LEAD]);
		const link = lead.getByRole("link", { name: LEAD_LINK.text, exact: true });
		await expect(link).toHaveCount(1);
		await expect(link).toHaveAttribute(
			"href",
			legacyDeploymentPipeline ? FLOWCHART_HREF : LEAD_LINK.href,
		);
		return;
	}
	await expect(lead.getByRole("heading", { level: 2 })).toHaveText(
		leadSections.map(({ title }) => title),
	);
	await expect(lead.locator("p")).toHaveText(
		leadSections.map(({ text }) => text),
	);
	for (const { title, text, links } of leadSections) {
		const region = lead.getByRole("region", { name: title, exact: true });
		await expect(region.locator("p")).toHaveText(text);
		await expect(region.getByRole("link")).toHaveText(
			links.map(({ text: words }) => words),
		);
		for (const { id, href } of links) {
			const link = region.getByTestId(id);
			await expect(link).toHaveAttribute("href", href);
			await expect(link).not.toHaveAttribute("target", /.*/);
		}
	}
	/* Every link in the lead is one of these, none added and none lost. */
	expect(
		await lead
			.getByRole("link")
			.evaluateAll((anchors) =>
				anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
			),
	).toEqual(LEAD_LINKS.map(({ href }) => asBuilt(href)));
};

/* What the build under test draws, where, and what its header links. */
const chart: readonly {
	readonly id: string;
	readonly shape: string;
	readonly label: string;
	readonly yes?: string;
	readonly no?: string;
}[] = expectFlowchartLoops ? FLOWCHART : ST009_FLOWCHART;
const chartPath = expectFlowchartPage ? FLOWCHART_HREF : "./";
const headerLinks = (
	expectUnifiedHeader
		? HEADER_LINKS.map((link) => ({ ...link, href: asBuilt(link.href) }))
		: expectHeaderFlowchartLink
			? LEGACY_HEADER_LINKS
			: LEGACY_HEADER_LINKS.filter(({ id }) => id !== "header-flowchart-link")
).map((link) =>
	/* ST-027: where QA goes depends on the build, not the header shape. */
	link.id === "header-qa-link"
		? { ...link, href: expectQaPageLink ? QA_URL : PORTFOLIO_URL }
		: link,
);
/* The header's first link in reading order and the first Tab stop: the
   name (ST-032) or Home (pre-ST-032). */
const firstHeaderLinkId: string = expectUnifiedHeader
	? HEADER_NAME_LINK.id
	: (headerLinks[0]?.id ?? "header-home-link");
/* Every page the build has that carries the header and the footer. */
const sitePages = [
	"./",
	DETAIL_HREF,
	...(expectFlowchartPage ? [FLOWCHART_HREF] : []),
	...(expectDeploymentRules ? [DEPLOYMENT_RULES_HREF] : []),
	...(expectTeamWorkflow ? [TEAM_HREF, WORKFLOW_HREF] : []),
	...(expectReleaseReport ? [RELEASE_REPORT_HREF] : []),
];
/* The footer's links after its first, per build (ST-025, ST-036,
   Sprint 8 and its follow-up). */
const footerLinks = expectBodyLinks
	? builtFooterLinks
	: expectDeploymentPipeline
		? [
				...builtFooterLinks,
				LEGACY_TEAM_LINK,
				LEGACY_FLOWCHART_LINK,
				LEGACY_DEPLOYMENT_RULES_LINK,
			]
		: expectTeamWorkflow
			? [
					...builtFooterLinks,
					LEGACY_TEAM_LINK,
					LEGACY_WORKFLOW_LINK,
					builtFlowchartLink,
					LEGACY_DEPLOYMENT_RULES_LINK,
				]
			: expectUniversalFooter
				? [
						...builtFooterLinks,
						builtFlowchartLink,
						LEGACY_DEPLOYMENT_RULES_LINK,
					]
				: expectDeploymentRules
					? [...builtFooterLinks, LEGACY_DEPLOYMENT_RULES_LINK]
					: builtFooterLinks;

/* ST-020, the link colour rule (docs/design-rules.md). Its check reads
   the build output the e2e gate serves, so every page the site builds is
   checked without being listed here. ST-033: a run against a deployed
   address (BASE_URL) reads the same files from STORED_SITE_DIR, the
   release's stored build, which deploy.yml's live bytes check proves the
   live site serves byte for byte. A run against a deployed address
   without it has no build output to read, and the check skips. */
const storedSiteDir = process.env.STORED_SITE_DIR;
const buildDir = storedSiteDir
	? pathToFileURL(`${resolve(storedSiteDir)}/`)
	: new URL("../dist/", import.meta.url);
const hasBuildOutput = !process.env.BASE_URL || !!storedSiteDir;
const builtFiles = (): string[] =>
	readdirSync(buildDir, { recursive: true, encoding: "utf8" })
		.map((file) => file.split("\\").join("/"))
		.filter((file) => /\.(html|css|svg|m?js)$/i.test(file))
		.sort();
/* ST-043: the header nav links' colours, as getComputedStyle reports
   them: --muted at rest, --txt on hover, the portfolio header's pair. */
const NAV_REST_RGB = "rgb(139, 155, 176)";
const NAV_HOVER_RGB = "rgb(238, 242, 247)";
const siteHeaderMarker =
	'<meta name="release-pipeline:feature" content="site-header" />';

/* Runs in the page. Every element that is not a link or inside one, and
   each of its pseudo-elements, with every computed property read and
   every color in it painted to a pixel and compared with the link
   colour's, so any notation is caught: hex, rgb(), hsl(), oklch(), a
   custom property, a gradient stop. Custom properties are skipped as
   definitions; what uses them is read resolved. Returns one line per
   element or pseudo-element, naming it and the properties. */
const computedLinkColorFindings = (channels: readonly number[]): string[] => {
	const canvas = document.createElement("canvas");
	canvas.width = 1;
	canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	const seen = new Map<string, boolean>();
	/* Painted over itself until opaque, so a translucent form of the
	   colour reads back as the colour. */
	const isLinkColor = (token: string): boolean => {
		const known = seen.get(token);
		if (known !== undefined || !context) {
			return known ?? false;
		}
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = "rgba(0, 0, 0, 0)";
		context.fillStyle = token;
		for (let i = 0; i < 64; i++) {
			context.fillRect(0, 0, 1, 1);
		}
		const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
		const match =
			a > 0 &&
			[r, g, b].every((value, i) => Math.abs(value - (channels[i] ?? -9)) <= 2);
		seen.set(token, match);
		return match;
	};
	const colors =
		/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?:[^()]|\([^()]*\))*\)|#[0-9a-f]{3,8}\b/gi;
	const name = (node: Element): string => {
		const id = node.id ? `#${node.id}` : "";
		const classes = [...node.classList].map((c) => `.${c}`).join("");
		const testId = node.getAttribute("data-testid");
		return `${node.tagName.toLowerCase()}${id}${classes}${testId ? `[data-testid="${testId}"]` : ""}`;
	};
	const pseudos = [
		"",
		"::before",
		"::after",
		"::marker",
		"::selection",
		"::placeholder",
		"::first-line",
		"::first-letter",
	];
	/* The logical border longhands repeat the physical ones; reporting
	   both says nothing more. */
	const repeats = /^border-(block|inline)-/;
	const findings: string[] = [];
	for (const node of document.querySelectorAll("*")) {
		if (node.closest("a[href]")) {
			continue;
		}
		const own = getComputedStyle(node);
		for (const pseudo of pseudos) {
			const style = pseudo ? getComputedStyle(node, pseudo) : own;
			/* Only the pseudo-elements that can render for this element. */
			if (
				((pseudo === "::before" || pseudo === "::after") &&
					/^(none|normal)$/.test(style.content)) ||
				(pseudo === "::marker" && own.display !== "list-item") ||
				(pseudo === "::placeholder" &&
					!/^(input|textarea)$/i.test(node.tagName)) ||
				(/^::first-(line|letter)$/.test(pseudo) &&
					(!(node instanceof HTMLElement) ||
						!/^(block|list-item|inline-block|flow-root|table-cell)$/.test(
							own.display,
						)))
			) {
				continue;
			}
			const hits = new Map<string, string>();
			for (let i = 0; i < style.length; i++) {
				const property = style.item(i);
				if (property.startsWith("--") || repeats.test(property)) {
					continue;
				}
				const value = style.getPropertyValue(property);
				const hit = (value.match(colors) ?? []).find(isLinkColor);
				if (hit) {
					hits.set(property, hit);
				}
			}
			/* Borders, outlines, the caret and the like default to the text
			   color, so a link-colored text would list a dozen properties
			   that follow it. They are folded into "color". A pseudo-element
			   value that is only its element's, inherited, is reported once,
			   on the element. */
			const color = style.getPropertyValue("color");
			if (hits.has("color")) {
				for (const property of [...hits.keys()]) {
					if (
						property !== "color" &&
						style.getPropertyValue(property) === color
					) {
						hits.delete(property);
					}
				}
			}
			if (pseudo) {
				for (const property of [...hits.keys()]) {
					if (
						style.getPropertyValue(property) === own.getPropertyValue(property)
					) {
						hits.delete(property);
					}
				}
			}
			const properties = [...hits.keys()];
			const shown = [...hits.values()][0] ?? "";
			if (properties.length > 0) {
				findings.push(
					`${name(node)}${pseudo} ${properties.join(", ")} is ${shown}`,
				);
			}
		}
	}
	return findings;
};

const linkText = (id: string, text: string): string =>
	!expectSiteFooter && id === "release-doc-link" ? "docs/RELEASE.md" : text;

/* Where the gate set, the evidence and the live check are (ST-001): the
   detail page. A build from before the new layout had them on its only
   page, "./". */
const detail = expectNewLayout ? DETAIL_HREF : "./";

/* The h1 on that page: "The detail" in the new layout, the landing title on
   v0.4.0's single page, and "The gate set" before the landing page. */
const detailHeading = expectNewLayout
	? DETAIL_TITLE
	: expectLanding
		? LEGACY_TITLE
		: "The gate set";

test.describe("the gate set page", () => {
	test("renders the gate set @smoke", async ({ page }) => {
		const response = await page.goto(detail);

		/* The page is served, not just rendered. A 404 that renders a nice
		   looking shell is the failure this catches. */
		expect(response?.status()).toBe(200);

		/* Older builds have another h1 on this page; see detailHeading.
		   Each is rendered by the script, so any one asserts the bundle
		   loaded. */
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			detailHeading,
		);

		/* The count and the summary come from the same GATES the page is
		   built from, not a typed number, so adding a gate changes the page
		   and this spec together. */
		await expect(page.getByTestId("gates").locator("li")).toHaveCount(
			GATES.length,
		);
		await expect(page.getByTestId("summary")).toHaveText(
			summaryLine(summarise(GATES)),
		);
	});

	test("names every gate the pipeline runs", async ({ page }) => {
		await page.goto(detail);

		for (const { id } of GATES) {
			await expect(page.locator(`li[data-gate="${id}"]`)).toBeVisible();
		}
	});

	test("marks the pull request only gate", async ({ page }) => {
		await page.goto(detail);

		await expect(page.locator('li[data-gate="pr-title"] .note')).toHaveText(
			"pull requests only",
		);
		await expect(page.locator('li[data-gate="lint"] .note')).toHaveCount(0);
	});

	/* REQ-4.2. The artifact names the commit it was built from. Tagged @smoke
	   because the question it answers, "what is actually running here", is the
	   first question to ask of a deployed site.

	   In the e2e gate the values are checked for shape only: which commit is
	   right depends on the build being tested. After a deploy, EXPECTED_VERSION
	   and EXPECTED_COMMIT name the release just deployed, and the live site
	   must serve exactly that build. It is polled until it does or the wait
	   above runs out. */
	test("names the version and commit it was built from @smoke", async ({
		request,
	}) => {
		const read = async () => {
			const response = await request.get("build-info.json");
			return response.ok() ? await response.json() : null;
		};

		if (expectedVersion && expectedCommit) {
			await expect
				.poll(
					async () => {
						const info = await read();
						return info && `${info.version} ${info.commit} ${info.dirty}`;
					},
					{
						message: `the live site to serve ${expectedVersion} at ${expectedCommit}, clean`,
						timeout: propagationMs,
						intervals: [2_000, 5_000, 10_000],
					},
				)
				.toBe(`${expectedVersion} ${expectedCommit} false`);
			return;
		}

		const info = await read();
		expect(info).not.toBeNull();
		expect(info.version).toMatch(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
		expect(info.commit).toMatch(/^[0-9a-f]{40}$/);
		expect(typeof info.dirty).toBe("boolean");
	});

	/* Phase 3, slice 6: the manual live check, the button a person can press
	   on the site itself. In the e2e gate the page and build-info.json come
	   from the same dist, so they must match. After a deploy the page must
	   also name exactly the build just deployed.

	   A build made before this check existed has no button. deploy.yml looks
	   in the stored build it is about to smoke and sets EXPECT_LIVE_CHECK=0
	   when the button is not there, so a rollback to such a release skips
	   this test, with the reason, instead of failing it. The decision comes
	   from the stored build, never from the live page: a live page that is
	   missing the button because it is stale must fail, not skip. */
	test("says which build it is and checks it against the server @smoke", async ({
		page,
	}) => {
		test.skip(
			process.env.EXPECT_LIVE_CHECK === "0",
			"the deployed build predates the live check (EXPECT_LIVE_CHECK=0, read from the stored build)",
		);

		await page.goto(detail);

		const built = page.getByTestId("page-build");
		if (expectedVersion && expectedCommit) {
			await expect(built).toHaveText(
				`This page was built from ${expectedVersion} at ${expectedCommit}.`,
			);
		} else {
			await expect(built).toHaveText(
				/^This page was built from \d+\.\d+\.\d+\S* at [0-9a-f]{40}\.$/,
			);
		}

		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();

		const result = page.getByRole("status");
		await expect(result).toHaveAttribute("data-result", "match");
		await expect(result).toHaveText(/: match\.$/);
	});

	/* The other answer, in a real browser: the server names a different
	   build than the one the page was built from. Not @smoke, because it
	   intercepts the request rather than asking the live server. */
	test("says MISMATCH when the server names another build", async ({
		page,
	}) => {
		await page.route("**/build-info.json", (route) =>
			route.fulfill({
				json: { version: "0.0.0", commit: "0".repeat(40), dirty: false },
			}),
		);
		await page.goto(detail);
		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();

		const result = page.getByRole("status");
		await expect(result).toHaveAttribute("data-result", "mismatch");
		await expect(result).toContainText(
			`the server now says 0.0.0 at ${"0".repeat(40)}: MISMATCH.`,
		);
	});

	/* The landing page (0.4.0). The words are imported from the source that
	   renders them, so the spec cannot drift from the page. Skipped, with
	   the reason, when the stored build predates it; see expectLanding. */
	test("leads with the title, the lead and the byline @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		/* ST-003 rewrote the lead after v0.4.0, so a build from before the new
		   layout carries the old words. Skipped by the ST-002 marker. */
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");

		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			builtTitle,
		);
		await expectBuiltLead(page);
		await expect(page.getByTestId("byline")).toHaveText(BYLINE);
	});

	test("has every section on the detail page, Now live last @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto(DETAIL_HREF);

		await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
		await expect(page.getByRole("heading", { level: 2 })).toHaveText([
			...SECTIONS,
		]);
	});

	/* ST-001: the short version first, the detail one click away, and a way
	   back. Followed by clicking, not by typing the address, so a broken href
	   fails here. */
	test("links the landing page and the detail page both ways @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		/* No section headings on the landing page, but for the lead's
		   three since the body-links rework. */
		await expect(page.getByRole("heading", { level: 2 })).toHaveText(
			expectBodyLinks ? leadSections.map(({ title }) => title) : [],
		);
		await page.getByTestId("detail-link").click();
		await expect(page).toHaveURL(/\/detail\.html$/);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			DETAIL_TITLE,
		);

		await page.getByTestId("landing-link").click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			builtTitle,
		);
		await expectBuiltLead(page);
	});

	/* ST-003: the landing page's links, each to the real place on GitHub.
	   In the intro before ST-010, in the footer since; the same data-testid
	   either way, and the runbook's label per expectSiteFooter. Since the
	   body-links rework the repository is linked from the lead's last
	   paragraph instead, under its own test id. The hrefs are checked
	   rather than followed, so the gate does not depend on github.com; the
	   detail link is followed above. */
	test("links the repository, docs/RELEASE.md and the releases @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		await expect(page.getByTestId("detail-link")).toBeVisible();
		for (const { id, text, href } of builtFooterLinks) {
			const link = page.getByTestId(id);
			await expect(link).toBeVisible();
			await expect(link).toHaveText(linkText(id, text));
			await expect(link).toHaveAttribute("href", href);
		}
		if (expectBodyLinks) {
			const repo = page
				.getByTestId("lead-deploy")
				.getByTestId("lead-repo-link");
			await expect(repo).toBeVisible();
			await expect(repo).toHaveText("GitHub repository");
			await expect(repo).toHaveAttribute("href", REPO);
			await expect(page.getByTestId(LEGACY_REPO_LINK.id)).toHaveCount(0);
		}
	});

	/* ST-010: the footer on both pages. Its first link goes between the
	   pages (followed by clicking), then the repository, the runbook and the
	   releases (hrefs checked, as above). Those links are no longer in the
	   page body; the diagram's link to the flow text stays there. On the
	   detail page the flow section keeps its own docs/RELEASE.md link: it is
	   section content, not one of the links that moved. */
	test("shows the footer and its links on both pages @smoke", async ({
		page,
	}) => {
		test.skip(!expectSiteFooter, siteFooterSkipReason);

		const bodyHrefs = () =>
			page
				.locator("main a")
				.evaluateAll((anchors) =>
					anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
				);
		const moved = builtFooterLinks.map(({ href }) => href);

		const back = {
			id: "landing-link",
			text: LANDING_LINK_TEXT,
			href: LANDING_HREF,
		};
		for (const [path, first] of [
			["./", { id: "detail-link", text: detailLinkText, href: DETAIL_HREF }],
			[DETAIL_HREF, back],
			/* ST-023: the flowchart page's footer starts with the way back. */
			...(expectFlowchartPage ? [[FLOWCHART_HREF, back] as const] : []),
			/* ST-025: so does the deployment rules page's. */
			...(expectDeploymentRules
				? [[DEPLOYMENT_RULES_HREF, back] as const]
				: []),
			/* Sprint 8: so do the team and workflow pages'. */
			...(expectTeamWorkflow
				? [[TEAM_HREF, back] as const, [WORKFLOW_HREF, back] as const]
				: []),
		] as const) {
			await page.goto(path);
			const footer = page.getByRole("contentinfo");
			await expect(footer).toBeVisible();

			const nav = footer.getByRole("navigation", { name: "Site" });
			const expected = [first, ...footerLinks];
			await expect(nav.getByRole("link")).toHaveText(
				expected.map(({ text }) => text),
			);
			for (const { id, href } of expected) {
				await expect(nav.getByTestId(id)).toHaveAttribute("href", href);
			}
			/* The body-links rework: exactly three links, in that order
			   (checked above), at the right edge of the footer, with the
			   build indicator at its left, as on the portfolio site. */
			if (expectBodyLinks) {
				expect(expected).toHaveLength(3);
				const edges = await footer.evaluate((node) => {
					const style = getComputedStyle(node);
					const box = node.getBoundingClientRect();
					const navBox = node.querySelector("nav")?.getBoundingClientRect();
					const last = node
						.querySelector("nav li:last-child a")
						?.getBoundingClientRect();
					const build = node
						.querySelector(".colophon")
						?.getBoundingClientRect();
					return {
						left: box.left + Number.parseFloat(style.paddingLeft),
						right: box.right - Number.parseFloat(style.paddingRight),
						navRight: navBox?.right ?? -1,
						lastRight: last?.right ?? -1,
						buildLeft: build?.left ?? -1,
					};
				});
				expect(Math.abs(edges.navRight - edges.right)).toBeLessThanOrEqual(1);
				expect(Math.abs(edges.lastRight - edges.right)).toBeLessThanOrEqual(1);
				expect(Math.abs(edges.buildLeft - edges.left)).toBeLessThanOrEqual(1);
			}

			const body = await bodyHrefs();
			if (path === "./") {
				/* The landing page body: links neither required nor
				   forbidden (Keoni: header, footer and nav checks stay
				   loose). v0.13.0 has ST-025's note there, later builds do
				   not, and both pass. Since the body-links rework the lead
				   is checked link by link by expectBuiltLead. */
				if (expectBodyLinks) {
					await expectBuiltLead(page);
				}
			} else if (path === DEPLOYMENT_RULES_HREF) {
				/* Sprint 8's lists link nothing; ST-025's page linked the
				   detail page's limits. */
				expect(body).not.toContain(first.href);
				expect(body).toEqual(expectRulesLists ? [] : [`${DETAIL_HREF}#limits`]);
			} else if (path === TEAM_HREF || path === WORKFLOW_HREF) {
				/* Body links only to each other's anchors, never to a
				   footer link's page. */
				expect(body).not.toContain(first.href);
				expect(body.length).toBeGreaterThan(0);
				for (const href of body) {
					expect(href).toMatch(/^(team|workflow)\.html(#.+)?$/);
				}
			} else if (path === FLOWCHART_HREF) {
				expect(body).not.toContain(first.href);
				expect(body).toEqual([FLOW_BYPASS_LINK.href, `${DETAIL_HREF}#flow`]);
			} else {
				expect(body).not.toContain(first.href);
				for (const href of moved.filter((h) => !h.endsWith("RELEASE.md"))) {
					expect(body).not.toContain(href);
				}
			}
		}

		/* "Back to summary" opens the landing page. */
		await page.goto(DETAIL_HREF);
		await page.getByRole("contentinfo").getByTestId("landing-link").click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			builtTitle,
		);
		await page.getByRole("contentinfo").getByTestId("detail-link").click();
		await expect(page).toHaveURL(/\/detail\.html$/);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			DETAIL_TITLE,
		);
	});

	/* ST-010, ST-036: the build indicator in the footer, generated, never
	   typed. Compared with the build-info.json the same site serves and,
	   after a deploy, with the release just deployed. Since ST-036 the
	   footer drops the owner name and the copyright line, but keeps the
	   version and the commit; a build that predates ST-036 still shows all
	   four (expectUniversalFooter), the commit black on the dark background
	   so it is out of sight until highlighted, and aria-hidden. */
	test("names the build in the footer @smoke", async ({ page, request }) => {
		test.skip(!expectSiteFooter, siteFooterSkipReason);

		const info = await (await request.get("build-info.json")).json();
		if (expectedVersion && expectedCommit) {
			expect(`${info.version} ${info.commit}`).toBe(
				`${expectedVersion} ${expectedCommit}`,
			);
		}

		for (const path of ["./", DETAIL_HREF]) {
			await page.goto(path);
			const footer = page.getByRole("contentinfo");

			await expect(footer.getByTestId("footer-version")).toHaveText(
				`v${info.version}`,
			);
			await expect(footer).not.toContainText(/all rights reserved/i);

			const commit = footer.getByTestId("footer-commit");
			await expect(commit).toHaveText(info.commit.slice(0, 7));
			await expect(commit).toHaveAttribute("aria-hidden", "true");

			/* Black text, on a background it does not stand out from (a
			   contrast ratio under 1.2), and readable on the highlight. */
			const colors = await commit.evaluate((node) => {
				const rgb = (value: string) =>
					(value.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
				const luminance = ([r = 0, g = 0, b = 0]: number[]) => {
					const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((c) => {
						const s = c / 255;
						return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
					});
					return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
				};
				const ratio = (a: number[], b: number[]) => {
					const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
					return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
				};
				let back: Element | null = node;
				let bg = "rgba(0, 0, 0, 0)";
				while (back && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) {
					bg = getComputedStyle(back).backgroundColor;
					back = back.parentElement;
				}
				const fg = getComputedStyle(node).color;
				const selection = getComputedStyle(node, "::selection");
				return {
					fg,
					resting: ratio(rgb(fg), rgb(bg)),
					highlighted: ratio(
						rgb(selection.color),
						rgb(selection.backgroundColor),
					),
				};
			});
			expect(colors.fg).toBe("rgb(0, 0, 0)");
			expect(colors.resting).toBeLessThan(1.2);
			expect(colors.highlighted).toBeGreaterThanOrEqual(4.5);

			if (!expectUniversalFooter) {
				await expect(footer.getByTestId("footer-owner")).toHaveText(OWNER);
				const copyright = footer.getByTestId("footer-copyright");
				await expect(copyright).toHaveText(/^\u00a9 \d{4} Keoni Kakugawa$/);
				/* The year is the build clock's, so it is no later than now
				   and no earlier than the first release. */
				const year = Number(
					((await copyright.textContent()) ?? "").match(/\d{4}/)?.[0],
				);
				expect(year).toBeGreaterThanOrEqual(2026);
				expect(year).toBeLessThanOrEqual(new Date().getUTCFullYear());
			} else {
				await expect(footer.getByTestId("footer-owner")).toHaveCount(0);
				await expect(footer.getByTestId("footer-copyright")).toHaveCount(0);
			}
		}
	});

	/* ST-010: highlighting the commit and copying it pastes exactly the
	   seven characters. Highlighted by a double-click, as a reader would,
	   copied with the keyboard and read back from the clipboard. Not @smoke:
	   it reads the clipboard, which asks nothing of the live server. ST-036
	   kept the commit in the footer, so this runs on every build. */
	test("copies exactly the seven characters of a highlighted commit", async ({
		page,
		context,
	}) => {
		test.skip(!expectSiteFooter, siteFooterSkipReason);
		await context.grantPermissions(["clipboard-read", "clipboard-write"]);

		await page.goto("./");
		const commit = page.getByTestId("footer-commit");
		const shown = (await commit.textContent()) ?? "";
		expect(shown).toMatch(/^[0-9a-f]{7}$/);

		await commit.dblclick();
		expect(await page.evaluate(() => String(window.getSelection()))).toBe(
			shown,
		);
		await page.keyboard.press("ControlOrMeta+C");
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
			shown,
		);
	});

	/* ST-004: the flow as a diagram on the landing page, with a link to
	   the full flow text that is followed by clicking. Before ST-009 the
	   diagram was six labels in the order of FLOW in src/main.ts; since
	   ST-009 it is the flowchart (its own spec below), and the six-step
	   list must be gone. Which to expect is EXPECT_FLOWCHART's. */
	test("shows the flow diagram, linked to the full text @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);
		test.skip(!expectFlowDiagram, flowDiagramSkipReason);

		await page.goto(expectFlowchart ? chartPath : "./");

		const diagram = page.getByRole("figure", {
			name: /How a change reaches production/,
		});
		const sixSteps = [
			"Change",
			"Gates",
			"Release",
			"Human approval",
			"Deploy and live check",
			"Backout record",
		];
		if (expectFlowchart) {
			await expect(diagram.getByRole("listitem")).toHaveCount(chart.length);
			for (const step of sixSteps.slice(0, 5)) {
				await expect(
					diagram
						.getByRole("listitem")
						.filter({ hasText: new RegExp(`^${step}$`) }),
				).toHaveCount(0);
			}
		} else {
			await expect(diagram.getByRole("listitem")).toHaveText(sixSteps);
		}

		await diagram.getByRole("link", { name: FLOW_DETAIL_LINK_TEXT }).click();
		await expect(page).toHaveURL(/\/detail\.html#flow$/);
		await expect(page.getByTestId("flow")).toBeVisible();
	});

	/* ST-009: the ISO 5807 flowchart. Every label, in the order a screen
	   reader reads it, each with its shape; every decision with a Yes and a
	   No exit that say where they go; and the key, with every shape used.
	   The labels are imported from the source that renders them: ST-022's
	   corrected chart, or ST-009's on a build without its marker (see
	   chart). Since ST-022, also the loops back to the start, said in
	   words, and the admin bypass line under the chart. */
	test("draws the release flowchart with every label, shape and exit @smoke", async ({
		page,
	}) => {
		test.skip(!expectFlowchart, flowchartSkipReason);

		await page.goto(chartPath);

		const diagram = page.getByRole("figure", {
			name: /How a change reaches production/,
		});
		const items = diagram.getByTestId("flow-diagram").getByRole("listitem");
		await expect(items).toHaveCount(chart.length);
		await expect(diagram.getByTestId("flowchart-label")).toHaveText(
			chart.map(({ label }) => label),
		);

		const labelOf = (id: string | undefined) => {
			const label = chart.find((node) => node.id === id)?.label ?? "";
			return /[.?!]$/.test(label) ? label : `${label}.`;
		};
		for (const [index, node] of chart.entries()) {
			const item = items.nth(index);
			await expect(item).toHaveAttribute("data-shape", node.shape);
			await expect(item).toBeVisible();
			if (node.shape === "decision") {
				await expect(item.locator(".fc-exit-word")).toHaveText(["Yes", "No"]);
				await expect(item).toContainText(`Yes: ${labelOf(node.yes)}`);
				await expect(item).toContainText(`No: ${labelOf(node.no)}`);
			}
		}
		await expect(items.first()).toHaveText("Start: change ready");
		await expect(items.last().getByTestId("flowchart-label")).toHaveText(
			chart.at(-1)?.label ?? "",
		);
		await expect(
			diagram.locator("li[data-shape='manual']").getByTestId("flowchart-label"),
		).toHaveText(
			chart.filter(({ shape }) => shape === "manual").map(({ label }) => label),
		);

		/* ST-022: each loop to the start says so, and the admin bypass is
		   one line under the chart, linked to Honest limits. */
		if (expectFlowchartLoops) {
			for (const id of ["draft-kept", "restored"]) {
				await expect(diagram.locator(`li[data-node='${id}']`)).toContainText(
					"Then: Start: change ready.",
				);
			}
			const bypass = diagram.getByTestId("flowchart-bypass");
			await expect(bypass).toHaveText(
				`${FLOW_BYPASS_TEXT} ${FLOW_BYPASS_LINK.text}.`,
			);
			await expect(
				bypass.getByRole("link", { name: FLOW_BYPASS_LINK.text }),
			).toHaveAttribute("href", FLOW_BYPASS_LINK.href);
		}

		const key = diagram.getByTestId("flowchart-key");
		await expect(key.locator("dt")).toHaveText(
			FLOW_KEY.map(({ name }) => name),
		);
		await expect(key.locator("dd")).toHaveText(
			FLOW_KEY.map(({ meaning }) => meaning),
		);
	});

	/* ST-009 at the narrowest common phone width: the flowchart fits
	   without scrolling sideways, every shape and line inside the page, and
	   no label, exit or key text is smaller than 14px. Not @smoke: the
	   layout depends only on the build. */
	test("fits the flowchart at 360px with text of at least 14px", async ({
		page,
	}) => {
		test.skip(!expectFlowchart, flowchartSkipReason);

		await page.setViewportSize({ width: 360, height: 780 });
		await page.goto(chartPath);
		await expect(page.getByTestId("flow-diagram")).toBeVisible();

		const layout = await page.evaluate(() => {
			const width = document.documentElement.clientWidth;
			const drawn = [
				...document.querySelectorAll(
					".flowchart .fc-shape, .flowchart .fc-arrow, .flowchart .fc-stem, .flowchart .fc-loop-in, .flowchart .fc-gutter, .flowchart .fc-exit-word, .fc-key dt, .fc-key dd, .fc-bypass",
				),
			];
			const text = [
				...document.querySelectorAll(
					".flowchart .fc-label, .flowchart .fc-exit-word, .fc-key dt, .fc-key dd",
				),
			];
			return {
				overflow: document.documentElement.scrollWidth - width,
				/* The right-hand branches keep a little air past the page's
				   own padding. */
				sideGap: Math.min(
					...[...document.querySelectorAll(".fc-node--side .fc-shape")].map(
						(node) => width - node.getBoundingClientRect().right,
					),
				),
				padding: Number.parseFloat(
					getComputedStyle(document.body).paddingRight,
				),
				outside: drawn.filter((node) => {
					const box = node.getBoundingClientRect();
					return box.left < 0 || box.right > width;
				}).length,
				smallest: Math.min(
					...text.map((node) =>
						Number.parseFloat(getComputedStyle(node).fontSize),
					),
				),
				texts: text.length,
			};
		});
		expect(layout.overflow).toBe(0);
		expect(layout.outside).toBe(0);
		expect(layout.sideGap).toBeGreaterThan(layout.padding);
		expect(layout.texts).toBeGreaterThan(chart.length);
		expect(layout.smallest).toBeGreaterThanOrEqual(14);
	});

	/* ST-023: the flowchart on a page of its own, one click from the
	   header on every page. The landing page keeps its title, lead and
	   byline and no longer shows the chart; the new page has its own title
	   and h1, the chart, its key and the link to each step in full.
	   Followed by clicking, so a broken href fails here. */
	test("moves the flowchart to its own page @smoke", async ({ page }) => {
		test.skip(!expectFlowchartPage, flowchartPageSkipReason);

		await page.goto("./");
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			builtTitle,
		);
		await expectBuiltLead(page);
		await expect(page.getByTestId("byline")).toHaveText(BYLINE);
		await expect(page.getByTestId("flow-diagram")).toHaveCount(0);
		await expect(page.getByRole("figure")).toHaveCount(0);

		/* ST-032: the header no longer links to the flowchart page, so it
		   is reached by its own URL, not a header click. */
		await page.goto(FLOWCHART_HREF);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			builtFlowchartTitle,
		);
		await expect(page).toHaveTitle(`${builtFlowchartTitle} | release-pipeline`);
		const diagram = page.getByRole("figure", {
			name: /How a change reaches production/,
		});
		await expect(diagram.getByTestId("flow-diagram")).toBeVisible();
		await expect(diagram.getByTestId("flowchart-key")).toBeVisible();

		await diagram.getByRole("link", { name: FLOW_DETAIL_LINK_TEXT }).click();
		await expect(page).toHaveURL(/\/detail\.html#flow$/);
	});

	/* ST-022, D4: each loop to the start is one thin line up a gutter at
	   the right, no wider than about 0.75rem, past every branch, with its
	   only arrowhead at the start's side. Measured in the browser at the
	   narrowest and a desktop width: the upright pieces share one x and
	   join with no gap from the start's middle to the lowest loop's
	   middle; each loop's line across meets it; the line into the start
	   ends at the start's right edge, at its middle. And the line down
	   past an empty row ends on the rollback's top edge. Not @smoke: it
	   depends only on the build. */
	test("draws each loop to the start as one side line in the gutter", async ({
		page,
	}) => {
		test.skip(!expectFlowchartLoops, flowchartLoopsSkipReason);

		for (const width of [360, 1280]) {
			await page.setViewportSize({ width, height: 800 });
			await page.goto(chartPath);
			await expect(page.getByTestId("flow-diagram")).toBeVisible();

			const geometry = await page.evaluate(() => {
				const box = (node: Element | null) => {
					const b = node?.getBoundingClientRect();
					return b
						? { l: b.left, r: b.right, t: b.top, b: b.bottom }
						: { l: 0, r: 0, t: 0, b: 0 };
				};
				const li = (id: string) =>
					document.querySelector(`.flowchart > li[data-node='${id}']`);
				const shape = (id: string) =>
					box(li(id)?.querySelector(".fc-shape") ?? null);
				return {
					list: box(document.querySelector(".flowchart")),
					listPadding: Number.parseFloat(
						getComputedStyle(document.querySelector(".flowchart") as Element)
							.paddingRight,
					),
					pieces: [...document.querySelectorAll(".flowchart .fc-gutter")]
						.map(box)
						.sort((a, b) => a.t - b.t),
					into: box(document.querySelector(".fc-loop-in")),
					loops: [...document.querySelectorAll(".fc-arrow--loop")].map(box),
					start: shape("start"),
					sources: ["draft-kept", "restored"].map(shape),
					sides: [...document.querySelectorAll(".fc-node--side .fc-shape")].map(
						box,
					),
					notVerifiedStem: box(
						li("not-verified")?.querySelector(".fc-stem") ?? null,
					),
					rollBack: shape("roll-back"),
				};
			});
			const near = (a: number, b: number, by = 1) =>
				expect(Math.abs(a - b)).toBeLessThanOrEqual(by);
			const { pieces, into, start } = geometry;

			/* One upright line: the same x, end to end, no gaps. */
			expect(pieces.length).toBeGreaterThan(10);
			const x = pieces[0]?.l ?? 0;
			for (const [i, piece] of pieces.entries()) {
				near(piece.l, x, 0.01);
				if (i > 0) {
					near(piece.t, pieces[i - 1]?.b ?? 0);
				}
			}
			/* In the gutter: past every branch, inside the list's padding,
			   which is about 0.75rem. */
			expect(geometry.listPadding).toBeLessThanOrEqual(12);
			expect(x).toBeGreaterThan(geometry.list.r - geometry.listPadding);
			expect(x).toBeLessThan(geometry.list.r);
			for (const side of geometry.sides) {
				expect(x).toBeGreaterThan(side.r);
			}
			/* From the start's middle to the lowest loop's middle. */
			const middle = (b: { t: number; b: number }) => (b.t + b.b) / 2;
			near(pieces[0]?.t ?? 0, middle(start), 1.5);
			near(pieces.at(-1)?.b ?? 0, middle(geometry.sources[1] ?? start), 1.5);
			/* Into the start's right edge at its middle, the gutter's top. */
			near(into.l, start.r);
			near(into.t, pieces[0]?.t ?? 0);
			expect(into.r).toBeGreaterThanOrEqual(x);
			/* Each loop leaves its box's right edge at the middle and meets the
			   line. */
			for (const [i, loop] of geometry.loops.entries()) {
				const source = geometry.sources[i] ?? start;
				near(loop.l, source.r);
				near(loop.t, middle(source) - 0.75, 1.5);
				expect(loop.r).toBeGreaterThanOrEqual(x);
			}
			/* The line down from "live site not verified" passes the empty row
			   and ends on the rollback's top edge. */
			near(geometry.notVerifiedStem.b, geometry.rollBack.t);
		}
	});

	/* ST-025: the deployment rules page, reached from every footer until
	   the body-links rework and from the lead's "deployment rules" link
	   since, followed by clicking. Since Sprint 8 the page is three bullet lists:
	   restricted from deployment to prod, the daytime rules and the
	   portfolio freeze, with no status, no "why" and no table, and
	   "enforced" nowhere. A build from before (EXPECT_RULES_LISTS=0) has
	   ST-025's gate 1 and its status instead. The header is unchanged: no
	   link to the page, none marked current. */
	test("shows the deployment rules page, linked from the footer or the lead @smoke", async ({
		page,
	}) => {
		test.skip(!expectDeploymentRules, deploymentRulesSkipReason);

		const ways = expectBodyLinks
			? [
					[
						"./",
						page.getByTestId("lead").getByTestId("lead-deployment-rules-link"),
					] as const,
				]
			: [
					"./",
					DETAIL_HREF,
					FLOWCHART_HREF,
					...(expectTeamWorkflow ? [TEAM_HREF, WORKFLOW_HREF] : []),
				].map(
					(from) =>
						[
							from,
							page.getByRole("contentinfo").getByRole("link", {
								name: DEPLOYMENT_RULES_TITLE,
								exact: true,
							}),
						] as const,
				);
		for (const [from, link] of ways) {
			await page.goto(from);
			await link.click();
			await expect(page).toHaveURL(/\/deployment-rules\.html$/);
			/* "Deployment Rules" since Sprint 8; a rolled-back build reads
			   "Deployment rules", so the case is not checked here. The unit
			   gate pins the exact text. */
			await expect(page.getByRole("heading", { level: 1 })).toHaveText(
				new RegExp(`^${DEPLOYMENT_RULES_HEADING}$`, "i"),
			);
		}
		expect(page.context().pages()).toHaveLength(1);
		await expect(page).toHaveTitle(
			`${DEPLOYMENT_RULES_TITLE} | release-pipeline`,
		);
		await expect(
			page.getByRole("banner").locator("a[aria-current]"),
		).toHaveCount(0);

		if (!expectRulesLists) {
			await expect(page.getByTestId("rule-status")).toHaveText(
				LEGACY_RULE_STATUS,
			);
			return;
		}
		const main = page.locator("main");
		await expect(main.getByRole("heading", { level: 2 })).toHaveText(
			DEPLOYMENT_RULES.map(({ title }) => title),
		);
		for (const { id, intro, rules } of DEPLOYMENT_RULES) {
			const list = page.getByTestId(`rules-${id}`);
			await expect(list.locator("li")).toHaveText([...rules]);
			if (intro) {
				await expect(page.getByTestId(`rules-${id}-intro`)).toHaveText(intro);
			}
		}
		await expect(main.locator("table, dl, .status")).toHaveCount(0);
		expect((await main.textContent()) ?? "").not.toMatch(/enforc/i);

		/* Keoni: the title centred, the headings and bullets left. */
		const align = async (selector: string) =>
			main
				.locator(selector)
				.first()
				.evaluate((node) => getComputedStyle(node).textAlign);
		expect(await align("h1")).toBe("center");
		expect(await align("h2")).toBe("start");
		expect(await align("li")).toBe("start");
	});

	/* Sprint 8: the team page and the workflow page, reached from every
	   footer and from each other. Each person links to their step on the
	   workflow page and each lane to its lane there; each lane label there
	   links back to its group. Tech and business sign-off link their checkouts; Mira is not listed. Followed by clicking where it moves
	   between the pages; hrefs checked for the rest. */
	test("shows the team and workflow pages, linked both ways @smoke", async ({
		page,
	}) => {
		test.skip(!expectTeamWorkflow, teamWorkflowSkipReason);

		/* The team page from the lead's "the team" link since the
		   body-links rework, and from the footer before it (v0.18.1 and
		   earlier); the workflow page from the lead's "release workflow"
		   link since the Sprint 8 follow-up, and from the footer before it
		   (v0.18.0). */
		for (const [link, href, title] of [
			[
				expectBodyLinks
					? page.getByTestId("lead").getByTestId("lead-team-link")
					: page.getByRole("contentinfo").getByTestId(LEGACY_TEAM_LINK.id),
				TEAM_HREF,
				TEAM_TITLE,
			],
			[
				expectDeploymentPipeline
					? page.getByTestId("lead").getByTestId(LEAD_LINK.id)
					: page.getByRole("contentinfo").getByTestId(LEGACY_WORKFLOW_LINK.id),
				WORKFLOW_HREF,
				WORKFLOW_TITLE,
			],
		] as const) {
			await page.goto("./");
			let target = link;
			if (href === WORKFLOW_HREF && expectWorkflowInline) {
				/* Iteration 2, Sprint 1: the lead's link opens the drawing in
				   place; the full page is one more click away. */
				await link.click();
				await expect(page.getByTestId("lead-workflow-panel")).toBeVisible();
				target = page.getByTestId("lead-workflow-page-link");
			}
			await target.click();
			await expect(page).toHaveURL(new RegExp(`/${href.replace(".", "\\.")}$`));
			await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
			await expect(page).toHaveTitle(`${title} | release-pipeline`);
		}

		await page.goto(TEAM_HREF);
		await expect(page.getByRole("heading", { level: 2 })).toHaveText(
			LANES.map(({ name }) => name),
		);
		await expect(page.getByTestId("team-person").locator("strong")).toHaveText(
			TEAM.map(({ name }) => name),
		);
		await expect(page.getByTestId("not-built")).toHaveText(
			expectSignoffsBuilt ? [] : ["not built yet", "not built yet"],
		);
		await expect(page.locator("main")).not.toContainText(/mira/i);
		for (const { id } of LANES) {
			await expect(page.getByTestId(`team-lane-link-${id}`)).toHaveAttribute(
				"href",
				`${WORKFLOW_HREF}#lane-${id}`,
			);
		}

		/* A person's step link lands on that step, drawn. */
		await page
			.getByRole("link", { name: "Tests, passes or kicks back", exact: true })
			.click();
		await expect(page).toHaveURL(/\/workflow\.html#step-qa$/);
		await expect(page.locator("#step-qa")).toBeVisible();

		const drawing = page.getByTestId("workflow-drawing");
		await expect(drawing.locator(".wf-step")).toHaveCount(
			workflowStepIds.length,
		);
		await expect(page.locator("#lane-scrum")).toHaveText("Scrum Team");
		for (const id of workflowStepIds) {
			await expect(page.locator(`#${id}`)).toBeAttached();
		}
		await expect(page.locator("#kickback li")).toHaveCount(
			KICKBACK_FLOW.length,
		);

		/* A lane label goes back to its group. */
		await page.getByTestId("wf-lane-link-rm").click();
		await expect(page).toHaveURL(/\/team\.html#rm$/);
		await expect(page.locator("#rm h2")).toHaveText("Release Manager");
	});

	/* Sprint 8 follow-up: no line in the workflow drawing runs through a
	   line's label. The "No-go" kickback once ran up through the B of
	   "Bug found: back to builder". Each path is M, H and V only, so its
	   pieces are straight; each must stay 2px clear of every label's box,
	   as drawn at full width. Not @smoke: a rolled-back build may still
	   draw the old line. */
	test("draws no workflow line through a line label", async ({ page }) => {
		test.skip(!expectTeamWorkflow, teamWorkflowSkipReason);

		await page.setViewportSize({ width: 1920, height: 1080 });
		await page.goto(WORKFLOW_HREF);
		const drawing = page.getByTestId("workflow-drawing");
		const labels = await drawing
			.locator(".wf-line-label")
			.evaluateAll((texts) =>
				texts.map((t) => {
					const box = (t as SVGTextElement).getBBox();
					return {
						text: t.textContent ?? "",
						l: box.x,
						r: box.x + box.width,
						t: box.y,
						b: box.y + box.height,
					};
				}),
			);
		expect(labels).toHaveLength(
			WORKFLOW_LINES.filter(({ label }) => label).length,
		);

		const clear = 2;
		for (const { d, from, to } of WORKFLOW_LINES) {
			let x = 0;
			let y = 0;
			for (const [, op, value] of d.matchAll(
				/([MHV])\s*([\d.]+(?:\s+[\d.]+)?)/g,
			)) {
				const [a = 0, b = 0] = (value ?? "").split(/\s+/).map(Number);
				const [x0, y0] = [x, y];
				if (op === "M") {
					[x, y] = [a, b];
					continue;
				}
				if (op === "H") x = a;
				else y = a;
				const piece = {
					l: Math.min(x0, x) - clear,
					r: Math.max(x0, x) + clear,
					t: Math.min(y0, y) - clear,
					b: Math.max(y0, y) + clear,
				};
				for (const label of labels) {
					const crosses =
						piece.l < label.r &&
						piece.r > label.l &&
						piece.t < label.b &&
						piece.b > label.t;
					expect(
						crosses,
						`${from} to ${to} (${op}${a}) crosses "${label.text}"`,
					).toBe(false);
				}
			}
		}
	});

	/* Iteration 2, Sprint 1: the release workflow is the lead's last
	   paragraph and its link opens the swim-lane in place. Collapsed at
	   first, open on a click, closed on a second, open on the fragment,
	   and the page not scrolling sideways at phone and laptop sizes with it
	   open. Not @smoke: older builds have no panel. */
	test("opens the release workflow in place on the landing page", async ({
		page,
	}) => {
		test.skip(!expectWorkflowInline, "the build predates the inline workflow");

		for (const width of [375, 1280]) {
			await page.setViewportSize({ width, height: 800 });
			await page.goto("./");
			const link = page.getByTestId(LEAD_LINK.id);
			const panel = page.getByTestId("lead-workflow-panel");
			await expect(link).toHaveAttribute("aria-expanded", "false");
			await expect(panel).toBeHidden();
			await link.click();
			await expect(link).toHaveAttribute("aria-expanded", "true");
			await expect(panel).toBeVisible();
			await expect(panel.locator(".wf-step")).not.toHaveCount(0);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth),
				`landing at ${width}px scrolls sideways with the workflow open`,
			).toBeLessThanOrEqual(width);
			await link.click();
			await expect(panel).toBeHidden();
			await expect(link).toHaveAttribute("aria-expanded", "false");
		}

		await page.goto("./#release-workflow");
		await expect(page.getByTestId("lead-workflow-panel")).toBeVisible();
	});

	/* ST-102: the lead links the release report, and the report has its
	   figures and chart from the build's release list. */
	test("links the release report from the landing page lead @smoke", async ({
		page,
		request,
	}) => {
		test.skip(!expectReleaseReport, "the build predates the release report");

		for (const path of ["./", RELEASE_REPORT_HREF]) {
			expect(await (await request.get(path)).text()).toContain(
				'<meta name="release-pipeline:feature" content="release-report" />',
			);
		}
		await page.goto("./");
		await page.getByTestId("lead-report-link").click();
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			RELEASE_REPORT_TITLE,
		);
		await expect(page.getByTestId("report-figures").locator("dd")).toHaveCount(
			4,
		);
		await expect(page.getByTestId("report-chart")).toBeVisible();
		if (expectInProgress) {
			await expect(page.getByTestId("report-progress")).toBeVisible();
		}
	});

	/* ST-103: Contact opens a pop-up on the same page; Esc and Close shut
	   it and focus goes back. */
	test("opens the contact pop-up from the header @smoke", async ({ page }) => {
		test.skip(!expectContactPopup, "the build predates the contact pop-up");

		await page.goto("./");
		const url = page.url();
		const link = page.getByTestId("header-contact-link");
		const dialog = page.getByTestId("contact-dialog");
		await expect(dialog).toBeHidden();
		await link.click();
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText("keonikaku@gmail.com");
		await expect(dialog).toContainText("808-859-6554");
		expect(page.url()).toBe(url);
		await page.keyboard.press("Escape");
		await expect(dialog).toBeHidden();
		await expect(link).toBeFocused();
		await link.click();
		await dialog.getByRole("button", { name: "Close" }).click();
		await expect(dialog).toBeHidden();
	});

	/* Iteration 2, Sprint 2: the lead's "Join the team" paragraph links the
	   onboarding page, above the release report (ST-105), and the link goes there.
	   A build from before (EXPECT_ONBOARDING_LINK=0) has no such paragraph. */
	test("links the onboarding page from the landing page lead @smoke", async ({
		page,
	}) => {
		test.skip(!expectOnboardingLink, "the build predates the onboarding link");

		await page.goto("./");
		const titles = await page
			.getByTestId("lead")
			.getByRole("heading", { level: 2 })
			.allTextContents();
		expect(titles.at(-1)).toBe("The release workflow");
		expect(titles.at(expectJoinFirst ? -3 : -2)).toBe("Join the team");
		await page.getByTestId("lead-onboarding-link").click();
		await expect(page).toHaveURL(
			new RegExp(`/${ONBOARDING_HREF.replace(".", "\\.")}$`),
		);
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			ONBOARDING_TITLE,
		);
		await expect(page).toHaveTitle(`${ONBOARDING_TITLE} | release-pipeline`);
	});

	/* ST-083 and the Iteration 2 footer restyle: on every page and at phone
	   and laptop widths, the footer's last link ends at the footer's right
	   edge, the page does not scroll sideways, and the links are the link
	   blue at 15px or more. Not @smoke: an older build's footer is grey and
	   small, and a rollback to it must still pass. */
	test("keeps the footer links at the right edge in the link blue", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		for (const width of [320, 360, 375, 1280]) {
			await page.setViewportSize({ width, height: 800 });
			for (const path of sitePages) {
				await page.goto(path);
				/* The white line between the links: on from 23rem (368px),
				   off below it, and never at the start of a line. */
				const lines = await page.locator("footer nav li").evaluateAll((items) =>
					items.map((li) => ({
						line: Number.parseFloat(getComputedStyle(li).borderLeftWidth),
						top: Math.round(li.getBoundingClientRect().top),
					})),
				);
				const at = `${path} at ${width}px`;
				expect(
					lines
						.slice(1)
						.every(({ line }) => (width >= 368 ? line === 1 : line === 0)),
					`${at}: dividers should be ${width >= 368 ? "on" : "off"}`,
				).toBe(true);
				for (const [index, item] of lines.entries()) {
					if (item.line > 0) {
						expect(item.top, `${at}: a divider starts a wrapped line`).toBe(
							lines[index - 1]?.top,
						);
					}
				}
				const found = await page.locator("footer").evaluate((node) => {
					const style = getComputedStyle(node);
					const links = [...node.querySelectorAll("nav a")];
					const last = links.at(-1)?.getBoundingClientRect();
					return {
						edge:
							node.getBoundingClientRect().right -
							Number.parseFloat(style.paddingRight),
						lastRight: last?.right ?? -1,
						colour: getComputedStyle(links[0] as Element).color,
						size: Number.parseFloat(style.fontSize),
						scrollWidth: document.documentElement.scrollWidth,
					};
				});
				const where = `${path} at ${width}px`;
				expect(
					Math.abs(found.lastRight - found.edge),
					`${where}: last footer link is off the right edge`,
				).toBeLessThanOrEqual(1);
				expect(found.colour, `${where}: footer link colour`).toBe(
					"rgb(79, 209, 255)",
				);
				expect(found.size, `${where}: footer text size`).toBeGreaterThanOrEqual(
					15,
				);
				expect(
					found.scrollWidth,
					`${where}: page scrolls sideways`,
				).toBeLessThanOrEqual(width);
			}
		}
	});

	/* ST-082: the fixed site header fits inside the screen at phone
	   widths: every header link ends inside the viewport and stays a tap
	   target of at least 24px square. A fixed header adds nothing to the
	   page's scroll width, so this measures the links themselves. Not
	   @smoke: a rolled-back build still has the old, too-wide header. */
	test("fits the site header inside a phone screen", async ({ page }) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		for (const width of [320, 360, 375]) {
			await page.setViewportSize({ width, height: 800 });
			for (const path of sitePages) {
				await page.goto(path);
				const boxes = await page
					.locator(".site-header a")
					.evaluateAll((links) =>
						links.map((a) => {
							const box = a.getBoundingClientRect();
							return {
								text: a.textContent ?? "",
								left: box.left,
								right: box.right,
								width: box.width,
								height: box.height,
							};
						}),
					);
				expect(boxes.length).toBeGreaterThan(1);
				expect(
					(boxes[1]?.left ?? 0) - (boxes[0]?.right ?? 0),
					`${path} at ${width}px: the name touches the first link`,
				).toBeGreaterThanOrEqual(4);
				for (const box of boxes) {
					expect(
						box.right,
						`${path} at ${width}px: "${box.text}" runs off the right edge`,
					).toBeLessThanOrEqual(width);
					expect(
						box.width,
						`${path} "${box.text}" tap width`,
					).toBeGreaterThanOrEqual(24);
					expect(
						box.height,
						`${path} "${box.text}" tap height`,
					).toBeGreaterThanOrEqual(24);
				}
			}
		}
	});

	/* ST-070: no workflow line passes through a person's caption (the
	   grey name under a step). Measured on the rendered paths, not the
	   code constants, so a path edit that crosses a caption fails here.
	   Not @smoke: a rolled-back build may still draw the old line. */
	test("draws no workflow line through a step caption", async ({ page }) => {
		test.skip(!expectTeamWorkflow, teamWorkflowSkipReason);

		await page.setViewportSize({ width: 1920, height: 1080 });
		await page.goto(WORKFLOW_HREF);
		const drawing = page.getByTestId("workflow-drawing");
		const crossings = await drawing.evaluate((svg) => {
			const clear = 2;
			const hits: string[] = [];
			const captions = [...svg.querySelectorAll<SVGTextElement>(".wf-who")];
			for (const caption of captions) {
				const box = caption.getBBox();
				for (const path of svg.querySelectorAll<SVGPathElement>(".wf-path")) {
					const length = path.getTotalLength();
					for (let at = 0; at <= length; at += 1) {
						const point = path.getPointAtLength(at);
						if (
							point.x >= box.x - clear &&
							point.x <= box.x + box.width + clear &&
							point.y >= box.y - clear &&
							point.y <= box.y + box.height + clear
						) {
							hits.push(
								`${path.getAttribute("d")} crosses "${caption.textContent}"`,
							);
							break;
						}
					}
				}
			}
			return { captions: captions.length, hits };
		});
		expect(crossings.captions).toBeGreaterThan(0);
		expect(crossings.hits).toEqual([]);
	});

	/* ST-032 (was ST-018): the site header on every page. A name link at
	   the left edge (ST-032) or Home (pre-ST-032, see headerLinks), then
	   the rest of headerLinks at the right, each to its address in the
	   same tab; no tracker link. A navigation landmark named differently
	   from the footer's. The hrefs are checked rather than followed, so
	   the gate does not depend on another site; Flowchart is followed in
	   the flowchart page spec, when the build's header still links it
	   (pre-ST-032 only - see headerLinks). */
	test("links the name and headerLinks in the site header on every page @smoke", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		for (const path of sitePages) {
			await page.goto(path);
			const header = page.getByRole("banner");
			await expect(header).toBeVisible();
			if (expectUnifiedHeader) {
				const name = header.getByTestId(HEADER_NAME_LINK.id);
				await expect(name).toHaveText(HEADER_NAME_LINK.text);
				await expect(name).toHaveAttribute("href", HEADER_NAME_LINK.href);
				await expect(name).not.toHaveAttribute("target", /.*/);
			}
			const nav = header.getByRole("navigation", {
				name: HEADER_NAV_LABEL,
				exact: true,
			});
			const links = nav.getByRole("link");
			await expect(links).toHaveText(headerLinks.map(({ text }) => text));
			for (const { id, href } of headerLinks) {
				const link = nav.getByTestId(id);
				await expect(link).toHaveAttribute("href", href);
				await expect(link).not.toHaveAttribute("target", /.*/);
			}
			/* ST-023: the current page, on the flowchart page only, and
			   only when the build's header still links Flowchart (ST-032
			   drops that link for good). */
			await expect(nav.locator("a[aria-current]")).toHaveCount(
				!expectUnifiedHeader && path === FLOWCHART_HREF ? 1 : 0,
			);
			await expect(header).not.toContainText(/tracker/i);

			/* Two navigation landmarks, two different names. */
			const names = await page
				.locator("nav")
				.evaluateAll((navs) =>
					navs.map((nav) => nav.getAttribute("aria-label") ?? ""),
				);
			expect(names).toHaveLength(2);
			expect(new Set(names).size).toBe(2);

			/* Left edge, middle, right edge, in that order. */
			const boxes = await links.evaluateAll((anchors) =>
				anchors.map((anchor) => anchor.getBoundingClientRect().left),
			);
			expect(boxes).toEqual([...boxes].sort((a, b) => a - b));
		}
	});

	/* ST-018, scoped by ST-038: one link color for every body-content
	   link, underlined; keyboard focus draws an outline with at least
	   3:1 against the page. The link colour rule (docs/design-rules.md)
	   governs body links - an in-text hyperlink, "something.com" written
	   in prose - not header or footer navigation, which is app chrome
	   (an in-app page, a mailto, or an outer link) and may use its own
	   colour. This build styles the header's name link #4fd1ff by choice
	   (checked below, by id, not by this blanket scan), as it did the
	   footer's links until the body-links rework; since ST-043 the
	   header's four nav links, and since the body-links rework the
	   footer's three, are muted grey, white on hover, not underlined, like
	   the portfolio header and footer (checked below too, as the only
	   links that differ). That nothing else uses the color
	   is the link colour rule's check (ST-020), next, on every built
	   page - that check is unaffected: it already flags only non-link
	   elements, header and footer included. Not @smoke: it depends only
	   on the build. */
	test("uses one color for every body-content link, underlined, with a visible focus", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		let totalBodyLinks = 0;
		for (const path of sitePages) {
			await page.goto(path);
			await expect(page.getByTestId("footer-version")).toBeAttached();

			const report = await page.evaluate(() => {
				const links = [...document.querySelectorAll("a")].filter(
					(a) => !a.closest("#site-header") && !a.closest("#site-footer"),
				);
				const linkColors = links.map((a) => getComputedStyle(a).color);
				return { count: links.length, linkColors };
			});
			/* Not every page has body-content links (the flowchart page is
			   a diagram); only the uniform-colour claim must hold where
			   there are some. */
			totalBodyLinks += report.count;
			if (report.count > 0) {
				expect(new Set(report.linkColors)).toEqual(new Set([LINK_RGB]));
			}

			/* A 1px underline at rest, 2px on hover, the color unchanged:
			   the header's name link, and a footer link until the
			   body-links rework (v0.18.1 and earlier); since then every
			   link in the landing page's lead instead, as body content. */
			const underline = (id: string) =>
				page.getByTestId(id).evaluate((a) => {
					const style = getComputedStyle(a);
					return [
						style.color,
						style.textDecorationLine,
						style.textDecorationThickness,
					];
				});
			const underlined = expectBodyLinks
				? [
						firstHeaderLinkId,
						...(path === "./" ? LEAD_LINKS.map(({ id }) => id) : []),
					]
				: [firstHeaderLinkId, LEGACY_REPO_LINK.id];
			for (const id of underlined) {
				await page.mouse.move(0, 400);
				expect(await underline(id)).toEqual([LINK_RGB, "underline", "1px"]);
				await page.getByTestId(id).hover();
				expect(await underline(id)).toEqual([LINK_RGB, "underline", "2px"]);
			}

			/* ST-043: the four nav links are grey (--muted, #8b9bb0) at
			   rest and near-white (--txt, #eef2f7) on hover, never
			   underlined. The footer's three links (and the first, the way
			   between the pages) are the same chrome but, since Iteration 2
			   Sprint 1, the link blue at rest, near-white on hover, never
			   underlined (Keoni's call, 2026-12-16). */
			if (expectUnifiedHeader) {
				const footerFirst = path === "./" ? "detail-link" : "landing-link";
				const chrome = [
					...HEADER_LINKS.map((link) => [link.id, NAV_REST_RGB] as const),
					...(expectBodyLinks
						? [footerFirst, ...FOOTER_LINKS.map((link) => link.id)].map(
								(id) => [id, LINK_RGB] as const,
							)
						: []),
				];
				for (const [id, rest] of chrome) {
					await page.mouse.move(0, 400);
					const at = (link: string) =>
						page.getByTestId(link).evaluate((a) => {
							const style = getComputedStyle(a);
							return [style.color, style.textDecorationLine];
						});
					expect(await at(id)).toEqual([rest, "none"]);
					await page.getByTestId(id).hover();
					expect(await at(id)).toEqual([NAV_HOVER_RGB, "none"]);
				}
			}
		}
		expect(totalBodyLinks).toBeGreaterThan(0);

		/* Keyboard focus: on every page the first Tab lands on the header's
		   first link (the name, ST-032; Home, pre-ST-032 - ST-023 AC 8),
		   and its outline is drawn and clears 3:1 against the page
		   background. */
		for (const path of sitePages) {
			await page.goto(path);
			await page.mouse.move(0, 0);
			await page.keyboard.press("Tab");
			await expect(page.getByTestId(firstHeaderLinkId)).toBeFocused();
		}
		const focused = page.getByTestId(firstHeaderLinkId);
		const outline = await focused.evaluate((a) => {
			const rgb = (value: string) =>
				(value.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
			const luminance = ([r = 0, g = 0, b = 0]: number[]) => {
				const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((c) => {
					const s = c / 255;
					return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
			};
			const style = getComputedStyle(a);
			const bg = getComputedStyle(document.documentElement).backgroundColor;
			const [hi, lo] = [
				luminance(rgb(style.outlineColor)),
				luminance(rgb(bg)),
			].sort((x, y) => y - x);
			return {
				style: style.outlineStyle,
				width: Number.parseFloat(style.outlineWidth),
				contrast: ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05),
			};
		});
		expect(outline.style).toBe("solid");
		expect(outline.width).toBeGreaterThanOrEqual(2);
		expect(outline.contrast).toBeGreaterThanOrEqual(3);
	});

	/* ST-020: the link colour rule, on every page the site builds. Links
	   (an a with an href, and everything inside one) may use #4fd1ff;
	   nothing else may, in any property or notation. Two halves, both
	   reported together:
	   - the build output on disk: every stylesheet rule that uses the
	     colour, literally or through a custom property that holds it, must
	     select only links; a page's markup, a drawing or a script must not
	     carry it at all;
	   - every built page in the browser, at rest and again with hover,
	     active and focus-within forced on every element at once, and
	     focus and focus-visible on every focusable one (DevTools' own
	     mechanism), so state rules are read as they render. :visited cannot be read back by any page script;
	     the stylesheet half covers it, as it covers rules for any state.
	   Skips on a build that predates the site header (ST-018), which is
	   when the site was made to follow the rule: by EXPECT_SITE_HEADER,
	   like the header specs, or when dist/index.html lacks the
	   site-header marker. "carries the markers the rollback smoke reads"
	   fails the gate if the marker goes missing, so the check cannot be
	   switched off by deleting it.
	   ST-033: @smoke, so every deploy and every rollback runs it too: the
	   files from the stored build (STORED_SITE_DIR), the pages from the
	   live site. And it checks, loosely, that the header and the footer it
	   scans are there on every page, each with at least one link: present
	   and linked, nothing about their font, colour, order or placement
	   (ST-034). A page that lost its header or footer would otherwise pass
	   this check by having nothing in them to flag. */
	test("keeps the link colour for links on every built page @smoke", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);
		test.skip(
			!hasBuildOutput,
			"the link colour check reads the build output, which a run against a deployed address without STORED_SITE_DIR does not have",
		);
		const files = builtFiles();
		const pages = files.filter((file) => file.endsWith(".html"));
		expect(pages).toContain("index.html");
		test.skip(
			!readFileSync(new URL("index.html", buildDir), "utf8").includes(
				siteHeaderMarker,
			),
			"the build predates the site header (no site-header marker in dist/index.html)",
		);

		const findings = files.flatMap((file) =>
			scanBuiltFile(file, readFileSync(new URL(file, buildDir), "utf8")).map(
				describeFinding,
			),
		);

		const devtools = await page.context().newCDPSession(page);
		for (const file of pages) {
			await page.goto(`./${file}`, { waitUntil: "networkidle" });
			/* Header and footer present, each with a link (ST-033, at
			   ST-034's loose level). */
			for (const landmark of ["banner", "contentinfo"] as const) {
				const region = page.getByRole(landmark);
				await expect(region, `${file}: ${landmark}`).toBeVisible();
				await expect(
					region.locator("a[href]").first(),
					`${file}: a link in the ${landmark}`,
				).toBeAttached();
			}
			const read = () =>
				page.evaluate(computedLinkColorFindings, [...LINK_RGB_CHANNELS]);
			const atRest = await read();
			findings.push(...atRest.map((line) => `${file}: ${line} (at rest)`));

			await devtools.send("DOM.enable");
			await devtools.send("CSS.enable");
			const { root } = await devtools.send("DOM.getDocument", { depth: -1 });
			const all = async (selector: string) =>
				(
					await devtools.send("DOM.querySelectorAll", {
						nodeId: root.nodeId,
						selector,
					})
				).nodeIds;
			/* Any element can be hovered or pressed, or hold focus inside
			   it; only a focusable one can be focused. */
			const focusable = new Set(
				await all(
					"a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]",
				),
			);
			for (const nodeId of await all("*")) {
				await devtools.send("CSS.forcePseudoState", {
					nodeId,
					forcedPseudoClasses: [
						"hover",
						"active",
						"focus-within",
						...(focusable.has(nodeId) ? ["focus", "focus-visible"] : []),
					],
				});
			}
			/* Only what the states add: what was found at rest is already
			   reported. */
			findings.push(
				...(await read())
					.filter((line) => !atRest.includes(line))
					.map((line) => `${file}: ${line} (hover, focus or active)`),
			);
			await devtools.send("CSS.disable");
			await devtools.send("DOM.disable");
		}

		/* Identical lines (eight tags styled by one rule) are reported
		   once, with how many. */
		const counted = [...new Set(findings)].map((line) => {
			const times = findings.filter((other) => other === line).length;
			return times > 1 ? `${line}, ${times} elements` : line;
		});
		expect(
			counted,
			`${LINK_COLOR} is for links only (docs/design-rules.md). Each line names what used it:`,
		).toEqual([]);
	});

	/* ST-018: the header stays at the top while the page scrolls, opaque,
	   with a 1px #1a2434 line under it, and nothing hides under it: not the
	   h1 at the top, not a section reached by an anchor jump. Not @smoke:
	   it depends only on the build. */
	test("keeps the header fixed at the top without hiding content", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		await page.setViewportSize({ width: 1280, height: 800 });
		for (const path of sitePages) {
			await page.goto(path);
			const header = page.getByRole("banner");
			await expect(header).toBeVisible();

			const style = await header.evaluate((node) => {
				const s = getComputedStyle(node);
				return {
					position: s.position,
					background: s.backgroundColor,
					borderWidth: s.borderBottomWidth,
					borderStyle: s.borderBottomStyle,
					borderColor: s.borderBottomColor,
				};
			});
			expect(style).toEqual({
				position: "fixed",
				background: "rgb(10, 14, 20)",
				borderWidth: "1px",
				borderStyle: "solid",
				borderColor: "rgb(26, 36, 52)",
			});

			const bottom = async () => (await header.boundingBox())?.y ?? -1;
			const headerBox = await header.boundingBox();
			expect(headerBox?.y).toBe(0);
			const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
			expect(h1?.y ?? 0).toBeGreaterThanOrEqual(
				(headerBox?.y ?? 0) + (headerBox?.height ?? 0),
			);

			/* Scrolled, where the page is long enough to scroll: from
			   ST-023 to v0.18.1 the landing page is the intro alone and fits
			   in the window at this size; since the body-links rework its
			   three headed paragraphs run past it, so it scrolls too. The
			   detail and flowchart pages scroll. */
			const scrolls = await page.evaluate(
				() => document.documentElement.scrollHeight > window.innerHeight,
			);
			expect(scrolls).toBe(expectBodyLinks || path !== "./");
			if (scrolls) {
				await page.mouse.wheel(0, 900);
				await expect
					.poll(() => page.evaluate(() => window.scrollY))
					.toBeGreaterThan(0);
			}
			expect(await bottom()).toBe(0);
			await expect(page.getByTestId(firstHeaderLinkId)).toBeInViewport();

			/* What is under the header's middle is the header. */
			const covered = await page.evaluate(() => {
				const box = document
					.querySelector("#site-header")
					?.getBoundingClientRect();
				if (!box) {
					return false;
				}
				const hit = document.elementFromPoint(
					box.left + 4,
					box.top + box.height / 2,
				);
				return !!hit?.closest("#site-header");
			});
			expect(covered).toBe(true);
		}

		/* Anchor jumps stop below the header. */
		for (const id of ["flow", "releases", "now-live"]) {
			await page.goto(`${DETAIL_HREF}#${id}`);
			const target = page.locator(`#${id}`);
			await expect(target).toBeVisible();
			await expect
				.poll(() => page.evaluate(() => window.scrollY))
				.toBeGreaterThan(0);
			const header = await page.getByRole("banner").boundingBox();
			const box = await target.boundingBox();
			expect(box?.y ?? 0).toBeGreaterThanOrEqual(
				(header?.y ?? 0) + (header?.height ?? 0),
			);
		}
	});

	/* ST-018 at 360px, four links since ST-023 (AC 7): the header is one
	   line on every page, with no menu button, no sideways scroll, and
	   every link a tap target of at least 24 by 24 px. Not @smoke: it
	   depends only on the build. ST-032 skipped this for the unified
	   header (ST-037, mobile fit not required then); ST-082 made the
	   unified header fit, so ST-085 runs it again for every header. */
	test("fits the header on one line at 360px with 24px tap targets", async ({
		page,
	}) => {
		test.skip(!expectSiteHeader, siteHeaderSkipReason);

		await page.setViewportSize({ width: 360, height: 780 });
		for (const path of sitePages) {
			await page.goto(path);
			const header = page.getByRole("banner");
			/* The unified header adds the name link to the nav links. */
			await expect(header.getByRole("link")).toHaveCount(
				headerLinks.length + (expectUnifiedHeader ? 1 : 0),
			);
			await expect(header.getByRole("button")).toHaveCount(0);

			const layout = await page.evaluate(() => {
				const width = document.documentElement.clientWidth;
				const links = [...document.querySelectorAll("#site-header a")].map(
					(a) => a.getBoundingClientRect(),
				);
				const header = document
					.querySelector("#site-header")
					?.getBoundingClientRect();
				return {
					overflow: document.documentElement.scrollWidth - width,
					width,
					/* Vertical centres, not tops: the name link is taller
					   than the nav links but sits on the same line. */
					middles: links.map((box) => box.top + box.height / 2),
					sizes: links.map((box) => [box.width, box.height]),
					lefts: links.map((box) => box.left),
					rights: links.map((box) => box.right),
					headerHeight: header?.height ?? 0,
				};
			});
			expect(layout.overflow).toBe(0);
			expect(
				Math.max(...layout.middles) - Math.min(...layout.middles),
				`${path}: the header links are not on one line`,
			).toBeLessThanOrEqual(1);
			expect(layout.headerHeight).toBeLessThan(60);
			for (const [w, h] of layout.sizes) {
				expect(w).toBeGreaterThanOrEqual(24);
				expect(h).toBeGreaterThanOrEqual(24);
			}
			expect(Math.min(...layout.lefts)).toBeGreaterThanOrEqual(0);
			expect(Math.max(...layout.rights)).toBeLessThanOrEqual(layout.width);
		}
	});

	/* The commit hash belongs to the live check, on the detail page. The
	   landing page shows no full hash; since ST-010 its footer has the
	   seven-character short commit, which this does not match. */
	test("shows no commit hash on the landing page @smoke", async ({ page }) => {
		test.skip(!expectLanding, landingSkipReason);
		test.skip(!expectNewLayout, newLayoutSkipReason);

		await page.goto("./");
		await expect(page.getByTestId("lead")).toBeVisible();

		expect(await page.locator("body").textContent()).not.toMatch(
			/[0-9a-f]{40}/,
		);
		await expect(page.getByTestId("page-build")).toHaveCount(0);
	});

	/* ST-002: the build under test carries both markers deploy.yml greps
	   for, byte for byte, in the served HTML rather than the DOM, because
	   deploy.yml reads the stored files, not a rendered page. Not @smoke:
	   the stored build is what deploy.yml reads, and this gate is where a
	   rename would be caught before a release. */
	test("carries the markers the rollback smoke reads", async ({ request }) => {
		const landing = await request.get("./");
		expect(landing.status()).toBe(200);
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:page" content="landing" />',
		);

		const detailPage = await request.get(DETAIL_HREF);
		expect(detailPage.status()).toBe(200);
		expect(await detailPage.text()).toContain(
			'<meta name="release-pipeline:page" content="detail" />',
		);
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:feature" content="flow-diagram" />',
		);
		/* ST-009: in index.html; deploy.yml greps it there. */
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:feature" content="flowchart" />',
		);
		/* ST-023 and ST-022: the flowchart page and its chart, in
		   flowchart.html; deploy.yml greps them there. */
		const chartPage = await request.get(FLOWCHART_HREF);
		expect(chartPage.status()).toBe(200);
		expect(await chartPage.text()).toContain(
			'<meta name="release-pipeline:page" content="flowchart" />',
		);
		expect(await chartPage.text()).toContain(
			'<meta name="release-pipeline:feature" content="flowchart-loops" />',
		);
		/* ST-010 and ST-018: on both older pages; deploy.yml greps both.
		   The flowchart page carries them too. ST-023: the four-link
		   header, on all three; deploy.yml greps all three. */
		/* ST-025: the deployment rules page and its marker, on all four
		   pages; deploy.yml greps all four. */
		const rulesPage = await request.get(DEPLOYMENT_RULES_HREF);
		expect(rulesPage.status()).toBe(200);
		expect(await rulesPage.text()).toContain(
			'<meta name="release-pipeline:page" content="deployment-rules" />',
		);
		for (const served of [landing, detailPage, chartPage, rulesPage]) {
			expect(await served.text()).toContain(
				'<meta name="release-pipeline:feature" content="deployment-rules" />',
			);
		}
		for (const served of [landing, detailPage, chartPage, rulesPage]) {
			const html = await served.text();
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="site-footer" />',
			);
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="site-header" />',
			);
			/* ST-032: header-flowchart-link is retired for good; the
			   unified header's marker replaces it. deploy.yml greps this
			   one now. */
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="unified-header" />',
			);
			/* ST-036: the universal footer's marker, deploy.yml greps this
			   one too. */
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="universal-footer" />',
			);
			/* ST-040: the repository rename's marker, deploy.yml greps
			   this one too. */
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="rm-url" />',
			);
			/* ST-027, marker added by ST-033: the header's QA link goes to
			   /qa/; deploy.yml greps all four. */
			expect(html).toContain(
				'<meta name="release-pipeline:feature" content="qa-page-link" />',
			);
		}
		/* ST-050: the landing copy's marker, in index.html; deploy.yml
		   greps it there. */
		expect(await landing.text()).toContain(
			'<meta name="release-pipeline:feature" content="sprint-lead" />',
		);
		/* Sprint 8: the rules lists' marker, in deployment-rules.html;
		   the team and workflow pages' marker in the five files deploy.yml
		   greps, and not in flowchart.html, which is kept as it was. */
		expect(await rulesPage.text()).toContain(
			'<meta name="release-pipeline:feature" content="rules-lists" />',
		);
		const teamPage = await request.get(TEAM_HREF);
		const workflowPage = await request.get(WORKFLOW_HREF);
		expect(teamPage.status()).toBe(200);
		expect(workflowPage.status()).toBe(200);
		expect(await teamPage.text()).toContain(
			'<meta name="release-pipeline:page" content="team" />',
		);
		expect(await workflowPage.text()).toContain(
			'<meta name="release-pipeline:page" content="workflow" />',
		);
		for (const served of [
			landing,
			detailPage,
			rulesPage,
			teamPage,
			workflowPage,
		]) {
			expect(await served.text()).toContain(
				'<meta name="release-pipeline:feature" content="team-workflow" />',
			);
		}
		expect(await workflowPage.text()).toContain(
			'<meta name="release-pipeline:feature" content="checkout-boxes" />',
		);
		expect(await teamPage.text()).toContain(
			'<meta name="release-pipeline:feature" content="signoffs-built" />',
		);
		expect(await chartPage.text()).not.toContain("team-workflow");
		/* Sprint 8 follow-up: the Deployment pipeline marker in the five
		   files deploy.yml greps, and not in workflow.html, which is kept
		   as it was. */
		for (const served of [
			landing,
			detailPage,
			chartPage,
			rulesPage,
			teamPage,
		]) {
			expect(await served.text()).toContain(
				'<meta name="release-pipeline:feature" content="deployment-pipeline" />',
			);
		}
		expect(await workflowPage.text()).not.toContain("deployment-pipeline");
		/* The body-links rework: its marker in all six pages, all of
		   which deploy.yml greps. */
		for (const served of [
			landing,
			detailPage,
			chartPage,
			rulesPage,
			teamPage,
			workflowPage,
		]) {
			expect(await served.text()).toContain(
				'<meta name="release-pipeline:feature" content="body-links" />',
			);
		}
	});

	/* 360px is the narrowest common phone width. Neither page may scroll
	   sideways there: long hashes and addresses must wrap, not push. */
	for (const [name, path] of [
		["landing", "./"],
		["detail", DETAIL_HREF],
		["flowchart", FLOWCHART_HREF],
		["deployment rules", DEPLOYMENT_RULES_HREF],
		["team", TEAM_HREF],
		["workflow", WORKFLOW_HREF],
	] as const) {
		test(`the ${name} page does not scroll sideways at 360px`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: 360, height: 780 });
			await page.goto(path);
			await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
			if (name === "landing") {
				await expect(page.getByTestId("lead")).toBeVisible();
			}
			if (name === "flowchart") {
				await expect(page.getByTestId("flow-diagram")).toBeVisible();
			}
			if (name === "detail") {
				await expect(page.getByTestId("page-build")).toBeVisible();
			}
			if (name === "deployment rules") {
				await expect(page.getByTestId("rules-restricted")).toBeVisible();
			}
			if (name === "workflow") {
				/* The board scrolls sideways on its own; the page does not. */
				await expect(page.getByTestId("workflow-drawing")).toBeAttached();
			}
			/* ST-010, ST-036: the footer is rendered by the script too. */
			await expect(page.getByTestId("footer-version")).toBeAttached();

			const overflow = await page.evaluate(
				() =>
					document.documentElement.scrollWidth -
					document.documentElement.clientWidth,
			);
			expect(overflow).toBe(0);
		});
	}

	/* ST-025 AC 13: at 360px, no text on the deployment rules page is
	   smaller than 14px. The footer is the
	   site's, unchanged here, and has its own sizes. Not @smoke: it
	   depends only on the build. */
	test("keeps the deployment rules text at 14px or more at 360px", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 360, height: 780 });
		for (const [path, scope] of [[DEPLOYMENT_RULES_HREF, "main"]] as const) {
			await page.goto(path);
			await expect(page.locator(scope)).toBeVisible();
			const small = await page.locator(scope).evaluate((root) =>
				[root, ...root.querySelectorAll("*")]
					.filter((node) =>
						[...node.childNodes].some(
							(child) =>
								child.nodeType === Node.TEXT_NODE &&
								(child.textContent ?? "").trim() !== "",
						),
					)
					.map((node) => ({
						text: (node.textContent ?? "").trim().slice(0, 40),
						size: Number.parseFloat(getComputedStyle(node).fontSize),
					}))
					.filter(({ size }) => size < 14),
			);
			expect(small).toEqual([]);
		}
	});

	/* Every evidence link the page shows is an absolute link into this
	   repository, and the page shows exactly the links the evidence file
	   holds for that section: none dropped, none added by hand. Read from
	   the href attribute, not the resolved property, so a relative link
	   cannot pass by being resolved against the site. */
	test("links every piece of evidence to this repository @smoke", async ({
		page,
	}) => {
		test.skip(!expectLanding, landingSkipReason);

		await page.goto(detail);

		const sections: readonly EvidenceSection[] = ["rollback", "proof", "limit"];
		for (const section of sections) {
			const generated =
				section === "limit" && expectReleaseReviewCounts
					? [asBuilt(UNAPPROVED_RELEASES_LINK.href)]
					: [];
			const expected = [
				...EVIDENCE.filter((entry) => entry.section === section).flatMap(
					(entry) => entry.links.map((link) => asBuilt(link.href)),
				),
				...generated,
			];
			expect(expected.length).toBeGreaterThan(0);

			const shown = await page
				.getByTestId(`evidence-${section}`)
				.locator("a")
				.evaluateAll((anchors) =>
					anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
				);

			expect(shown).toEqual(expected);
			for (const href of shown) {
				expect(href.startsWith(`${builtRepo}/`)).toBe(true);
			}
		}
	});

	/* ST-053: the release pull requests' review counts are generated from
	   the GitHub API at build time, never typed. The last honest limit
	   states them; its counts add up, and every pull request it names as
	   unreviewed is a number. The numbers themselves come from the build,
	   so only their shape is checked here. A build from before
	   (EXPECT_RELEASE_REVIEW_COUNTS=0) has no such entry. */
	test("counts the release pull requests' approving reviews @smoke", async ({
		page,
	}) => {
		test.skip(
			!expectReleaseReviewCounts,
			"the build predates the release review counts",
		);

		await page.goto(detail);

		const entry = page
			.getByTestId("evidence-limit")
			.locator(":scope > li")
			.last();
		const text = (await entry.locator("p").nth(1).textContent()) ?? "";
		const match =
			/^(\d+) release pull requests?, authored by the release App, (?:has|have) been merged: (\d+) with an approving review and (\d+) with none(?:, pull requests? ([\d, and]+))?\. Counted from the GitHub API when this page was built\.$/.exec(
				text,
			);
		expect(match, text).not.toBeNull();
		const [, total, approved, none, named] = match ?? [];
		expect(Number(approved) + Number(none)).toBe(Number(total));
		expect(named?.match(/\d+/g)?.length ?? 0).toBe(Number(none));
		await expect(entry).toHaveAttribute("data-tag", "observed");
		await expect(
			entry.getByRole("link", { name: UNAPPROVED_RELEASES_LINK.text }),
		).toHaveAttribute("href", asBuilt(UNAPPROVED_RELEASES_LINK.href));
		await expect(page.getByTestId("evidence-limit")).not.toContainText(
			"merged without a bypass",
		);
	});

	/* The page's claim is that what is served is what was tested. Anything
	   fetched from another origin, a font, a script or an image, is outside
	   that check, so the page must not fetch any. Every request the browser
	   makes, including the live check's fetch of build-info.json, must go
	   to the page's own origin. Not @smoke: it asks nothing of the live
	   server that the bytes check does not already, and the answer depends
	   only on the build. Links are not requests, so links to GitHub are
	   fine. */
	test("requests nothing from any other origin", async ({ page }) => {
		const requested: string[] = [];
		page.on("request", (request) => requested.push(request.url()));

		await page.goto("./", { waitUntil: "networkidle" });
		await page.goto(FLOWCHART_HREF, { waitUntil: "networkidle" });
		await page.goto(DEPLOYMENT_RULES_HREF, { waitUntil: "networkidle" });
		await page.goto(TEAM_HREF, { waitUntil: "networkidle" });
		await page.goto(WORKFLOW_HREF, { waitUntil: "networkidle" });
		await page.goto(DETAIL_HREF, { waitUntil: "networkidle" });
		await page
			.getByRole("button", { name: "Check what the server is serving now" })
			.click();
		await expect(page.getByRole("status")).toHaveAttribute("data-result", /.+/);
		await page.waitForLoadState("networkidle");

		const own = new URL(page.url()).origin;
		const web = requested.filter((url) => /^https?:/.test(url));
		expect(web.length).toBeGreaterThan(0);
		expect(web.filter((url) => new URL(url).origin !== own)).toEqual([]);
	});

	test("logs nothing to the console @smoke", async ({ page }) => {
		const problems: string[] = [];
		page.on("console", (message) => {
			if (message.type() === "error" || message.type() === "warning") {
				problems.push(`${message.type()}: ${message.text()}`);
			}
		});
		page.on("pageerror", (error) =>
			problems.push(`pageerror: ${error.message}`),
		);

		if (expectLanding) {
			await page.goto("./");
			await expect(page.getByTestId("lead")).toBeVisible();
		}
		if (expectFlowchartPage) {
			await page.goto(FLOWCHART_HREF);
			await expect(page.getByTestId("flow-diagram")).toBeVisible();
		}
		if (expectDeploymentRules) {
			await page.goto(DEPLOYMENT_RULES_HREF);
			await expect(
				page.getByTestId(expectRulesLists ? "rules-restricted" : "rule-status"),
			).toBeVisible();
		}
		if (expectTeamWorkflow) {
			await page.goto(TEAM_HREF);
			await expect(page.getByTestId("team-person").first()).toBeVisible();
			await page.goto(WORKFLOW_HREF);
			await expect(page.getByTestId("workflow-drawing")).toBeVisible();
		}
		await page.goto(detail);
		await expect(page.getByTestId("gates").locator("li").first()).toBeVisible();

		expect(problems).toEqual([]);
	});
});
