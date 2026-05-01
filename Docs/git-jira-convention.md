# Git and Jira Traceability Convention (COV6)

## Goal
Define a safe and consistent Git workflow aligned with Jira COV6 without rewriting public history.

## Branch Naming
- `feature/COV6-XXX-short-description`
- `fix/COV6-XXX-short-description`
- `chore/COV6-XXX-short-description`

Examples:
- `feature/COV6-255-mapbox-proxy-geocoding-tiles`
- `fix/COV6-256-leaflet-mapbox-tiles`
- `chore/COV6-252-git-jira-traceability`

## Commit Message Naming
Format:
- `COV6-XXX: concise action`

Examples:
- `COV6-255: add Mapbox proxy geocoding and tiles`
- `COV6-256: integrate Leaflet with Mapbox tiles`
- `COV6-208: align auth module with JWT strategy`

## Pull Request Convention
- PR title must include Jira key: `COV6-XXX: <clear title>`
- PR description should include Jira link:
  - `https://nadirsworkspace-42427023.atlassian.net/browse/COV6-XXX`
- Reference scope and test evidence in PR body.

## Traceability Rule
- One Jira ticket = one traceable unit of work.
- Avoid mixing unrelated tickets in one commit when possible.
- If a commit touches multiple tickets, list all keys in commit body or PR body.

## Safety Rules
- Never commit `.env`, tokens, API keys, or secrets.
- Never commit generated build artifacts (`dist`, `build`, `coverage`, `node_modules`).
- Do not rewrite public history (no destructive rebase, no force push).

## Recommended Daily Flow
1. Create branch from `main` with Jira key.
2. Commit using `COV6-XXX: ...`.
3. Open PR with Jira key in title and link in description.
4. Merge normally (no history rewrite).
