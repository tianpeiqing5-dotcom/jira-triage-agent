# Privacy Policy — Jira AI Triage Assistant

Last updated: 2026-12-11

Jira AI Triage Assistant is an Atlassian Forge app that triages new Jira
issues: it classifies each issue (bug / feature / task / question / docs),
checks for similar issues in the project, suggests a priority with a reason,
and drafts a first response. It can also search Confluence for related
runbook pages. Results are posted as a comment and a label on the issue, and
shown in an issue panel. A Rovo agent answers follow-up questions in chat
using read-only actions.

## Data the app accesses

- Jira issue data (title, description, status, labels, comments) in projects
  where the app is installed, to classify issues and find similar issues.
- Confluence content summaries, to search for related runbook pages.
- App storage (Forge storage), to save the triage result for each issue so
  the issue panel and the Rovo agent can show it.

## How data is processed

- All processing runs inside Atlassian Forge on the Atlassian platform.
- Classification is deterministic and rule-based by default. An optional
  Forge LLM second opinion is off by default.
- No issue content, Confluence content, or personal data is sent to any
  external service operated by the developer. The app has no external
  egress.
- The app never changes an issue's priority field silently; it only
  suggests a priority. Write-back (labels) happens through the triage
  trigger or when a user clicks "Apply suggestion" in the issue panel.
- The Rovo agent's actions are read-only: it never edits, closes, or
  assigns issues.

## Data retention and deletion

- Triage results are stored per issue in Forge app storage and remain while
  the app is installed on the site.
- Uninstalling the app removes its access to the site. To request deletion
  of stored triage results, contact the developer at the address below.

## Contact

Rye Tien — tianpeiqing5@gmail.com
