/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
import { useEffect } from "react";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
import useSWR from "swr";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import type { IProject, IUserLite, IWorkspace } from "@plane/types";
import { EViewAccess } from "@plane/types";
import { SelectField } from "@makeplane/propel/components/select-field";
import { Switch } from "@makeplane/propel/components/switch";
import { Loader } from "@plane/blocks/skeleton";
// constants
import { PROJECT_DETAILS } from "@plane/constants";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";

const defaultValues: Partial<IProject> = {
  project_lead: null,
  default_assignee: null,
};

type TDefaultSettingItemProps = {
  title: string;
  description: string;
  children: ReactNode;
};

function DefaultSettingItem({ title, description, children }: TDefaultSettingItemProps) {
  return (
    <div className="flex items-center justify-between gap-x-2 px-4 py-3">
      <div className="flex flex-col gap-0.5">
        <h4 className="text-body-sm-medium">{title}</h4>
        <p className="text-body-2xs-regular text-tertiary">{description}</p>
      </div>
      <div className="w-full max-w-48 sm:max-w-72">{children}</div>
    </div>
  );
}

type TProjectSettingsMemberDefaultsProps = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectSettingsMemberDefaults = observer(function ProjectSettingsMemberDefaults(
  props: TProjectSettingsMemberDefaultsProps
) {
  const { workspaceSlug, projectId } = props;
  // plane hooks
  const { t } = useTranslation();
  // store hooks
  const { allowPermissions } = useUserPermissions();

  const { currentProjectDetails, fetchProjectDetails, updateProject } = useProject();
  // derived values
  const isAdmin = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    currentProjectDetails?.id
  );
  // form info
  const { reset, control } = useForm<IProject>({ defaultValues });
  // fetching user members
  useSWR(
    workspaceSlug && projectId ? PROJECT_DETAILS(workspaceSlug, projectId) : null,
    workspaceSlug && projectId ? () => fetchProjectDetails(workspaceSlug, projectId) : null
  );

  useEffect(() => {
    if (!currentProjectDetails) return;

    reset({
      ...currentProjectDetails,
      default_assignee:
        (currentProjectDetails.default_assignee as IUserLite)?.id ?? currentProjectDetails.default_assignee,
      project_lead: (currentProjectDetails.project_lead as IUserLite)?.id ?? currentProjectDetails.project_lead,
      workspace: (currentProjectDetails.workspace as IWorkspace).id,
    });
  }, [currentProjectDetails, reset]);

  const submitChanges = async (formData: Partial<IProject>) => {
    if (!workspaceSlug || !projectId) return;

    reset({
      ...currentProjectDetails,
      default_assignee:
        (currentProjectDetails?.default_assignee as IUserLite)?.id ?? currentProjectDetails?.default_assignee,
      project_lead: (currentProjectDetails?.project_lead as IUserLite)?.id ?? currentProjectDetails?.project_lead,
      ...formData,
    });

    await updateProject(workspaceSlug, projectId, {
      default_assignee:
        formData.default_assignee === "none"
          ? null
          : (formData.default_assignee ?? currentProjectDetails?.default_assignee),
      project_lead:
        formData.project_lead === "none" ? null : (formData.project_lead ?? currentProjectDetails?.project_lead),
    })
      .then(() => {
        setToast({
          title: `${t("success")}!`,
          type: "success",
          message: t("project_settings.general.toast.success"),
        });
      })
      .catch((err) => {
        console.error(err);
      });
  };

  const toggleGuestViewAllIssues = async (value: boolean) => {
    if (!workspaceSlug || !projectId) return;

    updateProject(workspaceSlug, projectId, {
      guest_view_all_features: value,
    })
      .then(() => {
        setToast({
          title: `${t("success")}!`,
          type: "success",
          message: t("project_settings.general.toast.success"),
        });
      })
      .catch((err) => {
        console.error(err);
      });
  };

  const updateViewAccessPolicy = async (
    data: Pick<Partial<IProject>, "default_view_access" | "members_can_change_view_access">
  ) => {
    if (!workspaceSlug || !projectId) return;

    try {
      await updateProject(workspaceSlug, projectId, data);
      setToast({
        title: `${t("success")}!`,
        type: "success",
        message: t("project_settings.general.toast.success"),
      });
    } catch (err) {
      console.error(err);
      setToast({ title: `${t("error")}!`, type: "error", message: t("something_went_wrong") });
    }
  };

  const viewAccessOptions = [
    { value: String(EViewAccess.PUBLIC), label: t("common.access.public") },
    { value: String(EViewAccess.PRIVATE), label: t("common.access.private") },
  ];

  return (
    <div className="mt-6 mb-10 flex flex-col divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-layer-2">
      <DefaultSettingItem
        title={t("ui.project.members.lead_title")}
        description={t("ui.project.members.lead_description")}
      >
        {currentProjectDetails ? (
          <Controller
            control={control}
            name="project_lead"
            render={({ field: { value } }) => (
              <MemberSelect
                value={value as string | null}
                // The clear row emits "", which `submitChanges` stores as null through its "none" branch.
                onChange={(val: string) => {
                  void submitChanges({ project_lead: val || "none" });
                }}
                variant="select-md"
                projectId={projectId}
                disabled={!isAdmin}
                placeholder={t("common.none")}
                clearable
                clearLabel={t("common.none")}
              />
            )}
          />
        ) : (
          <Loader className="h-9 w-full">
            <Loader.Item width="100%" height="100%" />
          </Loader>
        )}
      </DefaultSettingItem>
      <DefaultSettingItem
        title={t("ui.project.members.assignee_title")}
        description={t("ui.project.members.assignee_description")}
      >
        {currentProjectDetails ? (
          <Controller
            control={control}
            name="default_assignee"
            render={({ field: { value } }) => (
              <MemberSelect
                value={value as string | null}
                // The clear row emits "", which `submitChanges` stores as null through its "none" branch.
                onChange={(val: string) => {
                  void submitChanges({ default_assignee: val || "none" });
                }}
                variant="select-md"
                projectId={projectId}
                disabled={!isAdmin}
                placeholder={t("common.none")}
                clearable
                clearLabel={t("common.none")}
              />
            )}
          />
        ) : (
          <Loader className="h-9 w-full">
            <Loader.Item width="100%" height="100%" />
          </Loader>
        )}
      </DefaultSettingItem>
      {currentProjectDetails && (
        <DefaultSettingItem
          title={t("ui.project.members.guest_title")}
          description={t("ui.project.members.guest_description")}
        >
          <div className="flex items-center justify-end">
            <Switch
              size="sm"
              checked={!!currentProjectDetails?.guest_view_all_features}
              onCheckedChange={toggleGuestViewAllIssues}
              disabled={!isAdmin}
              aria-label={t("ui.project.members.guest_title")}
            />
          </div>
        </DefaultSettingItem>
      )}
      {currentProjectDetails && (
        <>
          <DefaultSettingItem
            title={t("project_settings.members.view_access.default_title")}
            description={t("project_settings.members.view_access.default_description")}
          >
            <div className="flex items-center justify-end">
              <SelectField<string>
                aria-label={t("project_settings.members.view_access.default_title")}
                size="md"
                width="fit"
                options={viewAccessOptions}
                value={String(currentProjectDetails.default_view_access ?? EViewAccess.PUBLIC)}
                onValueChange={(value) => {
                  if (value !== null)
                    void updateViewAccessPolicy({ default_view_access: Number(value) as EViewAccess });
                }}
                disabled={!isAdmin}
              />
            </div>
          </DefaultSettingItem>
          <DefaultSettingItem
            title={t("project_settings.members.view_access.change_title")}
            description={t("project_settings.members.view_access.change_description")}
          >
            <div className="flex items-center justify-end">
              <Switch
                size="sm"
                checked={currentProjectDetails.members_can_change_view_access ?? true}
                onCheckedChange={(value) => void updateViewAccessPolicy({ members_can_change_view_access: value })}
                disabled={!isAdmin}
                aria-label={t("project_settings.members.view_access.change_title")}
              />
            </div>
          </DefaultSettingItem>
        </>
      )}
    </div>
  );
});
