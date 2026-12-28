# Workspace mind maps (approved 2026-12-28)

## Intent

One place in the workspace to see and create every mind map, whether it belongs to a project or not.

## Approaches

1. **Make `project` optional on the existing mind map models (chosen).** One model, one screen, maps can move between projects.
2. Separate workspace-level models. Touches less existing code, but duplicates everything and makes moving a map hard.

## Design

- A main menu entry "Mindmap" lists workspace maps and the maps of the projects the user is a member of, each with its project name.
- Next to the map's title, a select box: "Workspace" or one of the user's projects (with mind maps switched on). A project map also shows on that project's mind map page.
- A map bound to a module, a work item or an assignee is **locked**: the select box is disabled and says why.
- Workspace maps have no project features: fill from modules, create tasks, task nodes, module binding.
- Workspace maps assign workspace admins and members (added 2026-12-28). Assignees do not lock a workspace map; it can move to a project only if all of them are members of it.
- Workspace maps: workspace admins and members see and edit them; guests do not.
- New feature flag `workspace_mindmap`, on in every plan. It gates the menu, the workspace list and workspace maps.
  Project maps stay gated by `project_mindmap`.

## Non-goals

Sharing a map between several projects; public links; guest access.
