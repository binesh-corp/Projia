/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { RefObject } from "react";
// plane imports
import { InputField } from "@makeplane/propel/components/input-field";
import { SelectField } from "@makeplane/propel/components/select-field";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import type { TGitRepositoryInPanel } from "../types";
import { GitForm, GitFormDialog } from "./form-dialog";

const gitService = new GitService();

type FormProps = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  /** Repositories whose provider can create branches. */
  repositories: TGitRepositoryInPanel[];
  defaultName: string;
  onClose: () => void;
  onDone: () => void;
};

function CreateBranchForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, projectId, issueId, repositories, defaultName, onClose, onDone, isSavingRef } = props;
  // states
  const [repositoryId, setRepositoryId] = useState(repositories[0]?.repository_id ?? "");
  const [name, setName] = useState(defaultName);
  // null follows the default branch of the selected repository
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  // hooks
  const { t } = useTranslation();
  // derived values
  const repository = repositories.find((r) => r.repository_id === repositoryId);
  const from = baseBranch ?? repository?.default_branch ?? "";

  return (
    <GitForm
      title={t("git_integration.panel.create_branch")}
      submitLabel={t("git_integration.panel.create_branch")}
      failureMessage={t("git_integration.panel.branch_failed")}
      canSubmit={!!repository && !!name.trim()}
      isSavingRef={isSavingRef}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        await gitService.createBranch(workspaceSlug, projectId, {
          repository_id: repositoryId,
          name: name.trim(),
          from_branch: from.trim(),
          work_item_id: issueId,
        });
        setToast({ type: "success", title: t("toast.success"), message: t("git_integration.panel.branch_created") });
      }}
    >
      <SelectField<string>
        size="lg"
        label={t("git_integration.panel.repository")}
        value={repositoryId}
        onValueChange={(value) => {
          if (!value) return;
          setRepositoryId(value);
          setBaseBranch(null);
        }}
        options={repositories.map((r) => ({ value: r.repository_id, label: r.full_name }))}
        itemToStringLabel={(value) => repositories.find((r) => r.repository_id === value)?.full_name ?? ""}
      />
      <InputField
        size="lg"
        orientation="vertical"
        name="name"
        dir="ltr"
        maxLength={200}
        label={t("git_integration.panel.branch_name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <InputField
        size="lg"
        orientation="vertical"
        name="from_branch"
        dir="ltr"
        maxLength={255}
        label={t("git_integration.panel.base_branch")}
        value={from}
        onChange={(event) => setBaseBranch(event.target.value)}
      />
    </GitForm>
  );
}

export function CreateBranchModal({ isOpen, ...formProps }: FormProps & { isOpen: boolean }) {
  return (
    <GitFormDialog isOpen={isOpen} onClose={formProps.onClose}>
      {(isSavingRef) => <CreateBranchForm {...formProps} isSavingRef={isSavingRef} />}
    </GitFormDialog>
  );
}
