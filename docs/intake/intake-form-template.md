# Intake form template (draft) - ST-066
Template only. Created in the backlog, never actually used, kept out of the workflow diagram (ST-008). Same look as the story and bug forms, fewer fields. Required fields carry an asterisk.

| Field | Kind | Hint |
|---|---|---|
| Title * | Text | Short. Starts with a verb. |
| Component * | Pick one | Landing page, Detail page, Team page, Workflow page, Deployment rules page, Deployment pipeline page, Header, Footer, Build or deploy workflow, Other |
| Deployment type * | Pick one | Normal (waits for the next release), Urgent fix (released on its own), Rollback (go back to an older release) |
| What is changing * | Text, 1 to 2 sentences | What the visitor or the pipeline will do differently. |
| Rollback plan * | Text, 1 sentence | How to undo it. Default: run the Deploy workflow again with the previous release. |
| How we will test it * | Text, 1 to 2 sentences | The one thing QA should look at to say it worked. |
| Requested by | Text | Default: Keoni |
| Iteration / sprint target | Text | Which iteration and sprint it should land in, e.g. Iteration 1, Sprint 10. Blank until planned. |
| Requested release date and time * | Date and time | US Eastern. When you want it live, e.g. Tuesday 11:00 AM. Keoni checks it against the Deployment rules (daytime window, freeze). |

Assumptions, open to correction: the three deployment types; the component list taken from the current pages; the rollback default taken from how rollback works today; Requested by and Iteration / sprint target are the only optional fields.
