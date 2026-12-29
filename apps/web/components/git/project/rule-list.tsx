/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Switch } from "@makeplane/propel/components/switch";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";
// services
import { GitService } from "@/services/git.service";
// local imports
import { gitErrorMessage, supportsTargetBranch } from "../helpers";
import type { TGitAutomationRule, TGitMapping } from "../types";

const gitService = new GitService();

type Props = {
  workspaceSlug: string;
  projectId: string;
  rules: TGitAutomationRule[];
  mappings: TGitMapping[];
  onEdit: (rule: TGitAutomationRule) => void;
  onChanged: () => Promise<unknown>;
};

export const RuleList = observer(function RuleList(props: Props) {
  const { workspaceSlug, projectId, rules, mappings, onEdit, onChanged } = props;
  // states
  const [togglingId, setTogglingId] = useState<string | null>(null);
  // kept after closing so the dialog does not change while it animates out
  const [deleting, setDeleting] = useState<TGitAutomationRule | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t } = useTranslation();
  const { getProjectStates } = useProjectState();
  // derived values
  const states = getProjectStates(projectId);

  const showError = (error: unknown, fallback: string) =>
    setToast({ type: "error", title: t("toast.error"), message: gitErrorMessage(error, fallback) });

  const handleToggle = async (rule: TGitAutomationRule, isEnabled: boolean) => {
    setTogglingId(rule.id);
    try {
      // only this field, so a broken rule can still be turned off
      await gitService.updateRule(workspaceSlug, projectId, rule.id, { is_enabled: isEnabled });
      await onChanged();
    } catch (error) {
      showError(error, t("git_integration.project.rules.save_failed"));
    }
    setTogglingId(null);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setIsSubmitting(true);
    try {
      await gitService.deleteRule(workspaceSlug, projectId, deleting.id);
      setIsConfirmOpen(false);
      await onChanged();
    } catch (error) {
      showError(error, t("git_integration.project.rules.delete_failed"));
    }
    setIsSubmitting(false);
  };

  return (
    <>
      <ul className="mt-4 divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
        {rules.map((rule) => {
          const stateId = rule.action_config.state_id;
          const state = states?.find((item) => item.id === stateId);
          // unknown until the states are loaded
          const isStateMissing = !!states && !state;
          const repository = mappings.find((m) => m.repository.id === rule.repository_id)?.repository;
          const targetBranch = supportsTargetBranch(rule.trigger) ? rule.conditions.target_branch : undefined;
          return (
            <li key={rule.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-body-sm-medium text-primary" dir="auto">
                    {rule.name}
                  </span>
                  {state && <Badge size="sm" variant="neutral" label={state.name} />}
                </div>
                <p className="flex flex-wrap items-center gap-x-2 text-caption-sm-regular text-tertiary">
                  <span>{t(`git_integration.triggers.${rule.trigger}`)}</span>
                  <span aria-hidden>·</span>
                  {rule.repository_id ? (
                    <bdi data-latin-digits={repository ? true : undefined}>
                      {repository?.full_name ?? t("git_integration.project.rules.repository_missing")}
                    </bdi>
                  ) : (
                    <span>{t("git_integration.project.rules.any_repository")}</span>
                  )}
                  {targetBranch && (
                    <>
                      <span aria-hidden>·</span>
                      <bdi data-latin-digits>{targetBranch}</bdi>
                    </>
                  )}
                </p>
                {isStateMissing && (
                  <p role="alert" className="text-caption-sm-regular text-danger-primary">
                    {t("git_integration.project.rules.state_missing")}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Switch
                  size="sm"
                  checked={rule.is_enabled}
                  disabled={togglingId === rule.id || (isStateMissing && !rule.is_enabled)}
                  onCheckedChange={(checked) => void handleToggle(rule, checked)}
                  aria-label={t("git_integration.project.rules.enable", { name: rule.name })}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  stretch="auto"
                  label={t("git_integration.project.rules.edit")}
                  onClick={() => onEdit(rule)}
                />
                <Button
                  variant="danger"
                  size="sm"
                  stretch="auto"
                  label={t("git_integration.project.rules.delete")}
                  onClick={() => {
                    setDeleting(rule);
                    setIsConfirmOpen(true);
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        isOpen={isConfirmOpen}
        handleClose={() => {
          if (!isSubmitting) setIsConfirmOpen(false);
        }}
        handleSubmit={handleDelete}
        isSubmitting={isSubmitting}
        variant="danger"
        title={t("git_integration.project.rules.delete_title", { name: deleting?.name ?? "" })}
        content={t("git_integration.project.rules.delete_confirm", { name: deleting?.name ?? "" })}
        primaryButtonText={{
          default: t("git_integration.project.rules.delete"),
          loading: t("git_integration.project.rules.delete"),
        }}
      />
    </>
  );
});
