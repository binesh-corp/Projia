/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronRightOutline, MenuOutline } from "@makeplane/propel/icons";
// plane imports
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { PROFILE_SETTINGS } from "@plane/constants";
import { useOutsideClickDetector } from "@plane/hooks";
import { useTranslation } from "@plane/i18n";
import type { TProfileSettingsTabs } from "@plane/types";
// local imports
import { ProfileSettingsSidebarRoot } from "./sidebar";

type Props = {
  activeTab: TProfileSettingsTabs;
  updateActiveTab: (tab: TProfileSettingsTabs) => void;
};

/** Below `md` the profile settings sidebar would leave the page no room, so it opens from this bar. */
export function ProfileSettingsMobileNav(props: Props) {
  const { activeTab, updateActiveTab } = props;
  // Kept here rather than in the app sidebar's collapsed state, so the menu never opens by itself.
  const [isOpen, setIsOpen] = useState(false);
  // refs
  const menuRef = useRef<HTMLDivElement>(null);
  // translation
  const { t } = useTranslation();

  useOutsideClickDetector(menuRef, () => setIsOpen(false), false, isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  return (
    <div className="flex shrink-0 items-center gap-4 border-b border-subtle px-4 py-3 md:hidden">
      <div ref={menuRef} className="relative">
        <IconButton
          variant="secondary"
          size="sm"
          icon={<Icon icon={MenuOutline} />}
          aria-label={t("profile_settings")}
          aria-expanded={isOpen}
          onClick={() => setIsOpen((open) => !open)}
        />
        {isOpen && (
          <div className="absolute start-0 top-10 z-50 flex">
            <ProfileSettingsSidebarRoot
              activeTab={activeTab}
              className="shadow-lg max-h-[70vh] w-[250px] rounded-lg border border-subtle"
              updateActiveTab={(tab) => {
                setIsOpen(false);
                updateActiveTab(tab);
              }}
            />
          </div>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <ChevronRightOutline className="size-4 shrink-0 text-tertiary rtl:rotate-180" />
        <span className="truncate text-body-xs-medium text-secondary">{t(PROFILE_SETTINGS[activeTab].i18n_label)}</span>
      </div>
    </div>
  );
}
