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
import { ConnectionFormModal } from "@/components/git/connections/connection-form-modal";
import { ConnectionList } from "@/components/git/connections/connection-list";
import { WebhookSecretModal } from "@/components/git/connections/webhook-secret-modal";
import { gitErrorMessage } from "@/components/git/helpers";
import type { TGitConnection } from "@/components/git/types";
import { SettingsContentWrapper } from "@/components/settings/content-wrapper";
import { SettingsHeading } from "@/components/settings/heading";
import { WebhookSettingsLoader } from "@/components/ui/loader/settings/web-hook";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUserPermissions } from "@/hooks/store/user";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
// services
import { GitService } from "@/services/git.service";
// local imports
import type { Route } from "./+types/page";
import { GitWorkspaceSettingsHeader } from "./header";

const gitService = new GitService();

function GitSettingsPage({ params }: Route.ComponentProps) {
  // router
  const { workspaceSlug } = params;
  // states
  const [form, setForm] = useState<{ isOpen: boolean; connection: TGitConnection | null }>({
    isOpen: false,
    connection: null,
  });
  // holds the secret only while its dialog is open
  const [revealed, setRevealed] = useState<TGitConnection | null>(null);
  // hooks
  const { t } = useTranslation();
  const { workspaceUserInfo, allowPermissions } = useUserPermissions();
  const { currentWorkspace } = useWorkspace();
  const isFeatureOpen = useWorkspaceFeatureFlag(workspaceSlug);
  // derived values
  const isAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE);
  const isEnabled = isFeatureOpen("git_integration");

  const {
    data: connections,
    error,
    mutate,
  } = useSWR(isAdmin && isEnabled ? `GIT_CONNECTIONS_${workspaceSlug}` : null, () =>
    gitService.listConnections(workspaceSlug)
  );

  const pageTitle = currentWorkspace?.name ? `${currentWorkspace.name} - ${t("git_integration.title")}` : undefined;
  const openCreateForm = () => setForm({ isOpen: true, connection: null });

  if (workspaceUserInfo && (!isAdmin || (!isEnabled && !isFeatureOpen.isLoading))) {
    return <NotAuthorizedView section="settings" className="h-auto" />;
  }

  if (!connections && !error) return <WebhookSettingsLoader />;

  return (
    <SettingsContentWrapper header={<GitWorkspaceSettingsHeader />}>
      <PageHead title={pageTitle} />
      <div className="w-full">
        <ConnectionFormModal
          workspaceSlug={workspaceSlug}
          isOpen={form.isOpen}
          connection={form.connection}
          onClose={() => setForm((current) => ({ ...current, isOpen: false }))}
          onSaved={(saved) => {
            if (saved.webhook_secret) setRevealed(saved);
            void mutate();
          }}
        />
        <WebhookSecretModal connection={revealed} onClose={() => setRevealed(null)} />
        <SettingsHeading
          title={t("git_integration.title")}
          description={t("git_integration.connections.description")}
          control={
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={t("git_integration.connections.add")}
              onClick={openCreateForm}
            />
          }
        />
        {!connections ? (
          <p role="alert" className="mt-4 text-body-xs-regular text-danger-primary">
            {gitErrorMessage(error, t("git_integration.connections.load_failed"))}
          </p>
        ) : connections.length > 0 ? (
          <ConnectionList
            workspaceSlug={workspaceSlug}
            connections={connections}
            onEdit={(connection) => setForm({ isOpen: true, connection })}
            onSecretRotated={setRevealed}
            onChanged={() => void mutate()}
          />
        ) : (
          <EmptyStateCompact
            assetKey="webhook"
            title={t("git_integration.connections.empty_title")}
            description={t("git_integration.connections.empty_description")}
            actions={[{ label: t("git_integration.connections.add"), onClick: openCreateForm }]}
            align="center"
            rootClassName="rounded-lg border border-subtle bg-surface-1 py-10"
          />
        )}
      </div>
    </SettingsContentWrapper>
  );
}

export default observer(GitSettingsPage);
