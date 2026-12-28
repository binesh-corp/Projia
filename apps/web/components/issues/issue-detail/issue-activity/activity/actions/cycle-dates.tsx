/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { CalendarOutline } from "@makeplane/propel/icons";
// hooks
import { CycleDatesMessage } from "@/components/issues/cycle-dates-message";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
// components
import { IssueActivityBlockComponent } from "./";

type TIssueCycleDatesActivity = { activityId: string; ends: "top" | "bottom" | undefined };

export const IssueCycleDatesActivity = observer(function IssueCycleDatesActivity(props: TIssueCycleDatesActivity) {
  const { activityId, ends } = props;
  // hooks
  const {
    activity: { getActivityById },
  } = useIssueDetail();

  const activity = getActivityById(activityId);

  if (!activity) return <></>;
  return (
    <IssueActivityBlockComponent
      icon={<CalendarOutline width={14} height={14} className="text-secondary" aria-hidden="true" />}
      activityId={activityId}
      ends={ends}
    >
      <CycleDatesMessage cycle={activity.comment} oldValue={activity.old_value} newValue={activity.new_value} />
    </IssueActivityBlockComponent>
  );
});
