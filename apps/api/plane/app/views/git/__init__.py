# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Git integration API: connections, repository mapping, development panel, automation and webhook receiver."""

# Python imports
import hashlib
import json
import logging
import re
from urllib.parse import urlparse

# Django imports
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

# Module imports
from plane.app.permissions import ROLE, allow_permission
from plane.app.serializers.git import (
    GitAutomationRuleSerializer,
    GitConnectionSerializer,
    GitEventSerializer,
    GitPipelineSerializer,
    GitProjectMappingSerializer,
    GitPullRequestSerializer,
    GitRepositorySerializer,
    GitWorkItemLinkSerializer,
    ManualGitLinkSerializer,
)
from plane.app.views.base import BaseAPIView
from plane.bgtasks.git_event_task import STALE_PROCESSING, enqueue_git_event
from plane.bgtasks.git_sync_task import sync_git_repository
from plane.db.models import (
    GitAuditLog,
    GitAutomationRule,
    GitBranch,
    GitConnection,
    GitEvent,
    GitProjectMapping,
    GitRepository,
    GitWebhook,
    GitWorkItemLink,
    Issue,
    Project,
    State,
    Workspace,
    WorkspaceMember,
)
from plane.db.models.integration.git import generate_webhook_secret
from plane.utils.git import get_provider
from plane.utils.git.base import ProviderAuthError, ProviderError, ProviderRateLimited
from plane.utils.git.linking import link_work_items
from plane.utils.git.store import git_enabled, repository_dict as repository_full, upsert_pull_request
from plane.utils.ip_address import validate_url
from plane.utils.git.github import GitHubProvider
from plane.utils.git.gitlab import GitLabProvider
from plane.utils.git.gitea import GiteaProvider

logger = logging.getLogger("plane.git")

GIT_FEATURE_FLAG = "git_integration"

DEFAULT_HOSTS = {
    "github": GitHubProvider.default_host,
    "gitlab": GitLabProvider.default_host,
    "gitea": GiteaProvider.default_host,
}

BRANCH_NAME_RE = re.compile(r"^(?![-/])(?!.*\.\.)(?!.*@\{)(?!.*//)(?!.*\\)[A-Za-z0-9._\-/]{1,200}$")


def _audit(workspace_id, action, target_type="", target_id="", actor=None, connection=None, metadata=None):
    GitAuditLog.objects.create(
        workspace_id=workspace_id,
        connection=connection,
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        action=action,
        target_type=target_type,
        target_id=str(target_id or ""),
        metadata=metadata or {},
    )


