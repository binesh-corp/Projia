/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { CalendarOutline } from "@makeplane/propel/icons";
// hooks
import { renderFormattedDate } from "@plane/utils";
import { RichMessage } from "@/components/issues/rich-message";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useUserProfile } from "@/hooks/store/user";
// components
import { IssueActivityBlockComponent, IssueLink } from "./";
// helpers

type TIssueTargetDateActivity = { activityId: string; showIssue?: boolean; ends: "top" | "bottom" | undefined };

export const IssueTargetDateActivity = observer(function IssueTargetDateActivity(props: TIssueTargetDateActivity) {
  const { activityId, showIssue = true, ends } = props;
  // hooks
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const { calendarSystem } = useUserProfile();

  const activity = getActivityById(activityId);

  if (!activity) return <></>;
  return (
    <IssueActivityBlockComponent
      icon={<CalendarOutline width={14} height={14} className="text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      <RichMessage
        i18nKey={`ui.issues.activity.due_date_${activity.new_value ? "set" : "removed"}${showIssue ? "_issue" : ""}`}
        values={{
          value: activity.new_value ? (
            <span className="font-medium text-primary">
              {renderFormattedDate(activity.new_value, undefined, calendarSystem)}
            </span>
          ) : null,
          issue: <IssueLink activityId={activityId} />,
        }}
      />
    </IssueActivityBlockComponent>
  );
});
