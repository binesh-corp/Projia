/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { EmptyStateCompact } from "@plane/blocks/empty-state";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
// components
import { NotAuthorizedView } from "@/components/auth-screens/not-authorized-view";
import { PageHead } from "@/components/core/page-title";
import { gitErrorMessage } from "@/components/git/helpers";
import { LinkRepositoryModal } from "@/components/git/project/link-repository-modal";
import { RepositoryList } from "@/components/git/project/repository-list";
import { RuleFormModal } from "@/components/git/project/rule-form-modal";
import { RuleList } from "@/components/git/project/rule-list";
import type { TGitAutomationRule } from "@/components/git/types";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { WebhookSettingsLoader } from "@/components/ui/loader/settings/web-hook";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
// services
import { GitService } from "@/services/git.service";
// local imports
import type { Route } from "./+types/page";
import { GitProjectSettingsHeader } from "./header";

const gitService = new GitService();

function GitProjectSettingsPage({ params }: Route.ComponentProps) {
  // router
  const { workspaceSlug, projectId } = params;
  // states
  const [isLinkOpen, setIsLinkOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState<{ isOpen: boolean; rule: TGitAutomationRule | null }>({
    isOpen: false,
    rule: null,
  });
  // hooks
  const { t } = useTranslation();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentProjectDetails } = useProject();
  const isFeatureOpen = useWorkspaceFeatureFlag(workspaceSlug);
  // derived values
  const isProjectAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  // linking and browsing a connection's repositories are workspace admin only
  const isWorkspaceAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE);
  const isEnabled = isFeatureOpen("git_integration");
  const canLoad = isProjectAdmin && isEnabled;

  const {
    data: mappings,
    error: mappingsError,
    mutate: mutateMappings,
  } = useSWR(canLoad ? `GIT_REPOSITORIES_${projectId}` : null, () =>
    gitService.listRepositories(workspaceSlug, projectId)
  );
  const {
    data: rules,
    error: rulesError,
    mutate: mutateRules,
  } = useSWR(canLoad ? `GIT_RULES_${projectId}` : null, () => gitService.listRules(workspaceSlug, projectId));
  const { data: connections, error: connectionsError } = useSWR(
    canLoad && isWorkspaceAdmin ? `GIT_CONNECTIONS_${workspaceSlug}` : null,
    () => gitService.listConnections(workspaceSlug)
  );

  const pageTitle = currentProjectDetails?.name
    ? `${currentProjectDetails.name} - ${t("git_integration.title")}`
    : undefined;

  if (workspaceUserInfo && (!isProjectAdmin || (!isEnabled && !isFeatureOpen.isLoading))) {
    return <NotAuthorizedView section="settings" isProjectView className="h-auto" />;
  }

  if ((!mappings && !mappingsError) || (!rules && !rulesError)) return <WebhookSettingsLoader />;

  const openLink = () => setIsLinkOpen(true);
  const openRule = (rule: TGitAutomationRule | null) => setRuleForm({ isOpen: true, rule });
  const loadError = (error: unknown, fallback: string) => (
    <p role="alert" className="mt-4 text-body-xs-regular text-danger-primary">
      {gitErrorMessage(error, fallback)}
    </p>
  );

  return (
    <SettingsContentWrapper header={<GitProjectSettingsHeader />}>
      <PageHead title={pageTitle} />
      <div className="w-full">
        <LinkRepositoryModal
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          isOpen={isLinkOpen}
          connections={connections}
          connectionsError={connectionsError}
          mappings={mappings ?? []}
          onClose={() => setIsLinkOpen(false)}
          onLinked={() => void mutateMappings()}
        />
        <RuleFormModal
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          isOpen={ruleForm.isOpen}
          rule={ruleForm.rule}
          mappings={mappings ?? []}
          onClose={() => setRuleForm((current) => ({ ...current, isOpen: false }))}
          onSaved={() => void mutateRules()}
        />

        <SettingsHeading
          title={t("git_integration.project.repositories.heading")}
          description={t("git_integration.project.repositories.description")}
          control={
            isWorkspaceAdmin ? (
              <Button
                variant="primary"
                size="md"
                stretch="auto"
                label={t("git_integration.project.repositories.link")}
                onClick={openLink}
              />
            ) : undefined
          }
        />
        {!isWorkspaceAdmin && (
          <p className="mt-2 text-body-xs-regular text-tertiary">
            {t("git_integration.project.repositories.ask_admin")}
          </p>
        )}
        {!mappings ? (
          loadError(mappingsError, t("git_integration.project.repositories.load_failed"))
        ) : mappings.length > 0 ? (
          <RepositoryList
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            mappings={mappings}
            onSynced={() => void mutateMappings()}
            onRemoved={() => {
              // unlinking also drops the repository's rules
              void mutateMappings();
              void mutateRules();
            }}
          />
        ) : (
          <EmptyStateCompact
            assetKey="webhook"
            title={t("git_integration.project.repositories.empty_title")}
            description={t("git_integration.project.repositories.empty_description")}
            actions={
              isWorkspaceAdmin ? [{ label: t("git_integration.project.repositories.link"), onClick: openLink }] : []
            }
            align="center"
            rootClassName="mt-4 rounded-lg border border-subtle bg-surface-1 py-10"
          />
        )}

        <SettingsHeading
          className="mt-10"
          variant="h5"
          title={t("git_integration.project.rules.heading")}
          description={t("git_integration.project.rules.description")}
          control={
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              label={t("git_integration.project.rules.add")}
              onClick={() => openRule(null)}
            />
          }
        />
        {!rules ? (
          loadError(rulesError, t("git_integration.project.rules.load_failed"))
        ) : rules.length > 0 ? (
          <RuleList
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            rules={rules}
            mappings={mappings ?? []}
            onEdit={openRule}
            onChanged={() => mutateRules()}
          />
        ) : (
          <p className="mt-4 rounded-lg border border-subtle bg-surface-1 p-4 text-body-xs-regular text-tertiary">
            {t("git_integration.project.rules.empty")}
          </p>
        )}
      </div>
    </SettingsContentWrapper>
  );
}

export default observer(GitProjectSettingsPage);
