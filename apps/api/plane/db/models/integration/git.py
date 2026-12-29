# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Git integration models: connections, repositories, synced objects and work-item links.

All credentials are stored encrypted with the instance SECRET_KEY through the
same helpers that protect instance configuration. Raw tokens never leave the
model methods.
"""

# Python imports
import secrets

# Django imports
from django.db import models
from django.db.models import Q
from django.utils import timezone

# Module imports
from plane.db.models.base import BaseModel
from plane.db.models.project import ProjectBaseModel
from plane.license.utils.encryption import decrypt_data, encrypt_data

GIT_PROVIDER_GITHUB = "github"
GIT_PROVIDER_GITLAB = "gitlab"
GIT_PROVIDER_GITEA = "gitea"
GIT_PROVIDER_CHOICES = (
    (GIT_PROVIDER_GITHUB, "GitHub"),
    (GIT_PROVIDER_GITLAB, "GitLab"),
    (GIT_PROVIDER_GITEA, "Gitea"),
)

GIT_AUTH_TOKEN = "token"
GIT_AUTH_OAUTH = "oauth"
GIT_AUTH_GITHUB_APP = "github_app"
GIT_AUTH_TYPE_CHOICES = (
    (GIT_AUTH_TOKEN, "Access token"),
    (GIT_AUTH_OAUTH, "OAuth"),
    (GIT_AUTH_GITHUB_APP, "GitHub App"),
)

GIT_STATUS_ACTIVE = "active"
GIT_STATUS_ERROR = "error"
GIT_STATUS_REVOKED = "revoked"
GIT_STATUS_CHOICES = (
    (GIT_STATUS_ACTIVE, "Active"),
    (GIT_STATUS_ERROR, "Error"),
    (GIT_STATUS_REVOKED, "Revoked"),
)

GIT_EVENT_RECEIVED = "received"
GIT_EVENT_PROCESSING = "processing"
GIT_EVENT_PROCESSED = "processed"
GIT_EVENT_FAILED = "failed"
GIT_EVENT_DEAD = "dead"
GIT_EVENT_SKIPPED = "skipped"
GIT_EVENT_STATUS_CHOICES = (
    (GIT_EVENT_RECEIVED, "Received"),
    (GIT_EVENT_PROCESSING, "Processing"),
    (GIT_EVENT_PROCESSED, "Processed"),
    (GIT_EVENT_FAILED, "Failed"),
    (GIT_EVENT_DEAD, "Dead"),
    (GIT_EVENT_SKIPPED, "Skipped"),
)

GIT_LINK_BRANCH = "branch"
GIT_LINK_COMMIT = "commit"
GIT_LINK_PULL_REQUEST = "pull_request"
GIT_LINK_REVIEW = "review"
GIT_LINK_PIPELINE = "pipeline"
GIT_LINK_KIND_CHOICES = (
    (GIT_LINK_BRANCH, "Branch"),
    (GIT_LINK_COMMIT, "Commit"),
    (GIT_LINK_PULL_REQUEST, "Pull request"),
    (GIT_LINK_REVIEW, "Review"),
    (GIT_LINK_PIPELINE, "Pipeline"),
)

GIT_LINK_SOURCE_AUTO = "auto"
GIT_LINK_SOURCE_MANUAL = "manual"
GIT_LINK_SOURCE_CHOICES = (
    (GIT_LINK_SOURCE_AUTO, "Automatic"),
    (GIT_LINK_SOURCE_MANUAL, "Manual"),
)

GIT_PR_STATE_OPEN = "open"
GIT_PR_STATE_CLOSED = "closed"
GIT_PR_STATE_MERGED = "merged"
GIT_PR_STATE_CHOICES = (
    (GIT_PR_STATE_OPEN, "Open"),
    (GIT_PR_STATE_CLOSED, "Closed"),
    (GIT_PR_STATE_MERGED, "Merged"),
)

GIT_PIPELINE_STATUS_CHOICES = (
    ("pending", "Pending"),
    ("running", "Running"),
    ("success", "Success"),
    ("failed", "Failed"),
    ("canceled", "Canceled"),
    ("skipped", "Skipped"),
)


# Encoded branch names and self-hosted paths do not fit the URLField default of 200.
URL_MAX_LENGTH = 2000


def generate_webhook_secret() -> str:
    return secrets.token_hex(32)


class GitConnection(BaseModel):
    """A provider account connected to a workspace (GitHub, GitLab or Gitea)."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_connections")
    provider = models.CharField(max_length=16, choices=GIT_PROVIDER_CHOICES, db_index=True)
    name = models.CharField(max_length=255)
    # Empty means the provider default host (github.com, gitlab.com, ...).
    base_url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    auth_type = models.CharField(max_length=16, choices=GIT_AUTH_TYPE_CHOICES, default=GIT_AUTH_TOKEN)
    access_token = models.TextField(blank=True, default="")
    refresh_token = models.TextField(blank=True, default="")
    token_expires_at = models.DateTimeField(null=True, blank=True)
    app_id = models.CharField(max_length=64, blank=True, default="")
    app_private_key = models.TextField(blank=True, default="")
    installation_id = models.CharField(max_length=64, blank=True, default="")
    webhook_secret = models.TextField(blank=True, default="")
    status = models.CharField(max_length=16, choices=GIT_STATUS_CHOICES, default=GIT_STATUS_ACTIVE, db_index=True)
    last_error = models.TextField(blank=True, default="")
    last_verified_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_connections"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["workspace", "provider", "base_url", "name"],
                condition=Q(deleted_at__isnull=True),
                name="git_connection_unique_name_per_workspace",
            )
        ]
        indexes = [models.Index(fields=["workspace", "provider"], name="git_conn_ws_provider_idx")]

    def __str__(self):
        return f"{self.workspace_id}:{self.provider}:{self.name}"

    def set_access_token(self, raw: str) -> None:
        self.access_token = encrypt_data(raw) if raw else ""

    def get_access_token(self) -> str:
        return decrypt_data(self.access_token)

    def set_refresh_token(self, raw: str) -> None:
        self.refresh_token = encrypt_data(raw) if raw else ""

    def get_refresh_token(self) -> str:
        return decrypt_data(self.refresh_token)

    def set_app_private_key(self, raw: str) -> None:
        self.app_private_key = encrypt_data(raw) if raw else ""

    def get_app_private_key(self) -> str:
        return decrypt_data(self.app_private_key)

    def set_webhook_secret(self, raw: str) -> None:
        self.webhook_secret = encrypt_data(raw) if raw else ""

    def get_webhook_secret(self) -> str:
        return decrypt_data(self.webhook_secret)

    @property
    def token_expired(self) -> bool:
        return bool(self.token_expires_at and self.token_expires_at <= timezone.now())


