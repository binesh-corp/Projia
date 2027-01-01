/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
// local imports
import { WorkspaceMindmapsHeader } from "./header";

export default function WorkspaceMindmapsLayout() {
  return (
    <>
      <AppHeader header={<WorkspaceMindmapsHeader />} />
      <ContentWrapper className="flex flex-col overflow-hidden">
        <Outlet />
      </ContentWrapper>
    </>
  );
}
