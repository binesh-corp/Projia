# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Webhook event processing for the git integration.

``process_git_event`` is the worker entry point. The HTTP webhook view only
records the durable ``GitEvent`` row and enqueues this task; that keeps the
response fast and makes delivery idempotent and replayable.

Retries use exponential backoff with jitter and stop at ``MAX_ATTEMPTS``, after
which the event is marked ``dead`` and can be replayed manually.
"""

# Python imports
import logging
import random
from datetime import timedelta

# Django imports
from django.db import transaction
from django.utils import timezone

# Third party imports
from celery import shared_task

# Module imports
from plane.db.models import (
    GitAuditLog,
    GitAutomationRule,
    GitBranch,
    GitCommit,
    GitEvent,
    GitPipeline,
    GitProjectMapping,
    GitPullRequest,
    GitReview,
    GitWorkItemLink,
    Issue,
    State,
)
from plane.utils.git import get_provider
from plane.utils.git.base import ProviderRateLimited
from plane.utils.git.linking import link_work_items

logger = logging.getLogger("plane.git")

MAX_ATTEMPTS = 5
BASE_RETRY_SECONDS = 30


def backoff_seconds(attempt: int) -> int:
    delay = BASE_RETRY_SECONDS * (2 ** max(attempt - 1, 0))
    return min(delay, 3600) + random.randint(0, 5)


def _mapped_repository(event: GitEvent):
    if event.repository_id:
        mapping = GitProjectMapping.objects.filter(
            repository_id=event.repository_id, is_active=True, project__deleted_at__isnull=True
        ).first()
        if mapping:
            return event.repository
        return None
    from plane.db.models import GitRepository

    repository = GitRepository.objects.filter(
        connection_id=event.connection_id, external_id=event.repo_external_id
    ).first()
    if (
        repository
        and GitProjectMapping.objects.filter(
            repository=repository, is_active=True, project__deleted_at__isnull=True
        ).exists()
    ):
        event.repository = repository
        return repository
    return None


def _audit(event: GitEvent, action: str, target_type: str = "", target_id: str = "", metadata: dict = None):
    GitAuditLog.objects.create(
        workspace_id=event.workspace_id,
        connection_id=event.connection_id,
        action=action,
        target_type=target_type,
        target_id=str(target_id or ""),
        metadata=metadata or {},
    )


def _upsert_pull_request(repository, provider, data: dict) -> GitPullRequest:
    defaults = {
        "number": data.get("number") or 0,
        "title": data.get("title") or "",
        "body": data.get("body") or "",
        "state": data.get("state") or "open",
        "is_draft": bool(data.get("is_draft")),
        "source_branch": data.get("source_branch") or "",
        "target_branch": data.get("target_branch") or "",
        "author_name": data.get("author_name") or "",
        "author_username": data.get("author_username") or "",
        "url": data.get("url") or "",
        "additions": data.get("additions"),
        "deletions": data.get("deletions"),
        "changed_files": data.get("changed_files"),
        "commits_count": data.get("commits_count"),
        "mergeable": data.get("mergeable"),
        "has_conflicts": bool(data.get("has_conflicts")),
        "merged_at": data.get("merged_at"),
        "closed_at": data.get("closed_at"),
        "last_synced_at": timezone.now(),
    }
    pr, _ = GitPullRequest.objects.update_or_create(
        repository=repository,
        external_id=str(data.get("external_id")),
        defaults=defaults,
    )
    return pr


def _link_pull_request(event: GitEvent, repository, pr: GitPullRequest):
    return link_work_items(
        workspace_id=event.workspace_id,
        repository=repository,
        kind="pull_request",
        external_id=pr.external_id,
        title=pr.title,
        url=pr.url,
        state=pr.state,
        texts=[pr.title, pr.body, pr.source_branch],
        branch_name=pr.source_branch,
        target_branch=pr.target_branch,
        metadata={"number": pr.number, "is_draft": pr.is_draft},
    )


def _upsert_pipeline(event: GitEvent, repository, provider, data: dict) -> GitPipeline:
    pull_request = None
    if data.get("pr_number"):
        pull_request = GitPullRequest.objects.filter(repository=repository, number=data["pr_number"]).first()
    pipeline, _ = GitPipeline.objects.update_or_create(
        repository=repository,
        external_id=str(data.get("external_id")),
        defaults={
            "pull_request": pull_request,
            "name": data.get("name") or "",
            "status": data.get("status") or "pending",
            "sha": data.get("sha") or "",
            "ref": data.get("ref") or "",
            "url": data.get("url") or "",
            "started_at": data.get("started_at"),
            "finished_at": data.get("finished_at"),
        },
    )
    return pipeline


def _link_pipeline(event: GitEvent, repository, pipeline: GitPipeline):
    if pipeline.pull_request_id:
        linked_items = GitWorkItemLink.objects.filter(
            repository=repository, kind="pull_request", external_id=pipeline.pull_request.external_id
        ).values_list("work_item_id", flat=True)
        work_items = Issue.objects.filter(id__in=list(linked_items), deleted_at__isnull=True)
        links = []
        for work_item in work_items:
            link, _ = GitWorkItemLink.objects.update_or_create(
                work_item=work_item,
                repository=repository,
                kind="pipeline",
                external_id=pipeline.external_id,
                defaults={
                    "workspace_id": event.workspace_id,
                    "project_id": work_item.project_id,
                    "title": pipeline.name,
                    "url": pipeline.url,
                    "state": pipeline.status,
                    "branch_name": pipeline.ref,
                    "source": "auto",
                },
            )
            links.append(link)
        return links
    return link_work_items(
        workspace_id=event.workspace_id,
        repository=repository,
        kind="pipeline",
        external_id=pipeline.external_id,
        title=pipeline.name,
        url=pipeline.url,
        state=pipeline.status,
        texts=[pipeline.name, pipeline.ref],
        branch_name=pipeline.ref,
    )


def _link_review(event: GitEvent, repository, pr: GitPullRequest, review: GitReview):
    work_items = Issue.objects.filter(
        id__in=GitWorkItemLink.objects.filter(
            repository=repository, kind="pull_request", external_id=pr.external_id
        ).values_list("work_item_id", flat=True),
        deleted_at__isnull=True,
    )
    links = []
    for work_item in work_items:
        link, _ = GitWorkItemLink.objects.update_or_create(
            work_item=work_item,
            repository=repository,
            kind="review",
            external_id=f"{pr.external_id}:{review.external_id}",
            defaults={
                "workspace_id": event.workspace_id,
                "project_id": work_item.project_id,
                "title": f"{review.reviewer_name or review.reviewer_username}: {review.state}",
                "url": review.url,
                "state": review.state,
                "branch_name": pr.source_branch,
                "target_branch": pr.target_branch,
                "source": "auto",
            },
        )
        links.append(link)
    return links


def _handle_push(event: GitEvent, repository, provider, payload: dict):
    data = provider.extract_push(payload)
    if not data:
        return []
    branch_name = data.get("branch") or ""
    if branch_name:
        if data.get("deleted"):
            GitBranch.objects.filter(repository=repository, name=branch_name).delete()
            GitWorkItemLink.objects.filter(repository=repository, kind="branch", external_id=branch_name).update(
                state="deleted"
            )
        else:
            GitBranch.objects.update_or_create(
                repository=repository,
                name=branch_name,
                defaults={
                    "head_sha": data.get("after") or "",
                    "is_default": branch_name == repository.default_branch,
                    "url": f"{repository.url}/tree/{branch_name}" if repository.url else "",
                },
            )
    links = []
    if branch_name and not data.get("deleted"):
        links.extend(
            link_work_items(
                workspace_id=event.workspace_id,
                repository=repository,
                kind="branch",
                external_id=branch_name,
                title=branch_name,
                url=f"{repository.url}/tree/{branch_name}" if repository.url else "",
                state="open",
                texts=[branch_name],
                branch_name=branch_name,
                metadata={"head_sha": data.get("after") or ""},
            )
        )
    for commit in (data.get("commits") or [])[:50]:
        sha = commit.get("sha") or ""
        if not sha:
            continue
        GitCommit.objects.update_or_create(
            repository=repository,
            sha=sha,
            defaults={
                "message": commit.get("message") or "",
                "title": commit.get("title") or "",
                "author_name": commit.get("author_name") or "",
                "author_email": commit.get("author_email") or "",
                "url": commit.get("url") or "",
                "committed_at": commit.get("committed_at"),
            },
        )
        links.extend(
            link_work_items(
                workspace_id=event.workspace_id,
                repository=repository,
                kind="commit",
                external_id=sha,
                title=commit.get("title") or "",
                url=commit.get("url") or "",
                state="committed",
                texts=[commit.get("title") or "", commit.get("message") or "", branch_name],
                branch_name=branch_name,
                metadata={"author_name": commit.get("author_name") or ""},
            )
        )
    return links


def _handle_pull_request(event: GitEvent, repository, provider, payload: dict):
    data = provider.extract_pull_request(payload)
    if data and data.get("number"):
        # Fetch the authoritative object; skip only when the API says it is gone.
        try:
            fetched = provider.get_pull_request(repository, data["number"])
            if fetched.get("external_id"):
                data = fetched
        except Exception as exc:  # noqa: BLE001 - payload data is a valid fallback
            logger.info("git PR fetch failed, using webhook payload: %s", exc)
    if not data:
        return []
    pr = _upsert_pull_request(repository, provider, data)
    return _link_pull_request(event, repository, pr)


def _handle_review(event: GitEvent, repository, provider, payload: dict):
    data = provider.extract_review(payload)
    if not data or not data.get("pr_number"):
        return []
    pr = GitPullRequest.objects.filter(repository=repository, number=data["pr_number"]).first()
    if pr is None:
        return []
    review, _ = GitReview.objects.update_or_create(
        pull_request=pr,
        external_id=str(data.get("external_id")),
        defaults={
            "reviewer_name": data.get("reviewer_name") or "",
            "reviewer_username": data.get("reviewer_username") or "",
            "state": data.get("state") or "commented",
            "body": data.get("body") or "",
            "url": data.get("url") or "",
            "submitted_at": data.get("submitted_at"),
        },
    )
    return _link_review(event, repository, pr, review)


def _handle_pipeline(event: GitEvent, repository, provider, payload: dict):
    data = provider.extract_pipeline(payload)
    if not data:
        return []
    pipeline = _upsert_pipeline(event, repository, provider, data)
    return _link_pipeline(event, repository, pipeline)


def _rule_matches(rule: GitAutomationRule, event: GitEvent, link: GitWorkItemLink) -> bool:
    trigger = rule.trigger or ""
    if trigger.endswith(".*"):
        if not event.event_type.startswith(trigger[:-1]):
            return False
    elif trigger != event.event_type:
        return False
    conditions = rule.conditions or {}
    if conditions.get("target_branch") and link.target_branch != conditions["target_branch"]:
        return False
    if conditions.get("source_branch") and link.branch_name != conditions["source_branch"]:
        return False
    return True


def _apply_automation_rules(event: GitEvent, links):
    """Run opt-in rules. Default is disabled; each change is audited."""
    if not links:
        return
    seen = set()
    for link in links:
        if link.kind != "pull_request":
            continue
        rules = GitAutomationRule.objects.filter(
            project_id=link.project_id,
            is_enabled=True,
            action_type="set_state",
        ).select_related("repository")
        for rule in rules:
            if rule.repository_id and rule.repository_id != link.repository_id:
                continue
            if not _rule_matches(rule, event, link):
                continue
            key = (rule.id, link.work_item_id)
            if key in seen:
                continue
            seen.add(key)
            state_id = (rule.action_config or {}).get("state_id")
            if not state_id:
                continue
            state = State.objects.filter(
                id=state_id, project_id=link.project_id, workspace_id=event.workspace_id
            ).first()
            if state is None:
                continue
            work_item = Issue.objects.filter(id=link.work_item_id, deleted_at__isnull=True).first()
            if work_item is None or work_item.state_id == state.id:
                continue
            old_state_id = work_item.state_id
            with transaction.atomic():
                Issue.objects.filter(id=work_item.id).update(state=state, updated_at=timezone.now())
                _audit(
                    event,
                    "automation.set_state",
                    target_type="work_item",
                    target_id=work_item.id,
                    metadata={
                        "rule_id": str(rule.id),
                        "from_state_id": str(old_state_id) if old_state_id else None,
                        "to_state_id": str(state.id),
                    },
                )


def handle_git_event(event: GitEvent) -> float | None:
    """Process one inbox row. Returns the retry delay in seconds, or None when done."""
    if event.status in ("processed", "skipped", "dead"):
        return None

    event.status = "processing"
    event.attempts = (event.attempts or 0) + 1
    event.error = ""
    event.save(update_fields=["status", "attempts", "error", "updated_at"])

    try:
        repository = _mapped_repository(event)
        if repository is None:
            event.status = "skipped"
            event.error = "Repository is not mapped to any active project"
            event.processed_at = timezone.now()
            event.save(update_fields=["status", "error", "processed_at", "updated_at"])
            return None

        provider = get_provider(event.connection)
        payload = event.payload if isinstance(event.payload, dict) else {}
        event_type = event.event_type or ""

        if event_type == "push":
            links = _handle_push(event, repository, provider, payload)
        elif event_type.startswith("pull_request.") and event_type != "pull_request.review_submitted":
            links = _handle_pull_request(event, repository, provider, payload)
        elif event_type == "pull_request.review_submitted":
            links = _handle_review(event, repository, provider, payload)
        elif event_type == "pipeline.completed":
            links = _handle_pipeline(event, repository, provider, payload)
        else:
            links = []
            event.status = "skipped"
            event.error = f"Event type {event_type} is not handled"
            event.processed_at = timezone.now()
            event.save(update_fields=["status", "error", "processed_at", "updated_at"])
            return None

        _apply_automation_rules(event, links)
        event.status = "processed"
        event.processed_at = timezone.now()
        event.next_retry_at = None
        event.save(update_fields=["status", "processed_at", "next_retry_at", "updated_at"])
        return None

    except ProviderRateLimited as exc:
        return _fail(event, str(exc), exc.retry_after)
    except Exception as exc:  # noqa: BLE001 - every failure must reach the dead state
        logger.exception("git event %s failed", event.id)
        return _fail(event, str(exc))


def _fail(event: GitEvent, error: str, retry_after: int | None = None) -> float | None:
    if event.attempts >= MAX_ATTEMPTS:
        event.status = "dead"
        event.error = error[:2000]
        event.processed_at = timezone.now()
        event.next_retry_at = None
        event.save(update_fields=["status", "error", "processed_at", "next_retry_at", "updated_at"])
        _audit(event, "event.dead", target_type="git_event", target_id=event.id, metadata={"error": error[:500]})
        return None
    delay = retry_after if retry_after else backoff_seconds(event.attempts)
    event.status = "failed"
    event.error = error[:2000]
    event.next_retry_at = timezone.now() + timedelta(seconds=delay)
    event.save(update_fields=["status", "error", "next_retry_at", "updated_at"])
    return float(delay)


@shared_task(bind=True, max_retries=MAX_ATTEMPTS)
def process_git_event(self, event_id: str):
    event = GitEvent.objects.select_related("connection", "repository").filter(id=event_id).first()
    if event is None:
        return
    delay = handle_git_event(event)
    if delay is not None:
        process_git_event.apply_async((str(event.id),), countdown=int(delay))


def enqueue_git_event(event_id) -> None:
    """Best-effort enqueue; the durable row remains for a later sweep if the broker is down."""
    try:
        process_git_event.delay(str(event_id))
    except Exception as exc:  # noqa: BLE001
        logger.warning("could not enqueue git event %s: %s", event_id, exc)


@shared_task
def replay_failed_git_events(workspace_id: str | None = None):
    """Re-enqueue failed events whose backoff has elapsed (cron-friendly)."""
    from django.db.models import Q

    queryset = GitEvent.objects.filter(status="failed").filter(
        Q(next_retry_at__isnull=True) | Q(next_retry_at__lte=timezone.now())
    )
    if workspace_id:
        queryset = queryset.filter(workspace_id=workspace_id)
    count = 0
    for event_id in queryset.values_list("id", flat=True)[:500]:
        enqueue_git_event(event_id)
        count += 1
    return count
