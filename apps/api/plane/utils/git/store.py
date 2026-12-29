# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Single writers for pull request and pipeline rows.

Webhook events, the periodic sync and the create-PR view all write through
these helpers. Provider payloads often omit statistics (``None`` means
"unknown"), so a ``None`` never clears a value that is already stored.
"""

# Django imports
from django.utils import timezone

# Module imports
from plane.billing.services.entitlements import GIT_INTEGRATION_FLAG_CODE, feature_gate_rejection
from plane.db.models import GitPipeline, GitPullRequest, GitRepository

# Statistics a provider may omit; ``None`` keeps the stored value.
OPTIONAL_PR_FIELDS = (
    "additions",
    "deletions",
    "changed_files",
    "commits_count",
    "mergeable",
    "merged_at",
    "closed_at",
)
OPTIONAL_PIPELINE_FIELDS = ("started_at", "finished_at")


def git_enabled(workspace) -> bool:
    """Whether automation may run: ``has_feature``, and like the API gate, a missing flag row allows."""
    return feature_gate_rejection(workspace, GIT_INTEGRATION_FLAG_CODE) is None


def repository_dict(repository: GitRepository) -> dict:
    """Shape a stored GitRepository as the dict adapters expect."""
    return {
        "external_id": repository.external_id,
        "full_name": repository.full_name,
        "default_branch": repository.default_branch,
        "url": repository.url,
    }


def upsert_pull_request(repository, data: dict) -> GitPullRequest:
    """Create or update a pull request. The only writer of ``GitPullRequest``."""
    values = {
        "number": data.get("number") or 0,
        "title": (data.get("title") or "")[:512],
        "body": data.get("body") or "",
        "state": data.get("state") or "open",
        "is_draft": bool(data.get("is_draft")),
        "source_branch": data.get("source_branch") or "",
        "target_branch": data.get("target_branch") or "",
        "author_name": data.get("author_name") or "",
        "author_username": data.get("author_username") or "",
        "url": data.get("url") or "",
        "last_synced_at": timezone.now(),
    }
    for field in OPTIONAL_PR_FIELDS:
        value = data.get(field)
        if value is not None:
            values[field] = value
    # has_conflicts is derived from mergeable; without a mergeable answer the stored flag stays.
    if data.get("mergeable") is not None:
        values["has_conflicts"] = bool(data.get("has_conflicts"))
    external_id = str(data.get("external_id"))
    # A merged PR stays merged: a late or retried "opened" snapshot must not downgrade it.
    stored_state = (
        GitPullRequest.objects.filter(repository=repository, external_id=external_id)
        .values_list("state", flat=True)
        .first()
    )
    if stored_state == "merged":
        values["state"] = "merged"
    pr, _ = GitPullRequest.objects.update_or_create(
        repository=repository,
        external_id=external_id,
        defaults=values,
    )
    return pr


def upsert_pipeline(repository, data: dict) -> GitPipeline:
    """Create or update a pipeline. Never clears its pull request link or timestamps."""
    values = {
        "name": (data.get("name") or "")[:255],
        "status": data.get("status") or "pending",
        "sha": data.get("sha") or "",
        "ref": data.get("ref") or "",
        "url": data.get("url") or "",
    }
    if data.get("pr_number"):
        pull_request = GitPullRequest.objects.filter(repository=repository, number=data["pr_number"]).first()
        if pull_request is not None:
            values["pull_request"] = pull_request
    for field in OPTIONAL_PIPELINE_FIELDS:
        value = data.get(field)
        if value is not None:
            values[field] = value
    pipeline, _ = GitPipeline.objects.update_or_create(
        repository=repository,
        external_id=str(data.get("external_id")),
        defaults=values,
    )
    return pipeline
