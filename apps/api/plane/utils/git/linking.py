# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Work item (Issue) <-> git object linking.

Identifiers are extracted only against projects that are actually mapped to the
repository, so ``UTF-8`` in a commit message never produces a link. Git author
names and emails are stored as text; they are never resolved to internal users.
"""

# Python imports
import re
from typing import Iterable, List

# Module imports
from plane.db.models import GitProjectMapping, GitWorkItemLink, Issue


def project_identifiers(workspace_id, repository) -> List[str]:
    return list(
        GitProjectMapping.objects.filter(
            workspace_id=workspace_id,
            repository=repository,
            is_active=True,
            project__deleted_at__isnull=True,
        )
        .values_list("project__identifier", flat=True)
        .distinct()
    )


def extract_work_item_refs(texts: Iterable[str], identifiers: Iterable[str]):
    """Return ``{(project_identifier, sequence_number)}`` found in the texts."""
    identifiers = [identifier for identifier in identifiers if identifier]
    if not identifiers:
        return set()
    alternation = "|".join(re.escape(identifier) for identifier in sorted(identifiers, key=len, reverse=True))
    pattern = re.compile(rf"(?<![A-Za-z0-9])({alternation})-(\d+)(?![A-Za-z0-9])", re.IGNORECASE)
    upper = {identifier.upper(): identifier for identifier in identifiers}
    found = set()
    for text in texts:
        if not text:
            continue
        for match in pattern.finditer(str(text)):
            identifier = upper.get(match.group(1).upper())
            if identifier:
                found.add((identifier, int(match.group(2))))
    return found


def link_work_items(
    *,
    workspace_id,
    repository,
    kind: str,
    external_id: str,
    title: str = "",
    url: str = "",
    state: str = "",
    texts: Iterable[str] = (),
    branch_name: str = "",
    target_branch: str = "",
    source: str = "auto",
    metadata: dict = None,
    work_item: Issue = None,
) -> List[GitWorkItemLink]:
    """Create or refresh links between work items and a git object.

    ``work_item`` is an explicit target (for example the task a branch was created
    from); it is linked even when its identifier is missing from the texts, as long
    as its project is mapped to the repository.

    Idempotent: the unique constraint on (work_item, repository, kind,
    external_id) keeps repeated webhook deliveries from duplicating links.
    """
    if not external_id:
        return []
    title = (title or "")[:512]
    mappings = list(
        GitProjectMapping.objects.filter(
            workspace_id=workspace_id,
            repository=repository,
            is_active=True,
            project__deleted_at__isnull=True,
        ).select_related("project")
    )
    identifiers = {mapping.project.identifier: mapping.project for mapping in mappings}
    mapped_project_ids = {mapping.project_id for mapping in mappings}
    refs = extract_work_item_refs(texts, identifiers.keys())

    targets = []
    for identifier, number in refs:
        project = identifiers.get(identifier)
        if project is None:
            continue
        found = Issue.objects.filter(
            workspace_id=workspace_id,
            project=project,
            sequence_id=number,
            deleted_at__isnull=True,
        ).first()
        if found is not None:
            targets.append(found)
    if (
        work_item is not None
        and work_item.workspace_id == workspace_id
        and work_item.project_id in mapped_project_ids
        and work_item.deleted_at is None
    ):
        targets.append(work_item)
    if not targets:
        return []

    links = []
    linked_ids = set()
    for target in targets:
        if target.id in linked_ids:
            continue
        linked_ids.add(target.id)
        link, created = GitWorkItemLink.objects.update_or_create(
            work_item=target,
            repository=repository,
            kind=kind,
            external_id=external_id,
            defaults={
                "workspace_id": workspace_id,
                "project_id": target.project_id,
                "title": title,
                "url": url or "",
                "state": state or "",
                "branch_name": branch_name or "",
                "target_branch": target_branch or "",
                "source": source,
                "metadata": metadata or {},
            },
        )
        if not created:
            # Manual links keep their user-curated title; state still follows the provider.
            fields = ["state", "url", "updated_at"]
            if link.source == "auto":
                link.title = title or link.title
                link.branch_name = branch_name or link.branch_name
                link.target_branch = target_branch or link.target_branch
                fields.extend(["title", "branch_name", "target_branch"])
            link.save(update_fields=fields)
        links.append(link)
    return links
