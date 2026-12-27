/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Logo } from "@plane/blocks/emoji-icon-picker";
// hooks
import { useProject } from "@/hooks/store/use-project";

/** The heading above the rows of one project, in a spreadsheet that lists several projects. */
export const SpreadsheetProjectRow = observer(function SpreadsheetProjectRow(props: { projectId?: string | null }) {
  const { getProjectById } = useProject();
  const project = getProjectById(props.projectId);

  return (
    <tr data-group-row>
      <td colSpan={100} className="h-9 border-b-[0.5px] border-subtle bg-layer-1">
        {/* stays in view while the columns scroll sideways */}
        <div className="sticky start-0 inline-flex items-center gap-2 px-4 text-body-xs-medium text-primary">
          {project?.logo_props && <Logo logo={project.logo_props} size={14} />}
          <span>{project?.name}</span>
        </div>
      </td>
    </tr>
  );
});
