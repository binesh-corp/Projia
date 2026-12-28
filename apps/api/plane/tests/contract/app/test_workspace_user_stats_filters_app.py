# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""The "My work" summary follows the same rich filters as its work item board."""

import json
from datetime import timedelta

import pytest
from django.utils import timezone

from plane.db.models import (
    Cycle,
    CycleIssue,
    Issue,
    IssueAssignee,
    IssueLabel,
    IssueSubscriber,
    Label,
    Project,
    ProjectMember,
)

STATS_URL = "/api/workspaces/{slug}/user-stats/{user_id}/"


def _issue(name, project, user, priority="none", subscribe=False):
    issue = Issue(name=name, project=project, workspace=project.workspace, priority=priority)
    issue.save(created_by_id=user.id)
    IssueAssignee.objects.create(issue=issue, assignee=user, project=project, workspace=project.workspace)
    if subscribe:
        IssueSubscriber.objects.create(issue=issue, subscriber=user, project=project, workspace=project.workspace)
    return issue


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Stats", identifier="STA", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, workspace=workspace, role=20)
    return project


@pytest.fixture
def data(db, workspace, project, create_user):
    """Two issues: one labelled, urgent and in the current sprint; one without any of those."""
    now = timezone.now()
    cycle = Cycle.objects.create(
        name="Sprint",
        project=project,
        workspace=workspace,
        owned_by=create_user,
        start_date=now - timedelta(days=1),
        end_date=now + timedelta(days=7),
    )
    label = Label.objects.create(name="bug", project=project, workspace=workspace)
    inside = _issue("inside", project, create_user, priority="urgent", subscribe=True)
    _issue("outside", project, create_user, priority="low", subscribe=True)
    IssueLabel.objects.create(issue=inside, label=label, project=project, workspace=workspace)
    CycleIssue.objects.create(issue=inside, cycle=cycle, project=project, workspace=workspace)
    return {"cycle": cycle, "label": label}


@pytest.mark.contract
class TestUserStatsRichFilters:
    def _get(self, client, workspace, user, expression=None):
        params = {"filters": json.dumps(expression)} if expression else {}
        response = client.get(STATS_URL.format(slug=workspace.slug, user_id=user.id), params)
        assert response.status_code == 200, response.data
        return response.data

    @pytest.mark.django_db
    def test_without_filters_counts_everything(self, session_client, workspace, create_user, data):
        stats = self._get(session_client, workspace, create_user)

        assert stats["assigned_issues"] == 2
        assert stats["created_issues"] == 2
        assert stats["subscribed_issues"] == 2

    @pytest.mark.django_db
    @pytest.mark.parametrize("key", ["cycle", "label", "priority"])
    def test_every_metric_follows_the_filter(self, session_client, workspace, create_user, data, key):
        expression = {
            "cycle": {"cycle_id__in": str(data["cycle"].id)},
            "label": {"label_id__in": str(data["label"].id)},
            "priority": {"priority__exact": "urgent"},
        }[key]

        stats = self._get(session_client, workspace, create_user, expression)

        assert stats["assigned_issues"] == 1
        assert stats["created_issues"] == 1
        assert stats["pending_issues"] == 1
        assert stats["subscribed_issues"] == 1
        assert [row["priority"] for row in stats["priority_distribution"]] == ["urgent"]
        assert sum(row["state_count"] for row in stats["state_distribution"]) <= 1

    @pytest.mark.django_db
    def test_filter_that_matches_nothing_empties_the_cycles(self, session_client, workspace, create_user, data):
        stats = self._get(session_client, workspace, create_user, {"priority__exact": "medium"})

        assert stats["assigned_issues"] == 0
        assert list(stats["present_cycles"]) == []
