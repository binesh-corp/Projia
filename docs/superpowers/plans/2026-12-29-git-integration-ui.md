# Git Integration UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the git integration backend, give it settings screens and a working task panel, and remove the old Plane GitHub/Slack integration.

**Architecture:** The uncommitted Django backend (`apps/api/plane/utils/git`, `bgtasks/git_*`, `app/views/git`) stays; bugs are fixed in place. The web app gets one `GitService`, one pure helper module, two settings pages and an expanded Development panel.

**Tech Stack:** Django 5.2 + DRF + Celery, pytest; React Router + MobX + SWR, `@makeplane/propel`, `@plane/blocks`, `@plane/i18n`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-git-integration-ui-design.md`. Read it and `docs/git-integration.md`.

## Global Constraints

- Never run project code on the host. Only git, docker, make and read-only commands.
- Ports 3xxx only. Show the product as "Projia"; keep the AGPL header in every new file.
- No hardcoded UI text: `@plane/i18n`, all 23 locales, follow the `translate` skill. RTL and dark mode.
- UI is hidden when `useWorkspaceFeatureFlag(workspaceSlug)("git_integration")` is false.
- Permission levels do not change: connections = workspace admin; linking a repository = workspace admin who is in the project; sync, rules, create branch/PR, delete manual link = project admin; panel and manual link = member.
- Never stage `PROJEZIA_*.md`. End commit messages with `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.
- Celery does not reload: after task code changes run `docker compose -f docker-compose-local.yml restart worker beat-worker assistant-worker`.

**Commands**

- `BE` = `docker compose -f docker-compose-local.yml exec -T api pytest -q`
- `BEGIT` = `BE plane/tests/unit/git plane/tests/contract/app/test_git_*.py` (run inside `sh -c` so the glob expands)
- `FE` = `docker compose -f docker-compose-local.yml -f docker-compose-local.nominedocker.yml -f docker-compose-local.frontend.yml run --rm --no-deps web sh -c "corepack enable pnpm && <cmd>"` (run `up frontend-install` once first)

Backend paths below are relative to `apps/api/plane/`. New backend tests import `_setup`, `_pr_payload`, `_push_payload` from `plane.tests.contract.app.test_git_integration_app`.

## Review Focus

Each is pinned by a test in the task named.

- One passing GitHub check after another failed must not move a task as "pipeline passed" (Task 4).
- A late or retried "opened" event for an already merged PR must not move the task back (Task 4).
- A branch created from a task, then renamed without the identifier, must still show on that task (Task 3).
- Linking a repository already linked to another project must not install a second webhook or report an error (Task 3).
- A revoked or expired token found by sync must show on the connection, not fail silently (Task 2).

---

### Task 0: Commit the existing backend as the baseline

**Files:** every uncommitted git-integration file listed by `git status`, except `PROJEZIA_*.md`.

- [ ] **Step 1:** Run `BE plane/tests/unit/git plane/tests/contract/app/test_git_integration_app.py`. Expected: 31 passed.
- [ ] **Step 2:** `git add apps docs/git-integration.md`, check `git status`, commit `feat: git integration backend (GitHub, GitLab, Gitea)`.

---

### Task 1: Provider bugs

**Files:** Modify `utils/git/{base,github,gitlab,gitea}.py`, `bgtasks/git_event_task.py`, `app/views/git/__init__.py`. Test: `tests/unit/git/test_git_provider_fixes.py`.

**Interfaces — produces:**

- `BaseGitProvider.request(..., auth: bool = True)`: `auth=False` skips `auth_headers()`.
- `BaseGitProvider.branch_url(repo_url: str, name: str) -> str`: GitHub `{repo_url}/tree/{name}`, GitLab `{repo_url}/-/tree/{name}`, Gitea `{repo_url}/src/branch/{name}`; `""` when `repo_url` is empty; `name` URL-quoted keeping `/`.

- [ ] **Step 1: Write failing tests** (patch `plane.utils.git.base.pinned_fetch`):
  - `test_github_app_installation_token_does_not_recurse`: GitHub App connection with a generated RSA key; the fake returns `{"token": "inst-1", "expires_at": <future>}` then `{"login": "a"}`. Assert `verify_credentials()["login"] == "a"`, first call's `Authorization` starts `Bearer ey`, second is `Bearer inst-1`.
  - `test_403_with_exhausted_rate_limit_raises_rate_limited`: 403 + `X-RateLimit-Remaining: 0` raises `ProviderRateLimited`; 403 + `Retry-After: 60` too, with `retry_after == 60`; plain 403 raises `ProviderAuthError`.
  - `test_branch_url_per_provider`: the three forms above for `feature/P-1 x`.
