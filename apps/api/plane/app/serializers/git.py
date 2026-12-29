# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Serializers for the git integration. Secrets are never serialized."""

# Django imports
from django.conf import settings

# Third party imports
from rest_framework import serializers

# Module imports
from plane.db.models import (
    GitAutomationRule,
    GitConnection,
    GitEvent,
    GitPipeline,
    GitProjectMapping,
    GitPullRequest,
    GitRepository,
    GitWorkItemLink,
)


def webhook_url_for(request, connection) -> str:
    path = f"/api/git/webhooks/{connection.provider}/{connection.id}/"
    if request is not None:
        return request.build_absolute_uri(path)
    base = getattr(settings, "WEB_URL", None) or ""
    return f"{base.rstrip('/')}{path}" if base else path


class GitConnectionSerializer(serializers.ModelSerializer):
    webhook_url = serializers.SerializerMethodField()
    webhook_secret = serializers.SerializerMethodField()
    has_access_token = serializers.SerializerMethodField()

    class Meta:
        model = GitConnection
        fields = (
            "id",
            "workspace_id",
            "provider",
            "name",
            "base_url",
            "auth_type",
            "status",
            "last_error",
            "last_verified_at",
            "token_expires_at",
            "app_id",
            "installation_id",
            "has_access_token",
            "webhook_url",
            "webhook_secret",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_webhook_url(self, obj):
        return webhook_url_for(self.context.get("request"), obj)

    def get_webhook_secret(self, obj):
        # Shown once on create / rotate so an admin can configure a manual webhook.
        if not self.context.get("show_secret"):
            return None
        return obj.get_webhook_secret()

    def get_has_access_token(self, obj):
        return bool(obj.access_token)


class GitRepositorySerializer(serializers.ModelSerializer):
    provider = serializers.CharField(source="connection.provider", read_only=True)
    connection_name = serializers.CharField(source="connection.name", read_only=True)
    sync_error = serializers.SerializerMethodField()

    class Meta:
        model = GitRepository
        fields = (
            "id",
            "connection_id",
            "provider",
            "connection_name",
            "external_id",
            "name",
            "full_name",
            "url",
            "clone_url",
            "default_branch",
            "is_private",
            "webhook_id",
            "capabilities",
            "last_synced_at",
            "sync_error",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_sync_error(self, obj):
        return (obj.metadata or {}).get("sync_error", "")


class GitProjectMappingSerializer(serializers.ModelSerializer):
    repository = GitRepositorySerializer(read_only=True)

    class Meta:
        model = GitProjectMapping
        fields = ("id", "project_id", "repository", "is_active", "settings", "created_at", "updated_at")
        read_only_fields = fields


class GitPullRequestSerializer(serializers.ModelSerializer):
    provider = serializers.CharField(source="repository.connection.provider", read_only=True)
    repository_full_name = serializers.CharField(source="repository.full_name", read_only=True)

    class Meta:
        model = GitPullRequest
        fields = (
            "id",
            "repository_id",
            "repository_full_name",
            "provider",
            "external_id",
            "number",
            "title",
            "state",
            "is_draft",
            "source_branch",
            "target_branch",
            "author_name",
            "author_username",
            "url",
            "additions",
            "deletions",
            "changed_files",
            "commits_count",
            "mergeable",
            "has_conflicts",
            "merged_at",
            "closed_at",
            "last_synced_at",
        )
        read_only_fields = fields


class GitPipelineSerializer(serializers.ModelSerializer):
    class Meta:
        model = GitPipeline
        fields = (
            "id",
            "repository_id",
            "pull_request_id",
            "external_id",
            "name",
            "status",
            "sha",
            "ref",
            "url",
            "started_at",
            "finished_at",
            "created_at",
        )
        read_only_fields = fields


class GitWorkItemLinkSerializer(serializers.ModelSerializer):
    repository_full_name = serializers.SerializerMethodField()
    provider = serializers.SerializerMethodField()

    class Meta:
        model = GitWorkItemLink
        fields = (
            "id",
            "kind",
            "external_id",
            "title",
            "url",
            "state",
            "branch_name",
            "target_branch",
            "source",
            "repository_id",
            "repository_full_name",
            "provider",
            "metadata",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_repository_full_name(self, obj):
        return obj.repository.full_name if obj.repository else ""

    def get_provider(self, obj):
        return obj.repository.connection.provider if obj.repository else ""


class GitEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = GitEvent
        fields = (
            "id",
            "connection_id",
            "repository_id",
            "provider",
            "delivery_id",
            "event_type",
            "action",
            "repo_full_name",
            "status",
            "attempts",
            "error",
            "received_at",
            "processed_at",
            "next_retry_at",
        )
        read_only_fields = fields


class GitAutomationRuleSerializer(serializers.ModelSerializer):
    # Written through the ``repository`` FK; null means "any repository of the project".
    repository_id = serializers.PrimaryKeyRelatedField(
        source="repository", queryset=GitRepository.objects.all(), required=False, allow_null=True
    )

    def validate_trigger(self, value):
        from plane.utils.git.automation import TRIGGERS

        if value not in TRIGGERS:
            raise serializers.ValidationError(f"trigger must be one of: {', '.join(TRIGGERS)}")
        return value

    class Meta:
        model = GitAutomationRule
        fields = (
            "id",
            "project_id",
            "repository_id",
            "name",
            "trigger",
            "conditions",
            "action_type",
            "action_config",
            "is_enabled",
            "metadata",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "project_id", "created_at", "updated_at")


class ManualGitLinkSerializer(serializers.Serializer):
    repository_id = serializers.UUIDField()
    kind = serializers.ChoiceField(
        choices=[
            ("branch", "branch"),
            ("commit", "commit"),
            ("pull_request", "pull_request"),
            ("review", "review"),
            ("pipeline", "pipeline"),
        ]
    )
    url = serializers.URLField(max_length=500)
    title = serializers.CharField(max_length=512, required=False, allow_blank=True, default="")
    external_id = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    state = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    branch_name = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