def _provider_error_response(exc):
    if isinstance(exc, ProviderRateLimited):
        return Response(
            {"error": "Provider rate limit reached. Try again later."}, status=status.HTTP_429_TOO_MANY_REQUESTS
        )
    if isinstance(exc, ProviderAuthError):
        return Response(
            {"error": "Provider rejected the credentials. Check the token or app permissions."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    logger.warning("git provider error: %s", exc)
    return Response({"error": str(exc) or "Provider request failed"}, status=status.HTTP_502_BAD_GATEWAY)


def _validate_host(base_url: str):
    """Reject hosts that resolve to private networks unless explicitly allowlisted."""
    if not base_url:
        return None
    parsed = urlparse(base_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return "base_url must be an http(s) URL"
    try:
        validate_url(base_url, allowed_hosts=getattr(settings, "GIT_ALLOWED_HOSTS", []))
    except ValueError as exc:
        return str(exc)
    return None


class GitConnectionEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug, pk=None):
        if pk:
            connection = GitConnection.objects.filter(workspace__slug=slug, pk=pk).first()
            if connection is None:
                return Response({"error": "Connection not found"}, status=status.HTTP_404_NOT_FOUND)
            return Response(GitConnectionSerializer(connection, context={"request": request}).data)
        connections = GitConnection.objects.filter(workspace__slug=slug).order_by("-created_at")
        return Response(GitConnectionSerializer(connections, many=True, context={"request": request}).data)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug):
        workspace = Workspace.objects.filter(slug=slug).first()
        if workspace is None:
            return Response({"error": "Workspace not found"}, status=status.HTTP_404_NOT_FOUND)
        data = request.data or {}
        provider_name = data.get("provider")
        if provider_name not in DEFAULT_HOSTS:
            return Response({"error": "provider must be github, gitlab or gitea"}, status=status.HTTP_400_BAD_REQUEST)
        name = (data.get("name") or "").strip()
        if not name:
            return Response({"error": "name is required"}, status=status.HTTP_400_BAD_REQUEST)
        auth_type = data.get("auth_type") or "token"
        if auth_type not in ("token", "oauth", "github_app"):
            return Response({"error": "Invalid auth_type"}, status=status.HTTP_400_BAD_REQUEST)
        if auth_type == "github_app" and provider_name != "github":
            return Response({"error": "GitHub App is only available for GitHub"}, status=status.HTTP_400_BAD_REQUEST)
        base_url = (data.get("base_url") or "").strip().rstrip("/")
        host_error = _validate_host(base_url)
        if host_error:
            return Response({"error": host_error}, status=status.HTTP_400_BAD_REQUEST)

        if auth_type == "github_app":
            for field in ("app_id", "app_private_key", "installation_id"):
                if not data.get(field):
                    return Response(
                        {"error": f"{field} is required for GitHub App"}, status=status.HTTP_400_BAD_REQUEST
                    )
        elif not data.get("access_token"):
            return Response({"error": "access_token is required"}, status=status.HTTP_400_BAD_REQUEST)

        connection = GitConnection(
            workspace=workspace,
            provider=provider_name,
            name=name,
            base_url=base_url,
            auth_type=auth_type,
            app_id=(data.get("app_id") or "").strip(),
            installation_id=(data.get("installation_id") or "").strip(),
            token_expires_at=data.get("token_expires_at") or None,
            metadata={},
        )
        if data.get("access_token"):
            connection.set_access_token(data["access_token"])
        if data.get("refresh_token"):
            connection.set_refresh_token(data["refresh_token"])
        if data.get("app_private_key"):
            connection.set_app_private_key(data["app_private_key"])
        connection.set_webhook_secret(data.get("webhook_secret") or generate_webhook_secret())
        connection.save()
        _audit(
            workspace.id,
            "connection.created",
            "git_connection",
            connection.id,
            request.user,
            connection,
            {"provider": provider_name},
        )
        return Response(
            GitConnectionSerializer(connection, context={"request": request, "show_secret": True}).data,
            status=status.HTTP_201_CREATED,
        )

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def patch(self, request, slug, pk):
        connection = GitConnection.objects.filter(workspace__slug=slug, pk=pk).first()
        if connection is None:
            return Response({"error": "Connection not found"}, status=status.HTTP_404_NOT_FOUND)
        data = request.data or {}
        if "name" in data and data["name"]:
            connection.name = data["name"].strip()
        if "base_url" in data:
            base_url = (data.get("base_url") or "").strip().rstrip("/")
            host_error = _validate_host(base_url)
            if host_error:
                return Response({"error": host_error}, status=status.HTTP_400_BAD_REQUEST)
            if base_url != connection.base_url:
                # The stored secrets belong to the old server and must never be sent to the new one.
                is_app = connection.auth_type == "github_app"
                required = "app_private_key" if is_app else "access_token"
                if not data.get(required):
                    return Response(
                        {"error": f"{required} is required when base_url changes"}, status=status.HTTP_400_BAD_REQUEST
                    )
                connection.set_refresh_token("")
            connection.base_url = base_url
        if data.get("access_token"):
            connection.set_access_token(data["access_token"])
            connection.status = "active"
            connection.last_error = ""
        if data.get("refresh_token"):
            connection.set_refresh_token(data["refresh_token"])
        if data.get("app_private_key"):
            connection.set_app_private_key(data["app_private_key"])
            if connection.auth_type == "github_app":
                # Drop the cached installation token; the next call asks for a new one.
                connection.set_access_token("")
                connection.token_expires_at = None
        if data.get("rotate_webhook_secret"):
            connection.set_webhook_secret(data.get("webhook_secret") or generate_webhook_secret())
        if "status" in data and data["status"] in ("active", "error", "revoked"):
            connection.status = data["status"]
        connection.save()
        _audit(connection.workspace_id, "connection.updated", "git_connection", connection.id, request.user, connection)
        return Response(
            GitConnectionSerializer(
                connection, context={"request": request, "show_secret": bool(data.get("rotate_webhook_secret"))}
            ).data
        )

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def delete(self, request, slug, pk):
        connection = GitConnection.objects.filter(workspace__slug=slug, pk=pk).first()
        if connection is None:
            return Response({"error": "Connection not found"}, status=status.HTTP_404_NOT_FOUND)
        workspace_id = connection.workspace_id
        repository_ids = list(GitRepository.objects.filter(connection=connection).values_list("id", flat=True))
        with transaction.atomic():
            # Disconnect removes synced git data for good (links, repositories, events).
            GitWorkItemLink.all_objects.filter(repository_id__in=repository_ids).delete()
            GitConnection.all_objects.filter(id=connection.id).delete()
            _audit(workspace_id, "connection.deleted", "git_connection", pk, request.user, None)
        return Response(status=status.HTTP_204_NO_CONTENT)


class GitConnectionVerifyEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug, pk):
        connection = GitConnection.objects.filter(workspace__slug=slug, pk=pk).first()
        if connection is None:
            return Response({"error": "Connection not found"}, status=status.HTTP_404_NOT_FOUND)
        provider = get_provider(connection)
        try:
            info = provider.verify_credentials()
        except ProviderError as exc:
            connection.status = "error"
            connection.last_error = str(exc)[:500]
            connection.save(update_fields=["status", "last_error", "updated_at"])
            return _provider_error_response(exc)
        connection.status = "active"
        connection.last_error = ""
        connection.last_verified_at = timezone.now()
        connection.save(update_fields=["status", "last_error", "last_verified_at", "updated_at"])
        _audit(
            connection.workspace_id, "connection.verified", "git_connection", connection.id, request.user, connection
        )
        return Response({"status": "ok", "account": info})


class GitRemoteRepositoriesEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug, pk):
        connection = GitConnection.objects.filter(workspace__slug=slug, pk=pk).first()
        if connection is None:
            return Response({"error": "Connection not found"}, status=status.HTTP_404_NOT_FOUND)
        try:
            page = max(int(request.query_params.get("page", 1)), 1)
        except ValueError:
            page = 1
        provider = get_provider(connection)
        try:
            repositories = provider.list_repositories(page=page)
        except ProviderError as exc:
            return _provider_error_response(exc)
        linked = set(GitRepository.objects.filter(connection=connection).values_list("external_id", flat=True))
        for repo in repositories:
            repo["is_linked"] = repo.get("external_id") in linked
        return Response(repositories)


class GitProjectRepositoryEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER], level="PROJECT")
    def get(self, request, slug, project_id):
        mappings = GitProjectMapping.objects.filter(
            project_id=project_id, workspace__slug=slug, is_active=True
        ).select_related("repository", "repository__connection")
        return Response(GitProjectMappingSerializer(mappings, many=True).data)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def post(self, request, slug, project_id):
        project = Project.objects.filter(id=project_id, workspace__slug=slug, deleted_at__isnull=True).first()
        if project is None:
            return Response({"error": "Project not found"}, status=status.HTTP_404_NOT_FOUND)
        # Linking a repository is a workspace admin decision, not just a project admin one.
        is_workspace_admin = WorkspaceMember.objects.filter(
            workspace=project.workspace, member=request.user, role=ROLE.ADMIN.value, is_active=True
        ).exists()
        if not is_workspace_admin:
            return Response({"error": "Only workspace admins can link repositories"}, status=status.HTTP_403_FORBIDDEN)
        data = request.data or {}
        connection = GitConnection.objects.filter(
            workspace=project.workspace, pk=data.get("connection_id"), status__in=("active", "error")
        ).first()
        if connection is None:
            return Response(
                {"error": "Active connection not found in this workspace"}, status=status.HTTP_400_BAD_REQUEST
            )
        provider = get_provider(connection)
        full_name = data.get("full_name") or ""
        external_id = str(data.get("external_id") or "")
        if not full_name and not external_id:
            return Response({"error": "external_id or full_name is required"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            remote = provider.get_repository({"external_id": external_id, "full_name": full_name})
        except ProviderError as exc:
            return _provider_error_response(exc)

        repository, _ = GitRepository.objects.update_or_create(
            connection=connection,
            external_id=remote["external_id"],
            defaults={
                "workspace_id": project.workspace_id,
                "name": remote["name"],
                "full_name": remote["full_name"],
                "url": remote["url"],
                "clone_url": remote["clone_url"],
                "default_branch": remote["default_branch"],
                "is_private": remote["is_private"],
                "capabilities": provider.capabilities,
            },
        )
        mapping, created = GitProjectMapping.objects.get_or_create(
            project=project, repository=repository, defaults={"workspace_id": project.workspace_id}
        )
        if not mapping.is_active:
            mapping.is_active = True
            mapping.save(update_fields=["is_active", "updated_at"])

        webhook_error = None
        # One webhook per repository: a second project linking it reuses the installed one.
        if data.get("install_webhook") and not repository.webhook_id and provider.supports("webhooks_auto_install"):
            try:
                webhook_url = request.build_absolute_uri(f"/api/git/webhooks/{connection.provider}/{connection.id}/")
                hook = provider.register_webhook(
                    repository_full(repository), webhook_url, connection.get_webhook_secret()
                )
                hook_id = str(hook.get("id") or "")
                GitWebhook.objects.update_or_create(
                    connection=connection,
                    repository=repository,
                    defaults={
                        "workspace_id": project.workspace_id,
                        "external_id": hook_id,
                        "url": webhook_url,
                        "events": provider.WEBHOOK_EVENTS,
                        "is_active": True,
                    },
                )
                repository.webhook_id = hook_id
                repository.save(update_fields=["webhook_id", "updated_at"])
            except ProviderError as exc:
                webhook_error = str(exc)

        _audit(
            project.workspace_id,
            "repository.mapped",
            "git_repository",
            repository.id,
            request.user,
            connection,
            {"project_id": str(project.id), "full_name": repository.full_name},
        )
        body = GitProjectMappingSerializer(mapping).data
        if webhook_error:
            body["webhook_error"] = webhook_error
        return Response(body, status=status.HTTP_201_CREATED)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def delete(self, request, slug, project_id, mapping_id):
        mapping = (
            GitProjectMapping.objects.filter(id=mapping_id, project_id=project_id, workspace__slug=slug)
            .select_related("repository")
            .first()
        )
        if mapping is None:
            return Response({"error": "Mapping not found"}, status=status.HTTP_404_NOT_FOUND)
        repository = mapping.repository
        workspace_id = mapping.workspace_id
        last_project = not GitProjectMapping.objects.filter(repository=repository).exclude(id=mapping.id).exists()
        if last_project and repository.webhook_id:
            # Best effort: the remote may already be gone, and the local unlink must still succeed.
            try:
                get_provider(repository.connection).delete_webhook(repository_full(repository), repository.webhook_id)
            except ProviderError as exc:
                logger.warning("could not remove git webhook for %s: %s", repository.full_name, exc)
        with transaction.atomic():
            # Hard deletes: soft-deleted rows would still occupy the unique constraints on relink.
            GitWorkItemLink.all_objects.filter(repository=repository, project_id=project_id).delete()
            mapping.delete(soft=False)
            if last_project:
                GitWorkItemLink.all_objects.filter(repository=repository).delete()
                repository.delete(soft=False)
            _audit(workspace_id, "repository.unmapped", "git_repository", repository.id, request.user, None)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _get_mapping(slug, project_id, mapping_id=None, repository_id=None):
    queryset = GitProjectMapping.objects.filter(
        project_id=project_id, workspace__slug=slug, is_active=True
    ).select_related("repository", "repository__connection")
    if mapping_id:
        return queryset.filter(id=mapping_id).first()
    if repository_id:
        return queryset.filter(repository_id=repository_id).first()
    return None


def _work_item_in_project(slug, project_id, raw_id):
    """Return the live work item of this project for an optional request id, or None."""
    if not raw_id:
        return None
    try:
        return Issue.objects.filter(
            id=raw_id, project_id=project_id, workspace__slug=slug, deleted_at__isnull=True
        ).first()
    except (ValueError, ValidationError):
        return None


class GitRepositorySyncEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def post(self, request, slug, project_id, mapping_id):
        mapping = _get_mapping(slug, project_id, mapping_id=mapping_id)
        if mapping is None:
            return Response({"error": "Mapping not found"}, status=status.HTTP_404_NOT_FOUND)
        try:
            sync_git_repository.delay(str(mapping.repository_id))
        except Exception as exc:  # noqa: BLE001 - broker may be unavailable
            logger.warning("could not enqueue git sync: %s", exc)
            return Response({"error": "Could not queue sync. Try again."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        _audit(
            mapping.workspace_id,
            "repository.sync_requested",
            "git_repository",
            mapping.repository_id,
            request.user,
            mapping.repository.connection,
        )
        return Response({"status": "queued"}, status=status.HTTP_202_ACCEPTED)


class GitRepositoryBranchesEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER], level="PROJECT")
    def get(self, request, slug, project_id, mapping_id):
        mapping = _get_mapping(slug, project_id, mapping_id=mapping_id)
        if mapping is None:
            return Response({"error": "Mapping not found"}, status=status.HTTP_404_NOT_FOUND)
        provider = get_provider(mapping.repository.connection)
        try:
            branches = provider.list_branches(repository_full(mapping.repository))
        except ProviderError as exc:
            return _provider_error_response(exc)
        return Response(branches)


class GitRepositoryPullRequestsEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER], level="PROJECT")
    def get(self, request, slug, project_id, mapping_id, number=None):
        mapping = _get_mapping(slug, project_id, mapping_id=mapping_id)
        if mapping is None:
            return Response({"error": "Mapping not found"}, status=status.HTTP_404_NOT_FOUND)
        provider = get_provider(mapping.repository.connection)
        try:
            if number:
                if request.query_params.get("diff") in ("1", "true"):
                    diff = provider.get_pull_request_diff(repository_full(mapping.repository), int(number))
                    return Response(diff)
                pr = provider.get_pull_request(repository_full(mapping.repository), int(number))
                return Response(pr)
            state = request.query_params.get("state", "open")
            return Response(provider.list_pull_requests(repository_full(mapping.repository), state=state))
        except (ValueError, ProviderError) as exc:
            if isinstance(exc, ProviderError):
                return _provider_error_response(exc)
            return Response({"error": "Invalid pull request number"}, status=status.HTTP_400_BAD_REQUEST)


