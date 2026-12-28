/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// hooks
import { CyclesOutline } from "@makeplane/propel/icons";
import { RichMessage } from "@/components/issues/rich-message";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";
// icons

type TIssueCycleActivity = { activityId: string; ends: "top" | "bottom" | undefined };

export const IssueCycleActivity = observer(function IssueCycleActivity(props: TIssueCycleActivity) {
  const { activityId, ends } = props;
  // hooks
  const {
    activity: { getActivityById },
  } = useIssueDetail();

  const activity = getActivityById(activityId);

  if (!activity) return <></>;
  return (
    <IssueActivityBlockComponent
      icon={<CyclesOutline className="h-4 w-4 flex-shrink-0 text-secondary" />}
      activityId={activityId}
      ends={ends}
    >
      <RichMessage
        i18nKey={`ui.issues.activity.cycle_${
          activity.verb === "created" ? "added" : activity.verb === "updated" ? "set" : "removed"
        }`}
        values={{
          value: (
            <a
              href={`/${activity.workspace_detail?.slug}/projects/${activity.project}/cycles/${
                activity.verb === "created" || activity.verb === "updated"
                  ? activity.new_identifier
                  : activity.old_identifier
              }`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 truncate font-medium text-primary hover:underline"
            >
              <span className="truncate">{activity.new_value}</span>
            </a>
          ),
        }}
      />
    </IssueActivityBlockComponent>
  );
});
