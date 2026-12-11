# Jira AI Triage Assistant

An Atlassian Forge app built for **Codegeist 2026** (Apps for Software Teams,
aiming for the Best Agents bonus). It triages every new Jira issue the moment
it is created: classifies it, checks for duplicates, suggests a priority with
a reason, and drafts a first response — then posts the result as a comment and
a label on the issue.

## What it does

- **Automatic triage trigger** (`avi:jira:created:issue`): on issue creation,
  classifies the issue (bug / feature / task / question / docs), searches the
  project for similar issues, searches Confluence for related runbook pages,
  suggests a priority (P0–P3) with a reason, and drafts a first response.
  The result is stored in Forge app storage, posted as a comment, and marked
  with a `triage-<category>` label. The priority field is only ever
  *suggested*, never silently changed.
- **Rovo agent "Triage Assistant"** (`rovo:agent`): answers follow-up
  questions in Rovo Chat — "analyse this issue", "are there similar issues?",
  "who should handle this?", "draft a first response" — using three read-only
  actions (`get-issue-triage`, `find-similar-issues`, `search-runbook`). It
  never edits, closes, or assigns anything.
- **Issue panel** (`jira:issuePanel`): shows the triage result, duplicate
  candidates, and the draft reply inside the issue view, with one-click
  **Apply suggestion** write-back, so the team stays in control.

## Design choices

- **Rule-based classification by default** (`src/triage.js`): deterministic,
  zero cost, no external service, and no data leaves the Atlassian site. An
  optional Forge LLM second opinion (`src/llm.js`) is off by default and
  falls back to the rule result on any failure.
- **Read/write separation**: the Rovo agent only reads; write-back happens
  through the trigger or an explicit panel click.
- **No external egress**: all processing runs inside Atlassian Forge.

## Try it

Install link for judges (Jira):
see the Devpost submission page, or the distribution page in the Atlassian
Developer Console.

Privacy policy: [PRIVACY_POLICY.md](PRIVACY_POLICY.md)

## Develop

Requirements: Node.js 24+, Forge CLI, an Atlassian account with an API token,
and a site with Rovo enabled (a Forge demo site works:
`forge site provision`).

```bash
npm install --ignore-scripts
forge lint
forge deploy            # development environment
forge install --demo-site -p Jira -e development
forge install -p Confluence -s <your-site>.atlassian.net -e development
```

## Layout

- `manifest.yml` — Forge modules: `rovo:agent`, three `action`s, `trigger`,
  `jira:issuePanel`, functions, scopes.
- `src/triage.js` — deterministic rule classifier.
- `src/index.js` — trigger handler, write-back, panel resolver.
- `src/agent-actions.js` — the three read-only Rovo actions.
- `src/llm.js` — optional Forge LLM second check (off by default).
- `src/frontend/index.jsx` — issue panel UI (UI Kit).
- `prompts/agent-prompt.md` — Rovo agent prompt (inlined in the manifest).

## Status

Deployed to production (v2.0.0) and verified on a demo site on 2026-12-10:
Rovo chat answers, trigger auto-comments classification + labels, and the
issue panel shows the result with an Apply button.
