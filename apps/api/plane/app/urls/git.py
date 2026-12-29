# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path

from plane.app.views.git import (
    GitAuditLogEndpoint,
    GitAutomationRuleEndpoint,
    GitConnectionEndpoint,
    GitConnectionVerifyEndpoint,
    GitCreateBranchEndpoint,
    GitCreatePullRequestEndpoint,
    GitEventReplayEndpoint,
    GitEventsEndpoint,
    GitProjectRepositoryEndpoint,
    GitRemoteRepositoriesEndpoint,
    GitRepositoryBranchesEndpoint,
    GitRepositoryPullRequestsEndpoint,
    GitRepositorySyncEndpoint,
    GitWebhookReceiverView,
    GitWorkItemDevelopmentEndpoint,
    GitWorkItemLinkDeleteEndpoint,
)

urlpatterns = [
    # Public webhook receiver (authenticated by provider signature)
    path(
        "git/webhooks/<str:provider_name>/<uuid:connection_id>/",
        GitWebhookReceiverView.as_view(),
        name="git-webhook-receiver",
    ),
    # Connections
    path("workspaces/<str:slug>/git/connections/", GitConnectionEndpoint.as_view(), name="git-connections"),
    path(
        "workspaces/<str:slug>/git/connections/<uuid:pk>/",
        GitConnectionEndpoint.as_view(),
        name="git-connection",
    ),
    path(
        "workspaces/<str:slug>/git/connections/<uuid:pk>/verify/",
        GitConnectionVerifyEndpoint.as_view(),
        name="git-connection-verify",
    ),
    path(
        "workspaces/<str:slug>/git/connections/<uuid:pk>/repositories/",
        GitRemoteRepositoriesEndpoint.as_view(),
        name="git-remote-repositories",
    ),
    path(
        "workspaces/<str:slug>/git/events/",
        GitEventsEndpoint.as_view(),
        name="git-events",
    ),
    path(
        "workspaces/<str:slug>/git/events/<uuid:pk>/",
        GitEventsEndpoint.as_view(),
        name="git-event",
    ),
    path(
        "workspaces/<str:slug>/git/events/<uuid:pk>/replay/",
        GitEventReplayEndpoint.as_view(),
        name="git-event-replay",
    ),
    path(
        "workspaces/<str:slug>/git/audit-logs/",
        GitAuditLogEndpoint.as_view(),
        name="git-audit-logs",
    ),
    # Project repositories
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/",
        GitProjectRepositoryEndpoint.as_view(),
        name="git-project-repositories",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/<uuid:mapping_id>/",
        GitProjectRepositoryEndpoint.as_view(),
        name="git-project-repository",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/<uuid:mapping_id>/sync/",
        GitRepositorySyncEndpoint.as_view(),
        name="git-project-repository-sync",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/<uuid:mapping_id>/branches/",
        GitRepositoryBranchesEndpoint.as_view(),
        name="git-project-repository-branches",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/<uuid:mapping_id>/pull-requests/",
        GitRepositoryPullRequestsEndpoint.as_view(),
        name="git-project-repository-pulls",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/repositories/<uuid:mapping_id>/pull-requests/<int:number>/",
        GitRepositoryPullRequestsEndpoint.as_view(),
        name="git-project-repository-pull",
    ),
    # Write operations
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/branches/",
        GitCreateBranchEndpoint.as_view(),
        name="git-create-branch",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/pull-requests/",
        GitCreatePullRequestEndpoint.as_view(),
        name="git-create-pull-request",
    ),
    # Development panel
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/work-items/<uuid:work_item_id>/git/",
        GitWorkItemDevelopmentEndpoint.as_view(),
        name="git-work-item-development",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/links/<uuid:link_id>/",
        GitWorkItemLinkDeleteEndpoint.as_view(),
        name="git-work-item-link-delete",
    ),
    # Automation rules
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/automation-rules/",
        GitAutomationRuleEndpoint.as_view(),
        name="git-automation-rules",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/git/automation-rules/<uuid:pk>/",
        GitAutomationRuleEndpoint.as_view(),
        name="git-automation-rule",
    ),
]