class GitWorkItemDevelopmentEndpoint(BaseAPIView):
    """Development panel data for a work item, plus manual link creation."""

    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER], level="PROJECT")
    def get(self, request, slug, project_id, work_item_id):
        work_item = Issue.objects.filter(
            id=work_item_id, project_id=project_id, workspace__slug=slug, deleted_at__isnull=True
        ).first()
        if work_item is None:
            return Response({"error": "Work item not found"}, status=status.HTTP_404_NOT_FOUND)
        links = GitWorkItemLink.objects.filter(
            work_item=work_item,
            repository__project_mappings__project_id=project_id,
            repository__project_mappings__is_active=True,
        ).select_related("repository", "repository__connection")
        # A repository mapped to several projects must still show once.
        links = links.distinct()
        grouped = {"branch": [], "commit": [], "pull_request": [], "review": [], "pipeline": []}
        for link in links:
            grouped.setdefault(link.kind, []).append(GitWorkItemLinkSerializer(link).data)
        mappings = GitProjectMapping.objects.filter(
            project_id=project_id, workspace__slug=slug, is_active=True
        ).select_related("repository", "repository__connection")
        repositories = []
        for mapping in mappings:
            repo = mapping.repository
            repositories.append(
                {
                    "mapping_id": str(mapping.id),
                    "repository_id": str(repo.id),
                    "provider": repo.connection.provider,
                    "full_name": repo.full_name,
                    "url": repo.url,
                    "default_branch": repo.default_branch,
                    "webhook_installed": bool(repo.webhook_id),
                    "capabilities": repo.capabilities,
                }
            )
        return Response(
            {
                "work_item_id": str(work_item.id),
                "identifier": f"{work_item.project.identifier}-{work_item.sequence_id}",
                "links": grouped,
                "repositories": repositories,
            }
        )

    @allow_permission(allowed_roles=[ROLE.ADMIN, ROLE.MEMBER], level="PROJECT")
    def post(self, request, slug, project_id, work_item_id):
        work_item = Issue.objects.filter(
            id=work_item_id, project_id=project_id, workspace__slug=slug, deleted_at__isnull=True
        ).first()
        if work_item is None:
            return Response({"error": "Work item not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = ManualGitLinkSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        data = serializer.validated_data
        mapping = _get_mapping(slug, project_id, repository_id=data["repository_id"])
        if mapping is None:
            return Response({"error": "Repository is not mapped to this project"}, status=status.HTTP_400_BAD_REQUEST)
        external_id = data.get("external_id") or hashlib.sha256(data["url"].encode()).hexdigest()[:40]
        link, created = GitWorkItemLink.objects.update_or_create(
            work_item=work_item,
            repository=mapping.repository,
            kind=data["kind"],
            external_id=external_id,
            defaults={
                "workspace_id": work_item.workspace_id,
                "project_id": work_item.project_id,
                "title": data.get("title") or "",
                "url": data["url"],
                "state": data.get("state") or "",
                "branch_name": data.get("branch_name") or "",
                "source": "manual",
            },
        )
        _audit(
            work_item.workspace_id,
            "link.created",
            "git_work_item_link",
            link.id,
            request.user,
            mapping.repository.connection,
        )
        return Response(
            GitWorkItemLinkSerializer(link).data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK
        )


class GitWorkItemLinkDeleteEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def delete(self, request, slug, project_id, link_id):
        link = GitWorkItemLink.objects.filter(
            id=link_id, project_id=project_id, workspace__slug=slug, source="manual"
        ).first()
        if link is None:
            return Response({"error": "Manual link not found"}, status=status.HTTP_404_NOT_FOUND)
        workspace_id = link.workspace_id
        connection = link.repository.connection if link.repository else None
        with transaction.atomic():
            # Hard delete so the same manual URL can be linked again.
            link.delete(soft=False)
            _audit(workspace_id, "link.deleted", "git_work_item_link", link_id, request.user, connection)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _upsert_pr_from_data(repository, data):
    return upsert_pull_request(repository, data)


class GitCreateBranchEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def post(self, request, slug, project_id):
        data = request.data or {}
        mapping = _get_mapping(slug, project_id, repository_id=data.get("repository_id"))
        if mapping is None:
            return Response({"error": "Repository is not mapped to this project"}, status=status.HTTP_400_BAD_REQUEST)
        repository = mapping.repository
        provider = get_provider(repository.connection)
        if not provider.supports("create_branch"):
            return Response(
                {"error": "This provider does not support branch creation here"}, status=status.HTTP_400_BAD_REQUEST
            )
        name = (data.get("name") or "").strip()
        if not BRANCH_NAME_RE.match(name):
            return Response({"error": "Invalid branch name"}, status=status.HTTP_400_BAD_REQUEST)
        work_item = _work_item_in_project(slug, project_id, data.get("work_item_id"))
        if data.get("work_item_id") and work_item is None:
            return Response({"error": "work_item_id must belong to this project"}, status=status.HTTP_400_BAD_REQUEST)
        ref = (data.get("from_branch") or repository.default_branch or "main").strip()
        try:
            provider.create_branch(repository_full(repository), name, ref)
        except ProviderError as exc:
            return _provider_error_response(exc)
        branch, _ = GitBranch.objects.update_or_create(
            repository=repository,
            name=name,
            defaults={"is_default": False, "url": provider.branch_url(repository.url, name)},
        )
        links = link_work_items(
            workspace_id=repository.workspace_id,
            repository=repository,
            kind="branch",
            external_id=name,
            title=name,
            url=branch.url,
            state="open",
            texts=[name],
            branch_name=name,
            work_item=work_item,
        )
        _audit(
            repository.workspace_id,
            "branch.created",
            "git_branch",
            branch.id,
            request.user,
            repository.connection,
            {"name": name, "from": ref},
        )
        return Response(
            {
                "name": name,
                "url": branch.url,
                "from_branch": ref,
                "linked_work_items": [str(link.work_item_id) for link in links],
            },
            status=status.HTTP_201_CREATED,
        )


class GitCreatePullRequestEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def post(self, request, slug, project_id):
        data = request.data or {}
        mapping = _get_mapping(slug, project_id, repository_id=data.get("repository_id"))
        if mapping is None:
            return Response({"error": "Repository is not mapped to this project"}, status=status.HTTP_400_BAD_REQUEST)
        repository = mapping.repository
        provider = get_provider(repository.connection)
        if not provider.supports("create_pull_request"):
            return Response(
                {"error": "This provider does not support pull request creation here"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        source = (data.get("source_branch") or "").strip()
        target = (data.get("target_branch") or repository.default_branch or "main").strip()
        title = (data.get("title") or "").strip()
        if not source or not title:
            return Response({"error": "source_branch and title are required"}, status=status.HTTP_400_BAD_REQUEST)
        work_item = _work_item_in_project(slug, project_id, data.get("work_item_id"))
        if data.get("work_item_id") and work_item is None:
            return Response({"error": "work_item_id must belong to this project"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            created = provider.create_pull_request(
                repository_full(repository),
                source,
                target,
                title,
                body=data.get("body") or "",
                draft=bool(data.get("draft")),
            )
        except ProviderError as exc:
            return _provider_error_response(exc)
        pr = _upsert_pr_from_data(repository, created)
        links = link_work_items(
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
            metadata={"number": pr.number},
            work_item=work_item,
        )
        _audit(
            repository.workspace_id,
            "pull_request.created",
            "git_pull_request",
            pr.id,
            request.user,
            repository.connection,
            {"number": pr.number},
        )
        body = GitPullRequestSerializer(pr).data
        body["linked_work_items"] = [str(link.work_item_id) for link in links]
        return Response(body, status=status.HTTP_201_CREATED)


class GitEventsEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug, pk=None):
        events = GitEvent.objects.filter(workspace__slug=slug).order_by("-received_at")
        if pk:
            event = events.filter(id=pk).first()
            if event is None:
                return Response({"error": "Event not found"}, status=status.HTTP_404_NOT_FOUND)
            return Response(GitEventSerializer(event).data)
        status_filter = request.query_params.get("status")
        if status_filter:
            events = events.filter(status=status_filter)
        repository_id = request.query_params.get("repository_id")
        if repository_id:
            events = events.filter(repository_id=repository_id)
        return Response(GitEventSerializer(events[:200], many=True).data)


class GitEventReplayEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def post(self, request, slug, pk):
        event = GitEvent.objects.filter(workspace__slug=slug, pk=pk).first()
        if event is None:
            return Response({"error": "Event not found"}, status=status.HTTP_404_NOT_FOUND)
        if event.status == "processing" and event.updated_at > timezone.now() - STALE_PROCESSING:
            return Response({"error": "Event is already processing"}, status=status.HTTP_409_CONFLICT)
        event.status = "received"
        event.attempts = 0
        event.error = ""
        event.next_retry_at = None
        event.processed_at = None
        event.save(update_fields=["status", "attempts", "error", "next_retry_at", "processed_at", "updated_at"])
        enqueue_git_event(event.id)
        _audit(event.workspace_id, "event.replayed", "git_event", event.id, request.user, event.connection)
        return Response({"status": "queued"}, status=status.HTTP_202_ACCEPTED)


class GitAutomationRuleEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def get(self, request, slug, project_id, pk=None):
        rules = GitAutomationRule.objects.filter(project_id=project_id, workspace__slug=slug)
        if pk:
            rule = rules.filter(id=pk).first()
            if rule is None:
                return Response({"error": "Rule not found"}, status=status.HTTP_404_NOT_FOUND)
            return Response(GitAutomationRuleSerializer(rule).data)
        return Response(GitAutomationRuleSerializer(rules, many=True).data)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def post(self, request, slug, project_id):
        project = Project.objects.filter(id=project_id, workspace__slug=slug, deleted_at__isnull=True).first()
        if project is None:
            return Response({"error": "Project not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = GitAutomationRuleSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_rule(project, serializer.validated_data)
        if error:
            return Response({"error": error}, status=status.HTTP_400_BAD_REQUEST)
        rule = serializer.save(project=project, workspace=project.workspace)
        return Response(GitAutomationRuleSerializer(rule).data, status=status.HTTP_201_CREATED)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def patch(self, request, slug, project_id, pk):
        rule = GitAutomationRule.objects.filter(id=pk, project_id=project_id, workspace__slug=slug).first()
        if rule is None:
            return Response({"error": "Rule not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = GitAutomationRuleSerializer(rule, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_rule(rule.project, serializer.validated_data, current=rule)
        if error:
            return Response({"error": error}, status=status.HTTP_400_BAD_REQUEST)
        serializer.save()
        return Response(serializer.data)

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="PROJECT")
    def delete(self, request, slug, project_id, pk):
        deleted = GitAutomationRule.objects.filter(id=pk, project_id=project_id, workspace__slug=slug).delete()
        if not deleted:
            return Response({"error": "Rule not found"}, status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _validate_rule(project, data, current=None):
    """Validate the rule as it will be stored: a PATCH is checked against the values the rule already has."""
    from plane.utils.git.automation import TRIGGERS

    # Turning a rule off must work even when its repository was unlinked or its state deleted.
    if current is not None and data == {"is_enabled": False}:
        return None

    merged = {}
    if current is not None:
        merged = {
            "trigger": current.trigger,
            "action_type": current.action_type,
            "action_config": current.action_config,
            "repository": current.repository,
        }
    merged.update(data)
    if merged.get("trigger") not in TRIGGERS:
        return f"trigger must be one of: {', '.join(TRIGGERS)}"
    action_type = merged.get("action_type") or "set_state"
    if action_type != "set_state":
        return "Only the set_state action is supported"
    state_id = (merged.get("action_config") or {}).get("state_id")
    if not state_id or not State.objects.filter(id=state_id, project=project, workspace=project.workspace).exists():
        return "action_config.state_id must be a state of this project"
    repository = merged.get("repository")
    if (
        repository is not None
        and not GitProjectMapping.objects.filter(project=project, repository=repository, is_active=True).exists()
    ):
        return "repository must be mapped to this project"
    return None


class GitAuditLogEndpoint(BaseAPIView):
    feature_flag = GIT_FEATURE_FLAG

    @allow_permission(allowed_roles=[ROLE.ADMIN], level="WORKSPACE")
    def get(self, request, slug):
        logs = GitAuditLog.objects.filter(workspace__slug=slug).order_by("-created_at")[:200]
        return Response(
            [
                {
                    "id": str(log.id),
                    "action": log.action,
                    "target_type": log.target_type,
                    "target_id": log.target_id,
                    "actor_id": str(log.actor_id) if log.actor_id else None,
                    "connection_id": str(log.connection_id) if log.connection_id else None,
                    "metadata": log.metadata,
                    "created_at": log.created_at,
                }
                for log in logs
            ]
        )


class GitWebhookReceiverView(APIView):
    """Public webhook receiver. Authenticity comes from the provider signature only."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request, provider_name, connection_id):
        connection = GitConnection.objects.filter(
            id=connection_id, provider=provider_name, status__in=("active", "error")
        ).first()
        if connection is None:
            return Response({"error": "Unknown connection"}, status=status.HTTP_404_NOT_FOUND)
        raw_body = request.body or b""
        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return Response({"error": "Invalid JSON payload"}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(payload, dict):
            return Response({"error": "Payload must be an object"}, status=status.HTTP_400_BAD_REQUEST)
        adapter = get_provider(connection)
        try:
            valid = adapter.verify_webhook(request.headers, raw_body)
        except Exception:  # noqa: BLE001 - verification must fail closed
            valid = False
        if not valid:
            return Response({"error": "Invalid signature"}, status=status.HTTP_401_UNAUTHORIZED)
        # A 2xx keeps the provider from retrying or disabling the hook while the feature is off.
        if not git_enabled(connection.workspace):
            return Response({"status": "ignored"}, status=status.HTTP_200_OK)

        normalized = adapter.parse_event(request.headers, payload, raw_body)
        repository = GitRepository.objects.filter(
            connection=connection, external_id=normalized.repo_external_id
        ).first()
        event, created = GitEvent.objects.get_or_create(
            connection=connection,
            delivery_id=normalized.delivery_id[:255],
            defaults={
                "workspace_id": connection.workspace_id,
                "repository": repository,
                "provider": connection.provider,
                "repo_external_id": normalized.repo_external_id[:64],
                "repo_full_name": normalized.repo_full_name[:512],
                "event_type": normalized.type[:100],
                "action": normalized.action[:100],
                # The normalized data, so header-derived facts (for example a Gitea review type) are kept.
                "payload": normalized.data,
            },
        )
        if repository and event.repository_id is None:
            event.repository = repository
            event.save(update_fields=["repository", "updated_at"])
        if created:
            enqueue_git_event(event.id)
            return Response({"status": "accepted"}, status=status.HTTP_202_ACCEPTED)
        return Response({"status": "duplicate"}, status=status.HTTP_200_OK)
