/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { RefObject } from "react";
import useSWR from "swr";
// plane imports
import { InputField } from "@makeplane/propel/components/input-field";
import { SelectField } from "@makeplane/propel/components/select-field";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import { gitErrorMessage } from "../helpers";
import type { TGitLink, TGitRepositoryInPanel } from "../types";
import { GitForm, GitFormDialog } from "./form-dialog";

const gitService = new GitService();

type FormProps = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** Repositories whose provider can open pull requests. */
  repositories: TGitRepositoryInPanel[];
  /** Branches already linked to the work item, offered as the preselected source. */
  linkedBranches: TGitLink[];
  defaultTitle: string;
  onClose: () => void;
  onDone: () => void;
};

function CreatePullRequestForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, projectId, issueId, repositories, linkedBranches } = props;
  const { defaultTitle, onClose, onDone, isSavingRef } = props;
  // states
  const [repositoryId, setRepositoryId] = useState(
    () =>
      repositories.find((r) => linkedBranches.some((link) => link.repository_id === r.repository_id))?.repository_id ??
      repositories[0]?.repository_id ??
      ""
  );
  // null means not picked yet
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);
  const [title, setTitle] = useState(defaultTitle);
  // hooks
  const { t } = useTranslation();
  // derived values
  const repository = repositories.find((r) => r.repository_id === repositoryId);
  const { data: branches, error: branchesError } = useSWR(
    repository ? ["GIT_BRANCHES", repository.mapping_id] : null,
    () => gitService.listBranches(workspaceSlug, projectId, repository?.mapping_id ?? ""),
    { revalidateOnFocus: false }
  );
  const names = (branches ?? []).map((branch) => branch.name);
  const target = selectedTarget ?? repository?.default_branch ?? "";
  const linked = linkedBranches.find(
    (link) => link.repository_id === repositoryId && link.branch_name !== target && names.includes(link.branch_name)
  );
  const source = selectedSource ?? linked?.branch_name ?? null;
  const canSubmit = !!source && source !== target && !!title.trim();
  const branchPlaceholder = t(
    // after a failed load the error below is shown, so the field must not keep saying it is loading
    branches || branchesError ? "git_integration.panel.select_branch" : "git_integration.project.link.loading"
  );

  return (
    <GitForm
      title={t("git_integration.panel.open_pull_request")}
      submitLabel={t("git_integration.panel.open_pull_request")}
      failureMessage={t("git_integration.panel.pull_request_failed")}
      canSubmit={canSubmit}
      isSavingRef={isSavingRef}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        await gitService.createPullRequest(workspaceSlug, projectId, {
          repository_id: repositoryId,
          source_branch: source ?? "",
          target_branch: target,
          title: title.trim(),
          work_item_id: issueId,
        });
        setToast({
          type: "success",
          title: t("toast.success"),
          message: t("git_integration.panel.pull_request_created"),
        });
      }}
    >
      <SelectField<string>
        size="lg"
        label={t("git_integration.panel.repository")}
        value={repositoryId}
        onValueChange={(value) => {
          if (!value) return;
          setRepositoryId(value);
          setSelectedSource(null);
          setSelectedTarget(null);
        }}
        options={repositories.map((r) => ({ value: r.repository_id, label: r.full_name }))}
        itemToStringLabel={(value) => repositories.find((r) => r.repository_id === value)?.full_name ?? ""}
      />
      <SelectField<string>
        size="lg"
        label={t("git_integration.panel.source_branch")}
        placeholder={branchPlaceholder}
        value={source}
        onValueChange={(value) => {
          if (value) setSelectedSource(value);
        }}
        options={names.filter((name) => name !== target).map((name) => ({ value: name, label: name }))}
        itemToStringLabel={(value) => value}
      />
      <SelectField<string>
        size="lg"
        label={t("git_integration.panel.target_branch")}
        placeholder={branchPlaceholder}
        value={target}
        onValueChange={(value) => {
          if (value) setSelectedTarget(value);
        }}
        options={names.map((name) => ({ value: name, label: name }))}
        itemToStringLabel={(value) => value}
      />
      {branchesError && (
        <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
          {gitErrorMessage(branchesError, t("git_integration.panel.branches_failed"))}
        </p>
      )}
      <InputField
        size="lg"
        orientation="vertical"
        name="title"
        dir="auto"
        maxLength={255}
        label={t("git_integration.panel.link_title")}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
    </GitForm>
  );
}

export function CreatePullRequestModal({ isOpen, ...formProps }: FormProps & { isOpen: boolean }) {
  return (
    <GitFormDialog isOpen={isOpen} onClose={formProps.onClose}>
      {(isSavingRef) => <CreatePullRequestForm {...formProps} isSavingRef={isSavingRef} />}
    </GitFormDialog>
  );
}
