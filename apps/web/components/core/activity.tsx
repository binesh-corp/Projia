/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment, useEffect } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { useTranslation } from "@plane/i18n";
// store hooks
// icons
import {
  ArchiveOutline,
  AttachOutline,
  CalendarOutline,
  ChatOutline,
  CyclesOutline,
  DuplicateOfOutline,
  EpicOutline,
  EstimateOutline,
  GridOutline,
  IntakeOutline,
  LabelsOutline,
  LinkOutline,
  MembersOutline,
  ModuleOutline,
  PriorityMedium,
  RelatesToOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
import { BlockedIcon, BlockerIcon } from "@plane/blocks/icons";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { IIssueActivity } from "@plane/types";
import { renderFormattedDate, generateWorkItemLink, capitalizeFirstLetter } from "@plane/utils";
import type { CalendarSystem } from "@plane/blocks/property-select";
import { CycleDatesMessage } from "@/components/issues/cycle-dates-message";
// helpers
import { WorkItemChangeMessage } from "@/components/issues/issue-detail/issue-activity/change-message";
import { useLabel } from "@/hooks/store/use-label";
import { useUserProfile } from "@/hooks/store/user";
import { usePlatformOS } from "@/hooks/use-platform-os";
// types

export function IssueLink({ activity }: { activity: IIssueActivity }) {
  // router params
  const { workspaceSlug } = useParams();
  const { isMobile } = usePlatformOS();
  const { t } = useTranslation();

  const workItemLink = generateWorkItemLink({
    workspaceSlug: workspaceSlug?.toString() ?? activity.workspace_detail?.slug,
    projectId: activity?.project,
    issueId: activity?.issue,
    projectIdentifier: activity?.project_detail?.identifier,
    sequenceId: activity?.issue_detail?.sequence_id,
  });

  return (
    <Tooltip
      label={activity?.issue_detail ? activity.issue_detail.name : t("ui.content.activity.work_item_deleted")}
      layout="stacked"
      disabled={isMobile}
    >
      {activity?.issue_detail ? (
        <a
          aria-disabled={activity.issue === null}
          href={workItemLink}
          target={activity.issue === null ? "_self" : "_blank"}
          rel={activity.issue === null ? "" : "noopener noreferrer"}
          className="inline items-center gap-1 font-medium text-primary hover:underline"
        >
          <span className="whitespace-nowrap">{`${activity.project_detail.identifier}-${activity.issue_detail.sequence_id}`}</span>{" "}
          <span className="font-regular break-all">{activity.issue_detail?.name}</span>
        </a>
      ) : (
        <span className="inline-flex items-center gap-1 font-medium whitespace-nowrap text-primary">
          {` ${t("ui.content.activity.a_work_item")} `}
        </span>
      )}
    </Tooltip>
  );
}

function UserLink({ activity }: { activity: IIssueActivity }) {
  // router params
  const { workspaceSlug } = useParams();

  return (
    <a
      href={`/${workspaceSlug ?? activity.workspace_detail?.slug}/profile/${
        activity.new_identifier ?? activity.old_identifier
      }`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center font-medium text-primary hover:underline"
    >
      {activity.new_value && activity.new_value !== "" ? activity.new_value : activity.old_value}
    </a>
  );
}

const LabelPill = observer(function LabelPill({ labelId, workspaceSlug }: { labelId: string; workspaceSlug: string }) {
  // store hooks
  const { workspaceLabels, fetchWorkspaceLabels } = useLabel();

  useEffect(() => {
    if (!workspaceLabels) fetchWorkspaceLabels(workspaceSlug);
  }, [fetchWorkspaceLabels, workspaceLabels, workspaceSlug]);

  return (
    <span
      className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
      style={{
        backgroundColor: workspaceLabels?.find((l) => l.id === labelId)?.color ?? "#000000",
      }}
      aria-hidden="true"
    />
  );
});

/**
 * One whole activity sentence. The links and values inside it are passed as `parts`, so each
 * language decides the word order.
 */
function Sentence({ id, parts = {} }: { id: string; parts?: Record<string, React.ReactNode> }) {
  const { t } = useTranslation();
  const markers = Object.fromEntries(Object.keys(parts).map((name) => [name, `\u0000${name}\u0000`]));
  const chunks = t(`ui.content.activity.${id}`, markers).split("\u0000");

  return (
    <>
      {chunks.map((chunk, index) => (
        // the chunks of a sentence never reorder
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={index}>{index % 2 ? parts[chunk] : chunk}</Fragment>
      ))}
    </>
  );
}

/** A sentence with a second form that also names the work item. */
function IssueSentence(props: {
  id: string;
  activity: IIssueActivity;
  showIssue: boolean;
  parts?: Record<string, React.ReactNode>;
}) {
  const { id, activity, showIssue, parts } = props;

  return (
    <Sentence
      id={showIssue ? `${id}_on` : id}
      parts={showIssue ? { ...parts, issue: <IssueLink activity={activity} /> } : parts}
    />
  );
}

const INBOX_ACTIVITY_IDS: Record<string, string> = {
  "-1": "intake_declined",
  "0": "intake_snoozed",
  "1": "intake_accepted",
  "2": "intake_duplicate",
};

// oxlint-disable-next-line unicorn/prefer-set-has -- a short list, searched once per row
const PRIORITIES = ["urgent", "high", "medium", "low", "none"];

function PriorityName({ value }: { value: string | null | undefined }) {
  const { t } = useTranslation();
  const priority = value || "none";

  return (
    <span className="font-medium text-primary">
      {PRIORITIES.includes(priority) ? t(priority) : capitalizeFirstLetter(priority)}
    </span>
  );
}

function LinkWord({ href }: { href: string | null | undefined }) {
  const { t } = useTranslation();

  return (
    <a
      href={`${href}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
    >
      {t("ui.content.activity.link_word")}
    </a>
  );
}

function EntityLink({ href, name }: { href: string; name: string | null | undefined }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline items-center gap-1 font-medium text-primary hover:underline"
    >
      <span className="break-all">{name}</span>
    </a>
  );
}

function LabelChip(props: { labelId: string; workspaceSlug: string; name: string | null | undefined }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-strong px-2 py-0.5 text-caption-sm-regular">
      <LabelPill labelId={props.labelId} workspaceSlug={props.workspaceSlug} />
      <span className="line-clamp-1 flex-shrink font-medium break-all text-primary">{props.name}</span>
    </span>
  );
}

const Value = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium whitespace-nowrap text-primary">{children}</span>
);

// `calendarSystem` is optional so the many `message` implementations that render no date keep their
// existing single-argument shape; only the date-field entries consume it.
const activityDetails: {
  [key: string]: {
    message: (
      activity: IIssueActivity,
      showIssue: boolean,
      workspaceSlug: string,
      calendarSystem?: CalendarSystem
    ) => React.ReactNode;
    icon: React.ReactNode;
  };
} = {
  assignees: {
    message: (activity, showIssue) => (
      <IssueSentence
        id={activity.old_value === "" ? "assignee_added" : "assignee_removed"}
        activity={activity}
        showIssue={showIssue}
        parts={{ user: <UserLink activity={activity} /> }}
      />
    ),

    icon: <MembersOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  archived_at: {
    message: (activity) => (
      <Sentence
        id={activity.new_value === "restore" ? "restored" : "archived"}
        parts={{ issue: <IssueLink activity={activity} /> }}
      />
    ),

    icon: <ArchiveOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  attachment: {
    message: (activity, showIssue) => (
      <IssueSentence
        id={activity.verb === "created" ? "attachment_added" : "attachment_removed"}
        activity={activity}
        showIssue={showIssue}
      />
    ),

    icon: <AttachOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  description: {
    message: (activity, showIssue) => (
      <IssueSentence id="description_updated" activity={activity} showIssue={showIssue} />
    ),

    icon: <ChatOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  estimate_point: {
    message: (activity, showIssue) => (
      <IssueSentence
        id={activity.new_value ? "estimate_set" : "estimate_removed"}
        activity={activity}
        showIssue={showIssue}
        parts={activity.new_value ? { value: activity.new_value } : undefined}
      />
    ),

    icon: <EstimateOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  issue: {
    message: (activity) => (
      <Sentence
        id={activity.verb === "created" ? "created" : activity.verb === "converted" ? "converted_to_epic" : "deleted"}
        parts={{ issue: <IssueLink activity={activity} /> }}
      />
    ),

    icon: <WorkItemsOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  epic: {
    message: (activity) => (
      <Sentence
        id={
          activity.verb === "created" ? "created" : activity.verb === "converted" ? "converted_to_work_item" : "deleted"
        }
        parts={{ issue: <IssueLink activity={activity} /> }}
      />
    ),

    icon: <EpicOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  labels: {
    message: (activity, showIssue, workspaceSlug) => {
      const isAdded = activity.old_value === "";

      return (
        <span className="overflow-hidden">
          <IssueSentence
            id={isAdded ? "label_added" : "label_removed"}
            activity={activity}
            showIssue={showIssue}
            parts={{
              label: (
                <LabelChip
                  labelId={(isAdded ? activity.new_identifier : activity.old_identifier) ?? ""}
                  workspaceSlug={workspaceSlug}
                  name={isAdded ? activity.new_value : activity.old_value}
                />
              ),
            }}
          />
        </span>
      );
    },

    icon: <LabelsOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  link: {
    message: (activity, showIssue) => {
      const isCreated = activity.verb === "created";

      return (
        <IssueSentence
          id={isCreated ? "link_added" : activity.verb === "updated" ? "link_updated" : "link_removed"}
          activity={activity}
          showIssue={showIssue}
          parts={{ link: <LinkWord href={isCreated ? activity.new_value : activity.old_value} /> }}
        />
      );
    },

    icon: <LinkOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  cycles: {
    message: (activity, showIssue, workspaceSlug) => {
      const cycleHref = (cycleId: string | null | undefined) =>
        `/${workspaceSlug}/projects/${activity.project}/cycles/${cycleId}`;
      const issue = <IssueLink activity={activity} />;

      if (activity.verb === "created")
        return (
          <Sentence
            id={showIssue ? "cycle_added_on" : "cycle_added"}
            parts={{
              issue,
              cycle: <EntityLink href={cycleHref(activity.new_identifier)} name={activity.new_value} />,
            }}
          />
        );
      if (activity.verb === "updated")
        return (
          <Sentence
            id="cycle_set"
            parts={{ cycle: <EntityLink href={cycleHref(activity.new_identifier)} name={activity.new_value} /> }}
          />
        );
      return (
        <Sentence
          id="cycle_removed"
          parts={{ issue, cycle: <EntityLink href={cycleHref(activity.old_identifier)} name={activity.old_value} /> }}
        />
      );
    },

    icon: <CyclesOutline height={12} width={12} className="text-secondary" aria-hidden="true" />,
  },
  cycle_dates: {
    message: (activity) => (
      <CycleDatesMessage cycle={activity.comment} oldValue={activity.old_value} newValue={activity.new_value} />
    ),
    icon: <CalendarOutline height={12} width={12} className="text-secondary" aria-hidden="true" />,
  },
  modules: {
    message: (activity, showIssue, workspaceSlug) => {
      const moduleHref = (moduleId: string | null | undefined) =>
        `/${workspaceSlug}/projects/${activity.project}/modules/${moduleId}`;
      const issue = <IssueLink activity={activity} />;

      if (activity.verb === "created")
        return (
          <Sentence
            id={showIssue ? "module_added_on" : "module_added"}
            parts={{
              issue,
              module: <EntityLink href={moduleHref(activity.new_identifier)} name={activity.new_value} />,
            }}
          />
        );
      if (activity.verb === "updated")
        return (
          <Sentence
            id="module_set"
            parts={{ module: <EntityLink href={moduleHref(activity.new_identifier)} name={activity.new_value} /> }}
          />
        );
      return (
        <Sentence
          id="module_removed"
          parts={{ issue, module: <EntityLink href={moduleHref(activity.old_identifier)} name={activity.old_value} /> }}
        />
      );
    },

    icon: <ModuleOutline className="h-3 w-3 !text-secondary" aria-hidden="true" />,
  },
  name: {
    message: (activity, showIssue) => (
      <IssueSentence
        id="title_set"
        activity={activity}
        showIssue={showIssue}
        parts={{ title: <span className="break-all">{activity.new_value}</span> }}
      />
    ),

    icon: <ChatOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  parent: {
    message: (activity, showIssue) => (
      <IssueSentence
        id={activity.new_value ? "parent_set" : "parent_removed"}
        activity={activity}
        showIssue={showIssue}
        parts={{ parent: <Value>{activity.new_value || activity.old_value}</Value> }}
      />
    ),

    icon: <MembersOutline className="h-3 w-3 !text-secondary" aria-hidden="true" />,
  },
  priority: {
    message: (activity, showIssue) => (
      <IssueSentence
        id="priority_set"
        activity={activity}
        showIssue={showIssue}
        parts={{ priority: <PriorityName value={activity.new_value} /> }}
      />
    ),

    icon: <PriorityMedium width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  relates_to: {
    message: (activity, showIssue) => {
      if (activity.old_value === "")
        return (
          <Sentence
            id={showIssue ? "relates_added_on" : "relates_added"}
            parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.new_value}</Value> }}
          />
        );
      return (
        <Sentence
          id={showIssue ? "relation_removed_on" : "relation_removed"}
          parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.old_value}</Value> }}
        />
      );
    },

    icon: <RelatesToOutline height="12" width="12" className="text-secondary" />,
  },
  blocking: {
    message: (activity, showIssue) => {
      if (activity.old_value === "")
        return (
          <Sentence
            id={showIssue ? "blocking_added_on" : "blocking_added"}
            parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.new_value}</Value> }}
          />
        );
      return (
        <Sentence
          id={showIssue ? "blocking_removed_on" : "blocking_removed"}
          parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.old_value}</Value> }}
        />
      );
    },

    icon: <BlockerIcon height="12" width="12" className="text-secondary" />,
  },
  blocked_by: {
    message: (activity, showIssue) => {
      if (activity.old_value === "")
        return (
          <Sentence
            id={showIssue ? "blocked_by_added_on" : "blocked_by_added"}
            parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.new_value}</Value> }}
          />
        );
      return (
        <Sentence
          id={showIssue ? "blocked_by_removed_on" : "blocked_by_removed"}
          parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.old_value}</Value> }}
        />
      );
    },

    icon: <BlockedIcon height="12" width="12" className="text-secondary" />,
  },
  duplicate: {
    message: (activity, showIssue) => {
      if (activity.old_value === "")
        return (
          <Sentence
            id={showIssue ? "duplicate_added_on" : "duplicate_added"}
            parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.new_value}</Value> }}
          />
        );
      return (
        <Sentence
          id={showIssue ? "duplicate_removed_on" : "duplicate_removed"}
          parts={{ issue: <IssueLink activity={activity} />, target: <Value>{activity.old_value}</Value> }}
        />
      );
    },

    icon: <DuplicateOfOutline width={12} height={12} className="text-secondary" />,
  },
  state: {
    message: (activity, showIssue) => (
      <IssueSentence
        id="state_set"
        activity={activity}
        showIssue={showIssue}
        parts={{ state: <span className="font-medium break-all text-primary">{activity.new_value}</span> }}
      />
    ),

    icon: <GridOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  start_date: {
    message: (activity, showIssue, workspaceSlug, calendarSystem) => (
      <IssueSentence
        id={activity.new_value ? "start_date_set" : "start_date_removed"}
        activity={activity}
        showIssue={showIssue}
        parts={
          activity.new_value
            ? { date: <Value>{renderFormattedDate(activity.new_value, undefined, calendarSystem)}</Value> }
            : undefined
        }
      />
    ),

    icon: <CalendarOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  target_date: {
    message: (activity, showIssue, workspaceSlug, calendarSystem) => (
      <IssueSentence
        id={activity.new_value ? "due_date_set" : "due_date_removed"}
        activity={activity}
        showIssue={showIssue}
        parts={
          activity.new_value
            ? { date: <Value>{renderFormattedDate(activity.new_value, undefined, calendarSystem)}</Value> }
            : undefined
        }
      />
    ),

    icon: <CalendarOutline width={12} height={12} className="text-secondary" aria-hidden="true" />,
  },
  inbox: {
    message: (activity, showIssue) => (
      <IssueSentence
        id={INBOX_ACTIVITY_IDS[activity.verb] ?? "intake_updated"}
        activity={activity}
        showIssue={showIssue}
      />
    ),

    icon: <IntakeOutline className="size-3 text-secondary" aria-hidden="true" />,
  },
  ...Object.fromEntries(
    ["worklog", "worklog_description", "estimate_value", "spend", "technical_notes", "agent_instructions"].map(
      (field) => [
        field,
        {
          message: (activity: IIssueActivity, showIssue: boolean) => (
            <>
              <WorkItemChangeMessage change={activity} />
              {showIssue && (
                <>
                  {" "}
                  <IssueLink activity={activity} />
                </>
              )}
            </>
          ),
          icon: <EstimateOutline className="size-3 text-secondary" aria-hidden="true" />,
        },
      ]
    )
  ),
};

export function ActivityIcon({ activity }: { activity: IIssueActivity }) {
  return <>{activityDetails[activity.field as keyof typeof activityDetails]?.icon}</>;
}

type ActivityMessageProps = {
  activity: IIssueActivity;
  showIssue?: boolean;
};

// Wrapped in `observer` because the profile store loads asynchronously: without a subscription this
// component reads `calendarSystem` once and would keep rendering Gregorian dates if the profile
// landed after the activity list mounted.
export const ActivityMessage = observer(function ActivityMessage({
  activity,
  showIssue = false,
}: ActivityMessageProps) {
  // router params
  const { workspaceSlug } = useParams();
  const { calendarSystem } = useUserProfile();
  const activityField = activity.field ?? "issue";

  return (
    <>
      {activityDetails[activityField as keyof typeof activityDetails]?.message(
        activity,
        showIssue,
        workspaceSlug ? workspaceSlug.toString() : (activity.workspace_detail?.slug ?? ""),
        calendarSystem
      )}
    </>
  );
});
