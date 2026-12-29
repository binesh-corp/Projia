/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import useSWR from "swr";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useUserPermissions } from "@/hooks/store/user";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
// services
import { GitService } from "@/services/git.service";
// local imports
import { defaultBranchName, gitErrorMessage } from "../helpers";
import type { TGitLink } from "../types";
import { AddLinkModal } from "./add-link-modal";
import { CreateBranchModal } from "./create-branch-modal";
import { CreatePullRequestModal } from "./create-pull-request-modal";
import { GitLinkRow } from "./link-row";

const gitService = new GitService();

const KIND_ORDER: TGitLink["kind"][] = ["pull_request", "branch", "commit", "review", "pipeline"];

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** Read only, e.g. for an archived work item. */
  disabled?: boolean;
};

/** Development panel: branches, commits, PRs/MRs, reviews and pipelines linked to a work item. */
export const GitDevelopmentPanel = observer(function GitDevelopmentPanel(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled = false } = props;
  // states
  const [openModal, setOpenModal] = useState<"link" | "branch" | "pull_request" | null>(null);
  // kept after closing so the dialog does not change while it animates out
  const [deleting, setDeleting] = useState<TGitLink | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // hooks
  const { t } = useTranslation();
  const { allowPermissions } = useUserPermissions();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const isFeatureOpen = useWorkspaceFeatureFlag(workspaceSlug);
  // derived values
  const isProjectAdmin = allowPermissions(
    [EUserPermissions.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );
  // guests are refused by the API
  const canLoad =
    isFeatureOpen("git_integration") &&
    allowPermissions(
      [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
      EUserPermissionsLevel.PROJECT,
      workspaceSlug,
      projectId
    );

  const { data, error, mutate } = useSWR(
    canLoad ? ["GIT_DEVELOPMENT_PANEL", workspaceSlug, projectId, issueId] : null,
    () => gitService.fetchDevelopmentPanel(workspaceSlug, projectId, issueId)
  );

  if (!canLoad) return null;

  if (!data)
    return error ? (
      <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
        {gitErrorMessage(error, t("git_integration.panel.load_failed"))}
      </p>
    ) : null;

  if (data.repositories.length === 0)
    return isProjectAdmin ? (
      <p className="py-2 text-body-xs-regular text-tertiary">
        {t("git_integration.panel.no_repository")}{" "}
        <Link
          href={`/${workspaceSlug}/settings/projects/${projectId}/git/`}
          className="text-accent-primary hover:underline"
        >
          {t("git_integration.panel.open_settings")}
        </Link>
      </p>
    ) : null;

  const groups = KIND_ORDER.map((kind) => ({ kind, links: data.links[kind] ?? [] })).filter(
    (group) => group.links.length > 0
  );
  const canAct = isProjectAdmin && !disabled;
  const branchRepositories = data.repositories.filter((repo) => repo.capabilities.create_branch);
  const pullRequestRepositories = data.repositories.filter((repo) => repo.capabilities.create_pull_request);
  const workItemName = getIssueById(issueId)?.name ?? "";
  const refresh = () => void mutate();
  const closeModal = () => setOpenModal(null);
  const modalProps = { workspaceSlug, projectId, issueId, onClose: closeModal, onDone: refresh };
  const deletingName = deleting?.title || deleting?.branch_name || deleting?.url || "";

  const handleDelete = async () => {
    if (!deleting || isDeleting) return;
    setIsDeleting(true);
    try {
      await gitService.deleteLink(workspaceSlug, projectId, deleting.id);
      setIsConfirmOpen(false);
      refresh();
    } catch (rejection) {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: gitErrorMessage(rejection, t("git_integration.panel.delete_failed")),
      });
    }
    setIsDeleting(false);
  };

  return (
    <section className="flex flex-col gap-2 border-t border-subtle py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-xs-medium text-secondary">{t("git_integration.panel.title")}</h3>
        {!disabled && (
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              stretch="auto"
              label={t("git_integration.panel.add_link")}
              onClick={() => setOpenModal("link")}
            />
            {canAct && branchRepositories.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                stretch="auto"
                label={t("git_integration.panel.create_branch")}
                onClick={() => setOpenModal("branch")}
              />
            )}
            {canAct && pullRequestRepositories.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                stretch="auto"
                label={t("git_integration.panel.open_pull_request")}
                onClick={() => setOpenModal("pull_request")}
              />
            )}
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="text-body-xs-regular text-tertiary">
          {t("git_integration.panel.empty", { identifier: data.identifier })}
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.kind} className="flex flex-col gap-1.5">
            <h4 className="text-caption-sm-regular text-tertiary">{t(`git_integration.kinds.${group.kind}`)}</h4>
            <ul className="flex flex-col gap-1.5">
              {group.links.map((link) => (
                <GitLinkRow
                  key={link.id}
                  link={link}
                  onDelete={
                    canAct && link.source === "manual"
                      ? () => {
                          setDeleting(link);
                          setIsConfirmOpen(true);
                        }
                      : undefined
                  }
                />
              ))}
            </ul>
          </div>
        ))
      )}

      <AddLinkModal {...modalProps} isOpen={openModal === "link"} repositories={data.repositories} />
      <CreateBranchModal
        {...modalProps}
        isOpen={openModal === "branch"}
        repositories={branchRepositories}
        defaultName={defaultBranchName(data.identifier, workItemName)}
      />
      <CreatePullRequestModal
        {...modalProps}
        isOpen={openModal === "pull_request"}
        repositories={pullRequestRepositories}
        linkedBranches={data.links.branch ?? []}
        defaultTitle={`${data.identifier} ${workItemName}`.trim().slice(0, 255)}
      />
      <ConfirmDialog
        isOpen={isConfirmOpen}
        handleClose={() => {
          if (!isDeleting) setIsConfirmOpen(false);
        }}
        handleSubmit={handleDelete}
        isSubmitting={isDeleting}
        variant="danger"
        title={t("git_integration.panel.delete_title")}
        content={t("git_integration.panel.delete_confirm", { name: deletingName })}
        primaryButtonText={{
          default: t("git_integration.panel.delete_link"),
          loading: t("git_integration.panel.delete_link"),
        }}
      />
    </section>
  );
});
