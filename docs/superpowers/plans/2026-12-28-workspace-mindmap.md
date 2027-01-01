# Workspace Mind Maps Implementation Plan

**Goal:** a main-menu page listing every mind map, workspace-level maps, and a scope select on a map.
**Spec:** docs/superpowers/specs/2026-12-28-workspace-mindmap-design.md
**Execution:** inline, in this session.

## Task 1: API (test first: `plane/tests/contract/app/test_workspace_mindmap_app.py`)

- `MindMap`, `MindMapNode`, `MindMapLink` move to `WorkspaceBaseModel` (project nullable) + migration `0182`.
- Flag `workspace_mindmap` (billing migration `0069`), `workspace_mindmap_rejection()`.
- Routes `workspaces/<slug>/mindmaps/…` (list, detail, nodes, links) reuse the project views; admins and members only.
- `POST …/<id>/move/ {"project_id": uuid | null}` on both route families.
- Maps serialize `project_id` and `is_locked` (a node has a module, a work item or assignees).
- Workspace maps refuse module, work item and task node input; assignees must be workspace members.

## Task 2: Web

- Types and `MindmapService`: `projectId: string | null`, `move()`.
- Canvas, node card and toolbar hide project features when there is no project.
- Shared `MindmapList` and `MindmapView` (title bar + `MindmapScopeSelect`), used by project and workspace pages.
- Routes `:workspaceSlug/mindmaps[/:mindmapId]`, app rail entry, translations in both locale folders.

## Review Focus

- Moving to a project the user cannot write to, or one with mind maps off: refused.
- A project map URL after the map moved away: 404, and the page that moved it navigates to the new URL.
- Workspace list hides maps of projects the user is not in, and of archived projects.
- Project → workspace with unlinked task nodes: refused.
- Guests: no workspace list, no workspace maps.
