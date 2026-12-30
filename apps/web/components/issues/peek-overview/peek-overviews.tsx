/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { lazy, Suspense } from "react";
import { observer } from "mobx-react";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";

const IssuePeekOverview = lazy(() =>
  import("@/components/issues/peek-overview").then((module) => ({ default: module.IssuePeekOverview }))
);

export const HomePeekOverviewsRoot = observer(function HomePeekOverviewsRoot() {
  const { peekIssue } = useIssueDetail();

  return peekIssue ? (
    <Suspense
      fallback={
        <div className="absolute end-0 top-0 bottom-0 z-[25] w-full border-s border-subtle bg-surface-1 md:w-[50%]" />
      }
    >
      <IssuePeekOverview />
    </Suspense>
  ) : null;
});