class GitRepository(BaseModel):
    """A remote repository discovered on a connection."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_repositories")
    connection = models.ForeignKey(GitConnection, on_delete=models.CASCADE, related_name="repositories")
    external_id = models.CharField(max_length=64)
    name = models.CharField(max_length=255)
    full_name = models.CharField(max_length=512)
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    clone_url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    default_branch = models.CharField(max_length=255, blank=True, default="")
    is_private = models.BooleanField(default=True)
    webhook_id = models.CharField(max_length=64, blank=True, default="")
    capabilities = models.JSONField(default=dict)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_repositories"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(fields=["connection", "external_id"], name="git_repository_unique_external_id")
        ]
        indexes = [models.Index(fields=["workspace", "full_name"], name="git_repo_ws_fullname_idx")]

    def __str__(self):
        return self.full_name


class GitProjectMapping(ProjectBaseModel):
    """Maps a repository to a project. A repository may feed several projects."""

    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="project_mappings")
    is_active = models.BooleanField(default=True)
    settings = models.JSONField(default=dict)

    class Meta:
        db_table = "git_project_mappings"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["project", "repository"],
                condition=Q(deleted_at__isnull=True),
                name="git_project_mapping_unique",
            )
        ]
        indexes = [models.Index(fields=["project", "is_active"], name="git_mapping_project_idx")]

    def __str__(self):
        return f"{self.project_id}:{self.repository_id}"


class GitWebhook(BaseModel):
    """A webhook installed on the provider for a repository (or connection-wide)."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_webhooks")
    connection = models.ForeignKey(GitConnection, on_delete=models.CASCADE, related_name="webhooks")
    repository = models.ForeignKey(
        GitRepository, on_delete=models.CASCADE, null=True, blank=True, related_name="webhooks"
    )
    external_id = models.CharField(max_length=64, blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH)
    events = models.JSONField(default=list)
    is_active = models.BooleanField(default=True)
    last_delivery_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_webhooks"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["connection", "is_active"], name="git_webhook_conn_active_idx")]

    def __str__(self):
        return self.url


