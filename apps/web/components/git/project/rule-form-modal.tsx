/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Dialog } from "@/components/common/dialog";
import { InputField } from "@makeplane/propel/components/input-field";
import { SelectField } from "@makeplane/propel/components/select-field";
import { useTranslation } from "@plane/i18n";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
// services
import { GitService } from "@/services/git.service";
// local imports
import { GIT_TRIGGERS, gitErrorMessage, supportsTargetBranch } from "../helpers";
import type { TGitTrigger } from "../helpers";
import type { TGitAutomationRule, TGitAutomationRulePayload, TGitMapping } from "../types";

const gitService = new GitService();

const ANY_REPOSITORY = "any";

type FormProps = {
  workspaceSlug: string;
  projectId: string;
  /** Null creates a new rule. */
  rule: TGitAutomationRule | null;
  mappings: TGitMapping[];
  onClose: () => void;
  onSaved: () => void;
};

/** Mounted only while the dialog is open. */
const RuleForm = observer(function RuleForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, projectId, rule, mappings, onClose, onSaved, isSavingRef } = props;
  // states
  const [name, setName] = useState(rule?.name ?? "");
  const [trigger, setTrigger] = useState<TGitTrigger>(rule?.trigger ?? GIT_TRIGGERS[0]);
  const [repositoryId, setRepositoryId] = useState<string>(rule?.repository_id ?? ANY_REPOSITORY);
  const [targetBranch, setTargetBranch] = useState(rule?.conditions.target_branch ?? "");
  const [stateId, setStateId] = useState(rule?.action_config.state_id ?? "");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t } = useTranslation();
  const { getProjectStates } = useProjectState();
  // derived values
  const states = getProjectStates(projectId) ?? [];
  const hasState = states.some((state) => state.id === stateId);
  // a repository unlinked since has to be picked again, never silently widened to any
  const hasRepository = repositoryId === ANY_REPOSITORY || mappings.some((m) => m.repository.id === repositoryId);
  const canSubmit = hasState && hasRepository;
  const triggerLabel = (value: string) => t(`git_integration.triggers.${value}`);
  const repositoryLabel = (value: string) =>
    value === ANY_REPOSITORY
      ? t("git_integration.project.rules.any_repository")
      : (mappings.find((m) => m.repository.id === value)?.repository.full_name ?? "");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isSubmitting) return;
    setError("");
    setIsSubmitting(true);
    isSavingRef.current = true;
    const { target_branch: _previous, ...otherConditions } = rule?.conditions ?? {};
    const branch = supportsTargetBranch(trigger) ? targetBranch.trim() : "";
    const payload: TGitAutomationRulePayload = {
      name: name.trim() || triggerLabel(trigger),
      trigger,
      repository_id: repositoryId === ANY_REPOSITORY ? null : repositoryId,
      conditions: { ...otherConditions, ...(branch && { target_branch: branch }) },
      action_type: "set_state",
      action_config: { state_id: stateId },
    };
    try {
      // a new rule starts disabled
      if (rule) await gitService.updateRule(workspaceSlug, projectId, rule.id, payload);
      else await gitService.createRule(workspaceSlug, projectId, payload);
      isSavingRef.current = false;
      onSaved();
      onClose();
    } catch (rejection) {
      isSavingRef.current = false;
      setError(gitErrorMessage(rejection, t("git_integration.project.rules.save_failed")));
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogMain>
        <DialogHeader>
          <DialogHeading>
            <DialogTitle>{t(`git_integration.project.rules.${rule ? "edit_title" : "add_title"}`)}</DialogTitle>
          </DialogHeading>
        </DialogHeader>
        <DialogBody tabIndex={0}>
          <div className="space-y-4">
            <InputField
              size="lg"
              orientation="vertical"
              name="name"
              maxLength={255}
              label={t("git_integration.project.rules.name")}
              placeholder={triggerLabel(trigger)}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <SelectField<TGitTrigger>
              size="lg"
              label={t("git_integration.project.rules.trigger")}
              value={trigger}
              onValueChange={(value) => {
                if (value) setTrigger(value);
              }}
              options={GIT_TRIGGERS.map((value) => ({ value, label: triggerLabel(value) }))}
              itemToStringLabel={triggerLabel}
            />
            <SelectField<string>
              size="lg"
              label={t("git_integration.project.rules.repository")}
              placeholder={t("git_integration.project.rules.repository_missing")}
              value={hasRepository ? repositoryId : null}
              onValueChange={(value) => {
                if (value) setRepositoryId(value);
              }}
              options={[ANY_REPOSITORY, ...mappings.map((m) => m.repository.id)].map((value) => ({
                value,
                label: repositoryLabel(value),
              }))}
              itemToStringLabel={repositoryLabel}
            />
            {supportsTargetBranch(trigger) && (
              <InputField
                size="lg"
                orientation="vertical"
                name="target_branch"
                dir="ltr"
                label={t("git_integration.project.rules.target_branch")}
                hint={t("git_integration.project.rules.target_branch_hint")}
                value={targetBranch}
                onChange={(event) => setTargetBranch(event.target.value)}
              />
            )}
            <SelectField<string>
              size="lg"
              required
              label={t("git_integration.project.rules.state")}
              placeholder={t("git_integration.project.rules.state_placeholder")}
              value={hasState ? stateId : null}
              onValueChange={(value) => {
                if (value) setStateId(value);
              }}
              options={states.map((state) => ({ value: state.id, label: state.name }))}
              itemToStringLabel={(value) => states.find((state) => state.id === value)?.name ?? ""}
            />
            {error && (
              <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
                {error}
              </p>
            )}
          </div>
        </DialogBody>
      </DialogMain>
      <DialogActions>
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("cancel")}
          disabled={isSubmitting}
          onClick={onClose}
        />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          type="submit"
          disabled={!canSubmit}
          loading={isSubmitting}
          label={t(rule ? "git_integration.project.rules.save" : "git_integration.project.rules.add")}
        />
      </DialogActions>
    </form>
  );
});

type Props = FormProps & { isOpen: boolean };

export function RuleFormModal(props: Props) {
  const { isOpen, ...formProps } = props;
  const isSavingRef = useRef(false);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSavingRef.current) formProps.onClose();
      }}
    >
      <DialogContent size="md">
        <RuleForm {...formProps} isSavingRef={isSavingRef} />
      </DialogContent>
    </Dialog>
  );
}
