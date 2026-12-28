/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane web components
import { useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { useActiveProjectScope } from "@/components/navigation/active-project-scope";
import { observer } from "mobx-react";
// hooks
import { useAnalytics } from "@/hooks/store/use-analytics";
import { useProject } from "@/hooks/store/use-project";
// components
import { ProjectSelect } from "./select/project";

const AnalyticsFilterActions = observer(function AnalyticsFilterActions() {
  const { selectedProjects, updateSelectedProjects } = useAnalytics();
  const { workspaceSlug } = useParams();
  const { activeProjectId } = useActiveProjectScope(workspaceSlug?.toString());
  // the top bar's project sets the filter; without one, what was picked here stays
  const scopedRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeProjectId) updateSelectedProjects([activeProjectId]);
    else if (scopedRef.current) updateSelectedProjects([]);
    scopedRef.current = activeProjectId;
  }, [activeProjectId, updateSelectedProjects]);
  const { joinedProjectIds } = useProject();
  return (
    <div className="flex items-center justify-end gap-2">
      <ProjectSelect
        value={selectedProjects}
        onChange={(val) => {
          updateSelectedProjects(val ?? []);
        }}
        projectIds={joinedProjectIds}
      />
      {/* <DurationDropdown
        buttonVariant="border-with-text"
        value={selectedDuration}
        onChange={(val) => {
          updateSelectedDuration(val);
        }}
        dropdownArrow
      /> */}
    </div>
  );
});

export default AnalyticsFilterActions;