class GitEvent(BaseModel):
    """Durable inbox row for every accepted webhook delivery (idempotent)."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_events")
    connection = models.ForeignKey(GitConnection, on_delete=models.CASCADE, related_name="events")
    repository = models.ForeignKey(
        GitRepository, on_delete=models.SET_NULL, null=True, blank=True, related_name="events"
    )
    provider = models.CharField(max_length=16)
    delivery_id = models.CharField(max_length=255)
    repo_external_id = models.CharField(max_length=64, blank=True, default="")
    repo_full_name = models.CharField(max_length=512, blank=True, default="")
    event_type = models.CharField(max_length=100, blank=True, default="")
    action = models.CharField(max_length=100, blank=True, default="")
    payload = models.JSONField(default=dict)
    status = models.CharField(
        max_length=16, choices=GIT_EVENT_STATUS_CHOICES, default=GIT_EVENT_RECEIVED, db_index=True
    )
    attempts = models.PositiveSmallIntegerField(default=0)
    error = models.TextField(blank=True, default="")
    received_at = models.DateTimeField(default=timezone.now)
    processed_at = models.DateTimeField(null=True, blank=True)
    next_retry_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "git_events"
        ordering = ("-received_at",)
        constraints = [
            models.UniqueConstraint(fields=["connection", "delivery_id"], name="git_event_unique_delivery"),
        ]
        indexes = [
            models.Index(fields=["status", "next_retry_at"], name="git_event_status_retry_idx"),
            models.Index(fields=["workspace", "-received_at"], name="git_event_ws_received_idx"),
        ]


class GitBranch(BaseModel):
    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="branches")
    name = models.CharField(max_length=255)
    head_sha = models.CharField(max_length=64, blank=True, default="")
    is_default = models.BooleanField(default=False)
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_branches"
        ordering = ("-updated_at",)
        constraints = [models.UniqueConstraint(fields=["repository", "name"], name="git_branch_unique_name")]

    def __str__(self):
        return f"{self.repository_id}:{self.name}"


class GitCommit(BaseModel):
    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="commits")
    sha = models.CharField(max_length=64)
    message = models.TextField(blank=True, default="")
    title = models.CharField(max_length=512, blank=True, default="")
    author_name = models.CharField(max_length=255, blank=True, default="")
    author_email = models.EmailField(blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    committed_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_commits"
        ordering = ("-committed_at",)
        constraints = [models.UniqueConstraint(fields=["repository", "sha"], name="git_commit_unique_sha")]
        indexes = [models.Index(fields=["repository", "-committed_at"], name="git_commit_repo_date_idx")]

    def __str__(self):
        return self.sha


class GitPullRequest(BaseModel):
    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="pull_requests")
    external_id = models.CharField(max_length=64)
    number = models.BigIntegerField()
    title = models.CharField(max_length=512)
    body = models.TextField(blank=True, default="")
    state = models.CharField(max_length=16, choices=GIT_PR_STATE_CHOICES, default=GIT_PR_STATE_OPEN, db_index=True)
    is_draft = models.BooleanField(default=False)
    source_branch = models.CharField(max_length=255, blank=True, default="")
    target_branch = models.CharField(max_length=255, blank=True, default="")
    author_name = models.CharField(max_length=255, blank=True, default="")
    author_username = models.CharField(max_length=255, blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    additions = models.PositiveIntegerField(null=True, blank=True)
    deletions = models.PositiveIntegerField(null=True, blank=True)
    changed_files = models.PositiveIntegerField(null=True, blank=True)
    commits_count = models.PositiveIntegerField(null=True, blank=True)
    mergeable = models.BooleanField(null=True, blank=True)
    has_conflicts = models.BooleanField(default=False)
    merged_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    last_synced_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_pull_requests"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(fields=["repository", "external_id"], name="git_pull_request_unique_external_id")
        ]
        indexes = [
            models.Index(fields=["repository", "state"], name="git_pr_repo_state_idx"),
            models.Index(fields=["repository", "number"], name="git_pr_repo_number_idx"),
        ]

    def __str__(self):
        return f"{self.repository_id}#{self.number}"


class GitReview(BaseModel):
    pull_request = models.ForeignKey(GitPullRequest, on_delete=models.CASCADE, related_name="reviews")
    external_id = models.CharField(max_length=64)
    reviewer_name = models.CharField(max_length=255, blank=True, default="")
    reviewer_username = models.CharField(max_length=255, blank=True, default="")
    state = models.CharField(max_length=24, default="commented")
    body = models.TextField(blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    submitted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "git_reviews"
        ordering = ("-submitted_at",)
        constraints = [
            models.UniqueConstraint(fields=["pull_request", "external_id"], name="git_review_unique_external_id")
        ]


class GitPipeline(BaseModel):
    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="pipelines")
    pull_request = models.ForeignKey(
        GitPullRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name="pipelines"
    )
    external_id = models.CharField(max_length=64)
    name = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(max_length=24, choices=GIT_PIPELINE_STATUS_CHOICES, default="pending", db_index=True)
    sha = models.CharField(max_length=64, blank=True, default="")
    ref = models.CharField(max_length=512, blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_pipelines"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(fields=["repository", "external_id"], name="git_pipeline_unique_external_id")
        ]
        indexes = [
            models.Index(fields=["repository", "-created_at"], name="git_pipeline_repo_date_idx"),
            models.Index(fields=["repository", "sha"], name="git_pipeline_repo_sha_idx"),
        ]


class GitWorkItemLink(BaseModel):
    """Links a work item (Issue) to a branch, commit, PR/MR, review or pipeline."""

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_work_item_links")
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="git_work_item_links")
    work_item = models.ForeignKey("db.Issue", on_delete=models.CASCADE, related_name="git_links")
    repository = models.ForeignKey(
        GitRepository, on_delete=models.SET_NULL, null=True, blank=True, related_name="work_item_links"
    )
    kind = models.CharField(max_length=16, choices=GIT_LINK_KIND_CHOICES)
    external_id = models.CharField(max_length=255, blank=True, default="")
    title = models.CharField(max_length=512, blank=True, default="")
    url = models.URLField(max_length=URL_MAX_LENGTH, blank=True, default="")
    state = models.CharField(max_length=32, blank=True, default="")
    branch_name = models.CharField(max_length=255, blank=True, default="")
    target_branch = models.CharField(max_length=255, blank=True, default="")
    source = models.CharField(max_length=12, choices=GIT_LINK_SOURCE_CHOICES, default=GIT_LINK_SOURCE_AUTO)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_work_item_links"
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=["work_item", "repository", "kind", "external_id"],
                condition=Q(external_id__gt=""),
                name="git_work_item_link_unique",
            )
        ]
        indexes = [
            models.Index(fields=["work_item", "kind"], name="git_link_work_item_kind_idx"),
            models.Index(fields=["project", "kind"], name="git_link_project_kind_idx"),
        ]


class GitSyncCheckpoint(BaseModel):
    repository = models.ForeignKey(GitRepository, on_delete=models.CASCADE, related_name="checkpoints")
    key = models.CharField(max_length=64)
    cursor = models.TextField(blank=True, default="")
    last_synced_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_sync_checkpoints"
        constraints = [models.UniqueConstraint(fields=["repository", "key"], name="git_checkpoint_unique_key")]


class GitAutomationRule(ProjectBaseModel):
    """Opt-in rule that changes a work item state from a git event. Disabled by default."""

    name = models.CharField(max_length=255)
    repository = models.ForeignKey(
        GitRepository, on_delete=models.CASCADE, null=True, blank=True, related_name="automation_rules"
    )
    trigger = models.CharField(max_length=64)
    conditions = models.JSONField(default=dict)
    action_type = models.CharField(max_length=32, default="set_state")
    action_config = models.JSONField(default=dict)
    is_enabled = models.BooleanField(default=False)
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_automation_rules"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["project", "is_enabled"], name="git_automation_project_idx")]


class GitAuditLog(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="git_audit_logs")
    connection = models.ForeignKey(
        GitConnection, on_delete=models.SET_NULL, null=True, blank=True, related_name="audit_logs"
    )
    actor = models.ForeignKey(
        "db.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="git_audit_logs"
    )
    action = models.CharField(max_length=64)
    target_type = models.CharField(max_length=64, blank=True, default="")
    target_id = models.CharField(max_length=255, blank=True, default="")
    metadata = models.JSONField(default=dict)

    class Meta:
        db_table = "git_audit_logs"
        ordering = ("-created_at",)
        indexes = [models.Index(fields=["workspace", "-created_at"], name="git_audit_ws_date_idx")]
