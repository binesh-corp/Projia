# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Initial / incremental sync and periodic reconciliation via provider APIs.

Used for the initial backfill and for catching webhooks that were missed.
Provider HTTP calls run outside any database transaction; each page of rows is
written in its own short transaction (upserts and links are idempotent), and
the checkpoint moves last, so a worker crash re-processes safely.
"""

# Python imports
import logging
from datetime import timedelta

# Django imports
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

# Third party imports
from celery import shared_task

# Module imports
from plane.bgtasks.git_event_task import MAX_ATTEMPTS, STALE_PROCESSING, STALE_RECEIVED
from plane.db.models import (
    GitAuditLog,
    GitBranch,
    GitEvent,
    GitProjectMapping,
    GitPullRequest,
    GitRepository,
    GitSyncCheckpoint,
)
from plane.utils.git import get_provider
from plane.utils.git.base import ProviderAuthError, ProviderError, ProviderNotFound, ProviderRateLimited
from plane.utils.git.linking import link_work_items
from plane.utils.git.store import upsert_pipeline, upsert_pull_request

logger = logging.getLogger("plane.git")

SYNC_PAGE_LIMIT = 10
SWEEP_BATCH = 500


def _repository_dict(repository: GitRepository) -> dict:
    return {
        "external_id": repository.external_id,
        "full_name": repository.full_name,
        "default_branch": repository.default_branch,
        "url": repository.url,
    }


def _sync_branches(repository, provider):
    count = 0
    for page in range(1, SYNC_PAGE_LIMIT + 1):
        branches = provider.list_branches(_repository_dict(repository), page=page)
        if not branches:
            break
        with transaction.atomic():
            for branch in branches:
                branch_obj, _ = GitBranch.objects.update_or_create(
                    repository=repository,
                    name=branch["name"],
                    defaults={
                        "head_sha": branch.get("head_sha") or "",
                        "is_default": bool(branch.get("is_default")),
                        "url": branch.get("url") or "",
                    },
                )
                link_work_items(
                    workspace_id=repository.workspace_id,
                    repository=repository,
                    kind="branch",
                    external_id=branch_obj.name,
                    title=branch_obj.name,
                    url=branch_obj.url,
                    state="open",
                    texts=[branch_obj.name],
                    branch_name=branch_obj.name,
                )
                count += 1
        if len(branches) < 100:
            break
    return count


def _sync_pull_requests(repository, provider):
    count = 0
    for state in ("open", "closed", "merged"):
        for page in range(1, SYNC_PAGE_LIMIT + 1):
            pulls = provider.list_pull_requests(_repository_dict(repository), state=state, page=page)
            if not pulls:
                break
            with transaction.atomic():
                for data in pulls:
                    existing = GitPullRequest.objects.filter(
                        repository=repository, external_id=str(data.get("external_id"))
                    ).first()
                    # Old webhook or sync data must not overwrite a newer authoritative state.
                    if (
                        existing
                        and existing.last_synced_at
                        and existing.last_synced_at > timezone.now() - timedelta(seconds=1)
                    ):
                        continue
                    pr = upsert_pull_request(repository, data)
                    link_work_items(
                        workspace_id=repository.workspace_id,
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
                    count += 1
            if len(pulls) < 50:
                break
    return count


def _sync_pipelines(repository, provider):
    if not provider.supports("pipelines"):
        return 0
    try:
        pipelines = provider.list_pipelines(_repository_dict(repository), page=1, per_page=20)
    except ProviderError as exc:
        # 401 means the token itself is dead and must reach the connection. A 403 only means this
        # token cannot read pipelines (no Actions permission, CI disabled); branches and PRs still work.
        if isinstance(exc, ProviderAuthError) and exc.status_code == 401:
            raise
        logger.info("git pipeline sync skipped: %s", exc)
        return 0
    count = 0
    with transaction.atomic():
        for data in pipelines:
            pipeline = upsert_pipeline(repository, data)
            link_work_items(
                workspace_id=repository.workspace_id,
                repository=repository,
                kind="pipeline",
                external_id=pipeline.external_id,
                title=pipeline.name,
                url=pipeline.url,
                state=pipeline.status,
                texts=[pipeline.name, pipeline.ref],
                branch_name=pipeline.ref,
            )
            count += 1
    return count


def _mark_connection_error(connection, message: str) -> None:
    """Surface a rejected token on the connection instead of failing silently."""
    connection.status = "error"
    connection.last_error = (message or "Provider rejected the credentials")[:2000]
    connection.save(update_fields=["status", "last_error", "updated_at"])


def run_repository_sync(repository: GitRepository) -> dict:
    provider = get_provider(repository.connection)
    checkpoint, _ = GitSyncCheckpoint.objects.get_or_create(repository=repository, key="full_sync")
    stats = {"branches": 0, "pull_requests": 0, "pipelines": 0}

    stats["branches"] = _sync_branches(repository, provider)
    stats["pull_requests"] = _sync_pull_requests(repository, provider)
    stats["pipelines"] = _sync_pipelines(repository, provider)

    with transaction.atomic():
        now = timezone.now()
        checkpoint.cursor = now.isoformat()
        checkpoint.last_synced_at = now
        checkpoint.metadata = stats
        checkpoint.save(update_fields=["cursor", "last_synced_at", "metadata", "updated_at"])
        repository.last_synced_at = now
        repository.capabilities = provider.capabilities
        repository.save(update_fields=["last_synced_at", "capabilities", "updated_at"])
        connection = repository.connection
        if connection.status == "error":
            # A successful sync proves the credentials work again.
            connection.status = "active"
            connection.last_error = ""
            connection.save(update_fields=["status", "last_error", "updated_at"])
    return stats


@shared_task(bind=True, max_retries=3)
def sync_git_repository(self, repository_id: str):
    repository = GitRepository.objects.select_related("connection").filter(id=repository_id).first()
    if repository is None:
        return
    try:
        return run_repository_sync(repository)
    except ProviderAuthError as exc:
        # Retrying cannot fix a revoked or expired token; the connection shows the error instead.
        logger.warning("git sync auth failed for %s: %s", repository.full_name, exc)
        _mark_connection_error(repository.connection, str(exc))
        return None
    except ProviderRateLimited as exc:
        raise self.retry(exc=exc, countdown=exc.retry_after or 60)
    except (ProviderError, ProviderNotFound) as exc:
        logger.warning("git sync failed for %s: %s", repository.full_name, exc)
        raise self.retry(exc=exc, countdown=120)


@shared_task
def reconcile_git_repositories():
    """Periodic job (cron) that marks stale repositories; a missed webhook is recovered on next sync.

    Silent-event detection: repositories whose last_synced_at is older than the
    interval are queued again. The interval is 30 minutes of event silence per
    repository, checked by the existing Celery beat configuration.
    """
    cutoff = timezone.now() - timedelta(minutes=30)
    queued = 0
    queryset = GitProjectMapping.objects.filter(is_active=True).values_list("repository_id", flat=True).distinct()
    for repository in GitRepository.objects.filter(id__in=list(queryset), connection__status="active"):
        if repository.last_synced_at and repository.last_synced_at > cutoff:
            continue
        try:
            sync_git_repository.delay(str(repository.id))
            queued += 1
        except Exception as exc:  # noqa: BLE001
            logger.warning("could not queue reconciliation for %s: %s", repository.full_name, exc)
    return queued


@shared_task
def retry_stale_git_events() -> int:
    """Periodic sweep that re-enqueues events nobody is working on.

    - ``received`` older than STALE_RECEIVED: the enqueue was lost.
    - ``processing`` older than STALE_PROCESSING: the worker died. At MAX_ATTEMPTS it becomes ``dead``.
    - ``failed`` whose retry time has passed.

    Every re-enqueued row is set back to ``received``; the claim in handle_git_event
    makes a duplicate enqueue harmless. Returns the number enqueued.
    """
    from plane.bgtasks.git_event_task import enqueue_git_event

    now = timezone.now()
    candidate_ids = list(_stale_events(now).values_list("id", flat=True)[:SWEEP_BATCH])
    enqueued = 0
    for event_id in candidate_ids:
        # Each row is re-checked in its own UPDATE, so a row claimed or finished since the
        # SELECT is left alone and is never reset or enqueued a second time.
        if _sweep_one(event_id, now):
            enqueue_git_event(event_id)
            enqueued += 1
    return enqueued


def _stale_events(now):
    return GitEvent.objects.filter(
        Q(status="received", updated_at__lt=now - STALE_RECEIVED)
        | Q(status="processing", updated_at__lt=now - STALE_PROCESSING)
        | Q(status="failed", next_retry_at__lte=now)
    )


def _sweep_one(event_id, now) -> bool:
    """Dead-letter or requeue one still-stale row. Returns True only when this call requeued it."""
    dead = _stale_events(now).filter(pk=event_id, status="processing", attempts__gte=MAX_ATTEMPTS).update(
        status="dead",
        error="Processing stalled after the maximum number of attempts",
        processed_at=now,
        next_retry_at=None,
        updated_at=now,
    )
    if dead:
        event = GitEvent.objects.get(pk=event_id)
        GitAuditLog.objects.create(
            workspace_id=event.workspace_id,
            connection_id=event.connection_id,
            action="event.dead",
            target_type="git_event",
            target_id=str(event.id),
            metadata={"error": event.error[:500]},
        )
        return False
    requeued = (
        _stale_events(now)
        .filter(pk=event_id)
        .exclude(status="processing", attempts__gte=MAX_ATTEMPTS)
        .update(status="received", next_retry_at=None, updated_at=now)
    )
    return bool(requeued)