- [ ] **Step 2:** Run them. Expected: FAIL (RecursionError, wrong exception, no attribute).
- [ ] **Step 3:** Implement. Rate-limit check comes before the 401/403 check; the installation-token call uses `auth=False`; replace both hardcoded `/tree/` strings (push handler, create-branch view) with `branch_url`.
- [ ] **Step 4:** Run `BEGIT`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: GitHub App auth, rate limit detection and branch links`.

---

### Task 2: Sync keeps data; events are never lost

**Files:** Create `utils/git/store.py`. Modify `bgtasks/git_event_task.py`, `bgtasks/git_sync_task.py`, `app/views/git/__init__.py` (replay). Test: `tests/contract/app/test_git_reliability.py`.

**Interfaces — produces:**

- `store.upsert_pull_request(repository, data: dict) -> GitPullRequest`: the only PR writer (event, sync and view use it). A `None` in `additions`, `deletions`, `changed_files`, `commits_count`, `mergeable`, `merged_at`, `closed_at` leaves the stored value; `mergeable is None` also leaves `has_conflicts`.
- `store.upsert_pipeline(repository, data: dict) -> GitPipeline`: never clears an existing `pull_request`, `started_at`, `finished_at`.
- `git_sync_task.retry_stale_git_events()` returns the number enqueued.
- Constants `STALE_RECEIVED = timedelta(minutes=5)`, `STALE_PROCESSING = timedelta(minutes=15)`.

- [ ] **Step 1: Write failing tests:**
  - `test_sync_does_not_erase_pr_stats_or_pipeline_link`: PR with `additions=10, mergeable=False, has_conflicts=True` and a pipeline linked to it; run `run_repository_sync` with a fake provider returning list shapes with `None`; assert all four values unchanged.
  - `test_sweep_requeues_old_received_and_stuck_processing`: events `received` (10 min old), `processing` (20 min old), `received` (new); patch `enqueue_git_event`; assert exactly the first two are enqueued and both are `received`. A stuck event with `attempts == 5` becomes `dead` instead.
  - `test_event_is_claimed_once`: a row already `processing` passed to `handle_git_event` returns `None`, `attempts` unchanged.
  - `test_replay_allows_stuck_processing`: 202 for a 20-minute-old `processing` event, 409 for a fresh one.
  - `test_sync_auth_failure_marks_connection_error`: fake provider raises `ProviderAuthError`; assert `connection.status == "error"`, `last_error` non-empty, no retry raised.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Claim with one `filter(pk=..., status__in=("received", "failed")).update(status="processing", attempts=F("attempts") + 1, updated_at=now)`; zero rows means stop. Move the sync's provider HTTP calls out of the single `transaction.atomic()`; the checkpoint still moves last.
- [ ] **Step 4:** Run `BEGIT`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: keep synced data and retry lost git events`.

---

### Task 3: Unlink, relink and create from a task

**Files:** Modify `app/views/git/__init__.py`, `bgtasks/git_event_task.py`. Test: `tests/contract/app/test_git_repository_lifecycle.py`.

**Interfaces — produces:**

- `POST .../git/branches/` and `.../git/pull-requests/` accept optional `work_item_id` (must belong to the project, else 400); that work item is linked even without its identifier in the name.
- `DELETE .../git/repositories/<mapping_id>/` removes the project's links too; when no project remains, best-effort `provider.delete_webhook` then real delete.

- [ ] **Step 1: Write failing tests** (session client, `feature_on` fixture, fake provider):
  - `test_relink_after_unlink`: POST, DELETE, POST the same repository; last is 201.
  - `test_unlink_hides_that_projects_links_only`: two projects on one repository; after unlinking one, its panel has no links, the other's keeps them.
  - `test_branch_recreated_after_delete_and_manual_link_readded`: delete push then create push for one branch, and delete/re-add of one manual URL, both succeed.
  - `test_create_branch_links_work_item_without_identifier`: `name="hotfix", work_item_id=...`; panel shows the branch.
  - `test_second_project_does_not_reinstall_webhook`: `register_webhook` called once; second response has no `webhook_error`.
  - `test_unlink_last_project_deletes_remote_webhook`: `delete_webhook` called with the stored id; a `ProviderError` from it still returns 204.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement with `.delete(soft=False)` for mappings, repositories, branches and links (soft-deleted rows still occupy the unique constraints).
