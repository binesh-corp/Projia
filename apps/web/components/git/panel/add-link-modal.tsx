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
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import type { TGitLink, TGitRepositoryInPanel } from "../types";
import { GitForm, GitFormDialog } from "./form-dialog";

const gitService = new GitService();

const LINK_KINDS: TGitLink["kind"][] = ["pull_request", "branch", "commit", "review", "pipeline"];

type FormProps = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  repositories: TGitRepositoryInPanel[];
  onClose: () => void;
  onDone: () => void;
};

function AddLinkForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, projectId, issueId, repositories, onClose, onDone, isSavingRef } = props;
  // states
  const [repositoryId, setRepositoryId] = useState(repositories[0]?.repository_id ?? "");
  const [kind, setKind] = useState<TGitLink["kind"]>("pull_request");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [branchName, setBranchName] = useState("");
  // hooks
  const { t } = useTranslation();
  // derived values
  const repositoryLabel = (value: string) => repositories.find((r) => r.repository_id === value)?.full_name ?? "";
  const kindLabel = (value: TGitLink["kind"]) => t(`git_integration.kinds.${value}`);

  return (
    <GitForm
      title={t("git_integration.panel.add_link")}
      submitLabel={t("git_integration.panel.add_link")}
      failureMessage={t("git_integration.panel.add_failed")}
      canSubmit={!!repositoryId && !!url.trim()}
      isSavingRef={isSavingRef}
      onClose={onClose}
      onDone={onDone}
      onSubmit={() =>
        gitService.addLink(workspaceSlug, projectId, issueId, {
          repository_id: repositoryId,
          kind,
          url: url.trim(),
          title: title.trim(),
          ...(kind === "branch" && { branch_name: branchName.trim() }),
        })
      }
    >
      <SelectField<string>
        size="lg"
        label={t("git_integration.panel.repository")}
        value={repositoryId}
        onValueChange={(value) => {
          if (value) setRepositoryId(value);
        }}
        options={repositories.map((r) => ({ value: r.repository_id, label: r.full_name }))}
        itemToStringLabel={repositoryLabel}
      />
      <SelectField<TGitLink["kind"]>
        size="lg"
        label={t("git_integration.panel.kind")}
        value={kind}
        onValueChange={(value) => {
          if (value) setKind(value);
        }}
        options={LINK_KINDS.map((value) => ({ value, label: kindLabel(value) }))}
        itemToStringLabel={kindLabel}
      />
      <InputField
        size="lg"
        orientation="vertical"
        name="url"
        type="url"
        dir="ltr"
        maxLength={500}
        placeholder="https://"
        label={t("git_integration.panel.url")}
        value={url}
        onChange={(event) => setUrl(event.target.value)}
      />
      <InputField
        size="lg"
        orientation="vertical"
        name="title"
        dir="auto"
        maxLength={512}
        label={t("git_integration.panel.link_title")}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      {kind === "branch" && (
        <InputField
          size="lg"
          orientation="vertical"
          name="branch_name"
          dir="ltr"
          maxLength={255}
          label={t("git_integration.panel.branch_name")}
          value={branchName}
          onChange={(event) => setBranchName(event.target.value)}
        />
      )}
    </GitForm>
  );
}

export function AddLinkModal({ isOpen, ...formProps }: FormProps & { isOpen: boolean }) {
  return (
    <GitFormDialog isOpen={isOpen} onClose={formProps.onClose}>
      {(isSavingRef) => <AddLinkForm {...formProps} isSavingRef={isSavingRef} />}
    </GitFormDialog>
  );
}
