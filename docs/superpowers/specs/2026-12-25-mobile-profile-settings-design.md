# Profile settings on phones

Status: approach approved by the user on 2026-12-25 (approach 1).

## Intent

Projia can now be installed on phones, so people open the profile settings pages there (for example to
turn on notifications). At 390px the 250px settings sidebar stays next to the content and leaves about
60px for it. Every profile settings page must be readable at phone width, in RTL and LTR.

## Goals and non-goals

- Below 768px (`md`, the breakpoint workspace and project settings use) the menu and the content never share a row.
- Tablet and desktop (768px and up) look and behave as before.
- Not in scope: the profile settings modal (already responsive), and the workspace and project settings menus.
- No feature flag: this is a layout fix, not a new capability.

## Approaches

1. **Menu button above the content** (chosen): the pattern workspace and project settings use. Consistent, no new routes.
2. A select list, as in the profile settings modal: little code, but the workspace links get squeezed under it and it always takes height.
3. The menu as its own first screen with a back button: most app-like, but needs a new route and differs from other settings.

## Design

- A bar above the content, only below `md`: a menu button, then the name of the current page.
- The button opens the existing sidebar (user header, sections, workspaces, create workspace, invitations)
  over the content, scrolling if it is taller than the screen.
- The menu closes when an item is chosen, on a press outside it, or with Escape.
- Its open state is local to the page. It does not use the app sidebar's `sidebarCollapsed`, so it never
  opens by itself.
- The menu opens from the start edge, so it stays on screen in both directions.
- Below `md` the content takes the full width and drops the large outer padding.
