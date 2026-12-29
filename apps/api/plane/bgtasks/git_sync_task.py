# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Initial / incremental sync and periodic reconciliation via provider APIs.

Used for the initial backfill and for catching webhooks that were missed.
The checkpoint moves only after the data it covers was committed, so a worker
crash re-processes safely (upserts and links are idempotent).
"""

# Python imports
import logging
from datetime import timedelta

# Django imports
from django.db import transaction
from django.utils import timezone

# Third party imports
from celery import shared_task

# Module imports
from plane.db.models import (
    GitBranch,
    GitEvent,
    GitPipeline,
    GitProjectMapping,
    GitPullRequest,
    GitRepository,
    GitSyncCheckpoint,
)
from plane.utils.git import get_provider
from plane.utils.git.base import ProviderError, ProviderNotFound, ProviderRateLimited
from plane.utils.git.linking import link_work_items

logger = logging.getLogger("plane.git")

SYNC_PAGE_LIMIT = 10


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
                values = {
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
                    repository=repository, external_id=str(data.get("external_id")), defaults=values
                )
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
        logger.info("git pipeline sync skipped: %s", exc)
        return 0
    count = 0
    for data in pipelines:
        pr = None
        sha = data.get("sha") or ""
        pipeline, _ = GitPipeline.objects.update_or_create(
            repository=repository,
            external_id=str(data.get("external_id")),
            defaults={
                "pull_request": pr,
                "name": data.get("name") or "",
                "status": data.get("status") or "pending",
                "sha": sha,
                "ref": data.get("ref") or "",
                "url": data.get("url") or "",
                "started_at": data.get("started_at"),
                "finished_at": data.get("finished_at"),
            },
        )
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


def run_repository_sync(repository: GitRepository) -> dict:
    provider = get_provider(repository.connection)
    checkpoint, _ = GitSyncCheckpoint.objects.get_or_create(repository=repository, key="full_sync")
    stats = {"branches": 0, "pull_requests": 0, "pipelines": 0}

    with transaction.atomic():
        stats["branches"] = _sync_branches(repository, provider)
        stats["pull_requests"] = _sync_pull_requests(repository, provider)
        stats["pipelines"] = _sync_pipelines(repository, provider)
        now = timezone.now()
        checkpoint.cursor = now.isoformat()
        checkpoint.last_synced_at = now
        checkpoint.metadata = stats
        checkpoint.save(update_fields=["cursor", "last_synced_at", "metadata", "updated_at"])
        repository.last_synced_at = now
        repository.capabilities = provider.capabilities
        repository.save(update_fields=["last_synced_at", "capabilities", "updated_at"])
    return stats


@shared_task(bind=True, max_retries=3)
def sync_git_repository(self, repository_id: str):
    repository = GitRepository.objects.select_related("connection").filter(id=repository_id).first()
    if repository is None:
        return
    try:
        return run_repository_sync(repository)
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
def retry_stale_git_events():
    """Re-enqueue failed events whose next_retry_at has passed; used by the periodic sweep."""
    from plane.bgtasks.git_event_task import enqueue_git_event

    due = GitEvent.objects.filter(status="failed", next_retry_at__lte=timezone.now()).values_list("id", flat=True)[:500]
    count = 0
    for event_id in due:
        enqueue_git_event(event_id)
        count += 1
    return count
