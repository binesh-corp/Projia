/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useTranslation } from "@plane/i18n";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
// components
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppSidebarToggleButton } from "@/components/sidebar/sidebar-toggle-button";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
// local
import { useIsChatArea } from "./use-is-chat-area";

export const ChatHeader = observer(function ChatHeader({ labelKey = "chat.menu" }: { labelKey?: string }) {
  const { t } = useTranslation();
  const { sidebarCollapsed } = useAppTheme();
  // elsewhere the app header already offers it, next to the side bar
  const isChatArea = useIsChatArea();
  return (
    <Header>
      <Header.LeftItem>
        {/* brings a closed chat list back */}
        {isChatArea && sidebarCollapsed && <AppSidebarToggleButton />}
        <Breadcrumbs>
          <Breadcrumbs.Item component={<BreadcrumbLink label={t(labelKey)} />} />
        </Breadcrumbs>
      </Header.LeftItem>
    </Header>
  );
});
