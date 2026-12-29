# Git integration: fix the backend, connect it to the UI, remove the old Plane integration

## Intent

A team can connect GitHub, GitLab or Gitea, link repositories to projects, and see and act on a
task's branches and pull requests inside Projia, without calling the API by hand.

The backend (uncommitted, 31 tests passing) and its API are described in `docs/git-integration.md`.
The only UI today is a read-only panel that no screen can switch on.

## Goals

1. Fix the bugs below, each with a failing test first.
2. Screens for connections, project repositories, task actions and automation rules.
3. Remove the old Plane GitHub/Slack integration.

## Non-goals

- Screens for the event log, replay and audit log (the API stays).
- Live push updates, a diff viewer, deployments/tags/releases.
- Automation from periodic sync: rules fire from webhook events only, so a first sync never moves tasks.
- The old importer (`Importer` model), exports, and GitHub/GitLab **sign-in**.

## Approaches (where setup lives)

1. **Split between workspace and project settings. Chosen:** matches the rest of the settings.
2. One workspace Git page with a project picker: project admins could not manage their own rules.
3. Reuse the old Integrations page: it belongs to the system being removed.

## Screens

**Workspace settings → Developer → Git** (workspace admins)

- List connections: provider, name, status, last error.
- Add: provider, name, server URL (self-hosted), access token; GitHub also offers GitHub App
  (app id, installation id, private key).
- Webhook URL and secret are shown once after creating or rotating.
- Verify, edit token, rotate secret, disconnect. The disconnect confirmation says that all synced
  repositories, links and events are deleted.

**Project settings → Git** (project admins)

- Linked repositories: webhook status, last sync, Sync now, Remove.
- Link repository: **workspace admins only** (no change to who can browse the token's repositories).
  Pick a connection, then a repository, or type `owner/name`; option to install the webhook.
  If installation fails, say so and show the manual steps.
- Automation rules: list, add, edit, enable/disable, delete. Trigger (pull request opened,
  reopened, merged, closed without merge; review approved or changes requested; pipeline passed or
  failed; branch created), optional repository and target branch, resulting task state. New rules
  start disabled.

**Task page and side peek → Development**

- Grouped pull requests, branches, commits, reviews, pipelines, with state and provider link;
  copy branch name and Git command.
- Add manual link (members). Delete manual link, create branch (name prefilled from the task
  identifier and title) and open pull request (project admins).
- No repository linked: hidden for members; project admins get a short hint linking to settings.

**All screens:** translated through `@plane/i18n` (no hardcoded text), RTL and dark mode, existing
components, hidden when the plan lacks the `git_integration` flag (already registered for all plans).

## Bugs to fix

| Problem                                                                         | Fix                                                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub App sign-in recurses                                                     | Request the installation token with the app JWT only                                                                                  |
| Re-linking a removed repository (or recreating a branch or manual link) crashes | Delete these rows for real instead of soft delete                                                                                     |
| Only pull request rules fire; state changes skip history and completion date    | Evaluate all the triggers above; change state through the normal task update path (history, completion date, notifications, webhooks) |
| Periodic sync erases change counts, conflict status and pipeline → PR link      | Never overwrite a stored value with an empty one                                                                                      |
| Events lost if the queue is down or a worker dies                               | The sweep also retries old `received` and stuck `processing` events, and locks the row so none runs twice                             |
| GitHub rate limit reported as bad credentials                                   | Check the rate limit headers before treating 403 as auth                                                                              |
| Gitea branch links broken                                                       | Use Gitea's branch URL form                                                                                                           |

## Removing the old integration

- Backend: `Integration`, `WorkspaceIntegration`, the four `Github*` models and `SlackProjectSync`,
  plus a migration that **drops their seven tables**. This cannot be undone on a server that has
  rows in them. The local database has none; staging and production are unchecked. No API or view
  uses these models.
- Web: the hidden Integrations page, `components/integration`, the project integration card,
  popup hook, loader, the GitHub and integration services, and the types, fetch keys and
  translations only they use.
- Keep: the exports screen currently calls the old integration service; move that call to an
  exports service first.

## Constraints

- AGENTS.md: ports 3xxx, Docker only, tests for changed paths, changelist and short Persian reason
  in `docs/git-integration.md`.
- Testing against real GitHub/GitLab/Gitea needs credentials and a public webhook URL, so it is not
  part of this work; providers are tested with fixtures, screens in the local app.

## Left to the builder

File layout, component choice, how repository search and paging work, extra read endpoints or
fields the screens turn out to need (same permission levels as above).