- [ ] **Step 4:** Run `BEGIT`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: unlink and relink repositories; link branches to their task`.

---

### Task 4: Automation rules work for every trigger

**Files:** Create `utils/git/automation.py` (move `_rule_matches`, `_apply_automation_rules` here). Modify `bgtasks/git_event_task.py`, `app/serializers/git.py`, `app/views/git/__init__.py`, `utils/git/{gitlab,gitea}.py`. Test: `tests/contract/app/test_git_automation.py`.

**Interfaces — produces:**

- `automation.TRIGGERS = ("pull_request.opened", "pull_request.reopened", "pull_request.merged", "pull_request.closed", "review.approved", "review.changes_requested", "pipeline.success", "pipeline.failed", "branch.created")`
- `automation.apply_rules(event: GitEvent, links: list[GitWorkItemLink], data: dict) -> None` (`data` = the extracted push/PR/review/pipeline dict).
- Rule API: `repository_id` is writable and nullable; `trigger` must be in `TRIGGERS`; `conditions.target_branch` applies to PR and review triggers; PATCH validates the merged rule.

- [ ] **Step 1: Write failing tests:**
  - Parametrized `test_trigger_moves_task` over all nine triggers, each from a signed GitHub webhook, asserting `work_item.state_id == rule state`.
  - `test_state_change_records_history_and_completion`: completed-group target sets `completed_at`; `issue_activity.delay` called with `type="issue.activity.updated"` and `requested_data` containing the new `state_id`; `model_activity.delay` called once.
  - `test_blocked_work_item_is_not_moved`: open blocker + started-group target leaves state; audit log action `automation.blocked`.
  - `test_passing_github_check_run_does_not_fire_success` (a failing `check_run` still fires `pipeline.failed`).
  - `test_late_opened_event_does_not_reopen_merged_pr`.
  - `test_patch_is_enabled_only` returns 200; `test_rule_scoped_to_repository` stores `repository_id`; an unknown trigger is 400.
  - `test_gitlab_approval_and_gitea_review_fire_review_triggers`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - State change: skip if the id is in `blocked_from_group([id], state.group, project.workspace)`; else `issue.state = state; issue.save()`, then `issue_activity.delay` and `model_activity.delay` with the same arguments `IssueViewSet.partial_update` passes (`app/views/issue/base.py`). Actor: `rule.created_by_id or project.created_by_id`.
  - `branch.created` = push payload that creates the branch (GitHub `created`; GitLab/Gitea zero `before`). Opened/reopened require `pr.state == "open"`.
  - GitLab `extract_review`: merge request action `approved` → state `approved`, `external_id = f"approval-{user_id}"`.
  - Gitea: accept `X-Gitea-Event` `pull_request_approved` / `pull_request_rejected` and review types `pull_request_review_approved` / `..._rejected`. Check these names against docs.gitea.com/usage/webhooks first and correct them if they differ.
- [ ] **Step 4:** Run `BEGIT`. Expected: PASS. Restart the Celery services.
- [ ] **Step 5:** Commit `fix: git automation rules for every trigger with task history`.

---

### Task 5: Remove the old Plane integration

**Files:**

- Delete: `db/models/integration/{base,github,slack}.py`; web `app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/integrations/`, `components/integration/`, `components/project/integration-card.tsx`, `components/ui/loader/settings/integration.tsx`, `hooks/use-integration-popup.tsx`, `services/app_installation.service.ts`, `services/integrations/{github,integration}.service.ts`; `packages/types/src/integration.ts`.
- Create: `db/migrations/0184_remove_old_integrations.py`; `apps/web/services/export-history.service.ts`.
- Modify: `db/models/__init__.py`, `db/models/integration/__init__.py`, `components/exporter/prev-exports.tsx`, `services/integrations/index.ts`, `services/project/project.service.ts` (drop the two GitHub methods), `packages/constants/src/fetch-keys.ts`, `packages/types/src/{index.ts,project/projects.ts}`.

**Interfaces — produces:** `ExportHistoryService.getExportsServicesList(workspaceSlug, cursor, perPage)`, moved unchanged from `IntegrationService`.

- [ ] **Step 1:** Move the exports call and point `prev-exports.tsx` at it.
- [ ] **Step 2:** Delete the models and exports, then `docker compose -f docker-compose-local.yml exec -T api python manage.py makemigrations db --name remove_old_integrations`. Expected: one migration deleting exactly seven models: `GithubCommentSync`, `GithubIssueSync`, `GithubRepositorySync`, `GithubRepository`, `SlackProjectSync`, `WorkspaceIntegration`, `Integration`. Stop if it touches anything else.
- [ ] **Step 3:** `python manage.py migrate db` in the same container, then `makemigrations --check --dry-run`. Expected: `No changes detected`. `BEGIT` passes.
- [ ] **Step 4:** Delete the web files. Remove only fetch keys and types that `git grep` shows unused; `IImporterService` stays (exports use it).
- [ ] **Step 5:** `FE pnpm turbo run check:types --filter=web`. Expected: success. `git grep -nE "components/integration|IntegrationService|IWorkspaceIntegration" -- apps packages` prints nothing.
- [ ] **Step 6:** Commit `chore: remove the old Plane GitHub and Slack integration (drops 7 tables)`.

---

### Task 6: Web service, helpers and translations

**Files:** Modify `apps/web/services/git.service.ts`, `packages/i18n/src/locales/*/integration.json`. Create `apps/web/components/git/{types.ts,helpers.ts,helpers.test.ts}`.

**Interfaces — produces:**

- `types.ts`: `TGitConnection`, `TGitRepository`, `TGitMapping`, `TGitRemoteRepository` (with `is_linked`), `TGitBranch`, `TGitAutomationRule`, `TGitLink`, `TGitDevelopmentPanel`; fields match `app/serializers/git.py`.
- `GitService` (move the two existing types into `types.ts`), all rejecting with `error.response.data`:
  `listConnections(slug)`, `createConnection(slug, data)`, `updateConnection(slug, id, data)`, `deleteConnection(slug, id)`, `verifyConnection(slug, id)`, `listRemoteRepositories(slug, id, page)`, `listRepositories(slug, projectId)`, `linkRepository(slug, projectId, data)`, `unlinkRepository(slug, projectId, mappingId)`, `syncRepository(slug, projectId, mappingId)`, `listBranches(slug, projectId, mappingId)`, `listRules`, `createRule`, `updateRule`, `deleteRule`, `fetchDevelopmentPanel`, `addLink(slug, projectId, workItemId, data)`, `deleteLink(slug, projectId, linkId)`, `createBranch(slug, projectId, data)`, `createPullRequest(slug, projectId, data)`.
- `helpers.ts`: `GIT_TRIGGERS` (same nine strings as Task 4), `supportsTargetBranch(trigger): boolean`, `defaultBranchName(identifier: string, title: string): string`, `gitErrorMessage(error: unknown, fallback: string): string`.
- Translation keys under `git_integration.*` in `integration.json`, replacing the old `integrations`, `github_integration` and similar blocks once `git grep` confirms no `t()` call uses them.

- [ ] **Step 1: Write failing tests:**

```ts
expect(defaultBranchName("P-125", "Fix login: 500 error!")).toBe("P-125-fix-login-500-error");
expect(defaultBranchName("P-1", "رفع خطای ورود")).toBe("P-1");
expect(defaultBranchName("P-1", "a".repeat(200)).length).toBeLessThanOrEqual(60);
expect(supportsTargetBranch("review.approved")).toBe(true);
expect(supportsTargetBranch("pipeline.failed")).toBe(false);
expect(gitErrorMessage({ error: "Invalid branch name" }, "x")).toBe("Invalid branch name");
expect(gitErrorMessage({ name: ["Required"] }, "x")).toBe("Required");
expect(gitErrorMessage(undefined, "x")).toBe("x");
```

- [ ] **Step 2:** `FE pnpm --filter=web exec vitest run components/git`. Expected: FAIL.
- [ ] **Step 3:** Implement types, helpers, service. Branch names keep ASCII letters and digits only, lowercased title, identifier as-is.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat: web git service and helpers`. Tasks 7–9 each add their own translation keys (all locales) in their commit.

---

### Task 7: Workspace settings → Git

**Files:** Create `apps/web/app/(all)/[workspaceSlug]/(settings)/settings/(workspace)/git/{page.tsx,header.tsx}`, `apps/web/components/git/connections/{connection-list,connection-form-modal,webhook-secret-modal}.tsx`. Modify `apps/web/app/routes/core.ts` (`:workspaceSlug/settings/git`), `packages/constants/src/settings/workspace.ts`, `packages/types/src/settings.ts`, `components/settings/workspace/sidebar/{item-icon,item-categories}.tsx`.

**Interfaces — consumes:** Task 6. **Produces:** workspace tab key `"git"`, `href: "/settings/git"`, admin only, in the Developer category after webhooks.

Model the page on `(workspace)/webhooks/page.tsx` (loader, empty state, `SettingsHeading`, `NotAuthorizedView`).

- [ ] **Step 1:** Route, nav item (hidden without the flag) and page listing provider, name, status, last error.
- [ ] **Step 2:** Form: provider, name, server URL, token; GitHub adds an auth type switch with app id, installation id, private key. Edit sends only changed fields and never pre-fills secrets. API errors show inline.
- [ ] **Step 3:** Show `webhook_url` and `webhook_secret` once after create and rotate, each with copy. Verify, rotate and disconnect (confirm text: repositories, links and events are deleted).
- [ ] **Step 4:** `FE pnpm turbo run check:types check:lint --filter=web`. Expected: success.
- [ ] **Step 5:** Commit `feat: git connection settings`.

---

### Task 8: Project settings → Git

**Files:** Create `apps/web/app/(all)/[workspaceSlug]/(settings)/settings/projects/[projectId]/git/{page.tsx,header.tsx}`, `apps/web/components/git/project/{repository-list,link-repository-modal,rule-list,rule-form-modal}.tsx`. Modify `app/routes/core.ts`, `packages/constants/src/settings/project.ts`, `packages/types/src/settings.ts`, `components/settings/project/sidebar/{item-icon,item-categories}.tsx`.

**Interfaces — consumes:** Task 6. **Produces:** project tab key `"git"`, `href: "/git"`, project admins only, in the Execution category.

- [ ] **Step 1:** Route, nav item (hidden without the flag), repository list with webhook status, last sync, Sync, Remove (confirm).
- [ ] **Step 2:** Link modal, shown only to workspace admins (others read "ask a workspace admin"): connection select, repository list paged with "load more" and filtered in the browser, `owner/name` text field, install-webhook checkbox. No connections: link to workspace settings. `webhook_error` in the response shows manual steps with the connection's `webhook_url` and says to rotate the secret to see one.
- [ ] **Step 3:** Rules: list with enable toggle; form with trigger, optional repository, target branch when `supportsTargetBranch`, target state from the project's states. A rule whose state no longer exists shows a warning.
- [ ] **Step 4:** `FE pnpm turbo run check:types check:lint --filter=web`. Expected: success.
- [ ] **Step 5:** Commit `feat: project git repositories and automation rules`.

---

### Task 9: Development panel and task actions

**Files:** Move `components/issues/issue-detail/development-panel.tsx` to `components/git/panel/development-panel.tsx`; create `components/git/panel/{link-row,add-link-modal,create-branch-modal,create-pull-request-modal}.tsx`. Modify `components/issues/issue-detail/main-content.tsx`, `components/issues/peek-overview/view.tsx` (both layout branches, after `IssueDetailWidgets`).

**Interfaces — consumes:** Task 6, `work_item_id` from Task 3. **Produces:** `<GitDevelopmentPanel workspaceSlug projectId issueId />`.

- [ ] **Step 1:** Load with SWR keyed by the three ids (revalidate after every action); group by kind; all labels and states translated; branch names `dir="ltr"`; copy name and `git fetch origin && git checkout <branch>`.
- [ ] **Step 2:** No repository: nothing for members, a one-line settings link for project admins. Nothing without the flag.
- [ ] **Step 3:** Actions by role: add link (member); delete manual link, create branch (name prefilled with `defaultBranchName`, base = default branch), open pull request (source from `listBranches`, title prefilled `"<identifier> <task title>"`) for project admins. Hide an action whose repository `capabilities` flag is false.
- [ ] **Step 4:** Put the panel in both peek layouts. `FE pnpm turbo run check:types check:lint --filter=web`. Expected: success.
- [ ] **Step 5:** Commit `feat: git development panel with task actions`.

---

### Task 10: Verify and document

**Files:** Modify `docs/git-integration.md`.

- [ ] **Step 1:** `BEGIT`; `FE pnpm --filter=web test`; `FE pnpm check:types`; `FE pnpm check:brand`. Expected: all pass. Report any failure with its output.
- [ ] **Step 2:** Start the frontend (`... up -d frontend-install web`) and check in the browser, in English and Persian: add a connection (a fake token is fine; errors must show), open project Git settings, open the panel on a task page and in side peek. Linked data may be seeded through the Django shell and removed afterwards.
- [ ] **Step 3:** Update the doc: remove the "no UI" limitations, list the screens, the nine triggers, the dropped tables, and a changelist with the reason in simple Persian (use the `saman-persian-dna` skill).
- [ ] **Step 4:** Commit `docs: git integration UI`.

Not verified by this plan: real GitHub, GitLab or Gitea accounts (needs credentials and a public webhook URL). Before deploying, check staging and production for rows in the seven dropped tables.
