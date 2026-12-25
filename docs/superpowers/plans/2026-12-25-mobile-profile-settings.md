# Profile settings on phones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Profile settings pages are readable at 390px, in RTL and LTR.

**Architecture:** A new `ProfileSettingsMobileNav` renders the existing sidebar in a menu below `md`. The page hides its fixed sidebar below `md`.

**Spec:** `docs/superpowers/specs/2026-12-25-mobile-profile-settings-design.md`

## Global Constraints

- 768px and up looks and behaves as before.
- Open state is local; `sidebarCollapsed` is not used.
- The menu opens from the start edge.

## Review Focus

- A press on the menu button while the menu is open closes it (no close-then-reopen).
- Choosing the page you are already on closes the menu.
- A menu taller than the screen scrolls (browser check).
- In RTL the menu stays on screen (browser check).
- Long content on a page (tables, selects) does not widen the page at 390px (browser check of all five tabs).

## Task 1: Mobile menu and page layout

**Files:**

- Create: `apps/web/components/settings/profile/mobile-nav.tsx`
- Modify: `apps/web/app/(all)/settings/profile/[profileTabId]/page.tsx`
- Test: `apps/web/components/settings/profile/mobile-nav.test.tsx`

**Interfaces:** `ProfileSettingsMobileNav({ activeTab: TProfileSettingsTabs, updateActiveTab: (tab) => void })`

- [ ] Write tests: menu closed at first; button opens it (`aria-expanded`); choosing an item calls `updateActiveTab("notifications")` and closes; choosing the current page closes; second press on the button, outside press and Escape close; the bar shows the current page's name.
- [ ] Run `pnpm --filter=web test components/settings/profile/mobile-nav.test.tsx`; expect failure (module missing).
- [ ] Implement the component with `ProfileSettingsSidebarRoot` inside and `useOutsideClickDetector` on the wrapper around button and menu.
- [ ] Page: `flex-col md:flex-row`, sidebar `hidden md:flex`, content outer padding only from `md`.
- [ ] Run the tests; expect pass.
- [ ] Browser check at 390px and desktop, `fa` and `en`, all five tabs.
- [ ] Changelist `docs/superpowers/changelogs/2026-12-25-mobile-profile-settings.md` with a Persian PO reason; commit.
