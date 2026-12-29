/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import { GIT_PROVIDER_NAMES } from "../connections/connection-list";
import { gitErrorMessage } from "../helpers";
import type { TGitMapping } from "../types";

const gitService = new GitService();

type Props = {
  workspaceSlug: string;
  projectId: string;
  mappings: TGitMapping[];
  onSynced: () => void;
  onRemoved: () => void;
};

export function RepositoryList(props: Props) {
  const { workspaceSlug, projectId, mappings, onSynced, onRemoved } = props;
  // states
  const [syncingId, setSyncingId] = useState<string | null>(null);
  // kept after closing so the dialog does not change while it animates out
  const [removing, setRemoving] = useState<TGitMapping | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t, currentLocale } = useTranslation();

  const showError = (error: unknown, fallback: string) =>
    setToast({ type: "error", title: t("toast.error"), message: gitErrorMessage(error, fallback) });

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(currentLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

  const handleSync = async (mapping: TGitMapping) => {
    setSyncingId(mapping.id);
    try {
      await gitService.syncRepository(workspaceSlug, projectId, mapping.id);
      setToast({
        type: "success",
        title: t("toast.success"),
        message: t("git_integration.project.repositories.sync_queued"),
      });
      onSynced();
    } catch (error) {
      showError(error, t("git_integration.project.repositories.sync_failed"));
    }
    setSyncingId(null);
  };

  const handleRemove = async () => {
    if (!removing) return;
    setIsSubmitting(true);
    try {
      await gitService.unlinkRepository(workspaceSlug, projectId, removing.id);
      setIsConfirmOpen(false);
      onRemoved();
    } catch (error) {
      showError(error, t("git_integration.project.repositories.remove_failed"));
    }
    setIsSubmitting(false);
  };

  return (
    <>
      <ul className="mt-4 divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
        {mappings.map((mapping) => {
          const { repository } = mapping;
          return (
            <li key={mapping.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={repository.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="truncate text-body-sm-medium text-primary hover:underline"
                    dir="ltr"
                    data-latin-digits
                  >
                    {repository.full_name}
                  </a>
                  <Badge size="sm" variant="neutral" label={GIT_PROVIDER_NAMES[repository.provider]} />
                  <Badge
                    size="sm"
                    variant={repository.webhook_id ? "success" : "neutral"}
                    label={t(`git_integration.project.repositories.webhook_${repository.webhook_id ? "on" : "off"}`)}
                  />
                </div>
                <p className="text-caption-sm-regular text-tertiary">
                  {repository.last_synced_at
                    ? t("git_integration.project.repositories.last_synced", {
                        date: formatDate(repository.last_synced_at),
                      })
                    : t("git_integration.project.repositories.never_synced")}
                </p>
                {repository.sync_error && (
                  <p className="text-caption-sm-regular break-words text-danger-primary">
                    {t("git_integration.project.repositories.last_sync_failed")} <bdi>{repository.sync_error}</bdi>
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  stretch="auto"
                  label={t("git_integration.project.repositories.sync")}
                  loading={syncingId === mapping.id}
                  onClick={() => void handleSync(mapping)}
                />
                <Button
                  variant="danger"
                  size="sm"
                  stretch="auto"
                  label={t("git_integration.project.repositories.remove")}
                  onClick={() => {
                    setRemoving(mapping);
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
        handleSubmit={handleRemove}
        isSubmitting={isSubmitting}
        variant="danger"
        title={t("git_integration.project.repositories.remove_title", { name: removing?.repository.full_name ?? "" })}
        content={t("git_integration.project.repositories.remove_confirm", {
          name: removing?.repository.full_name ?? "",
        })}
        primaryButtonText={{
          default: t("git_integration.project.repositories.remove"),
          loading: t("git_integration.project.repositories.remove"),
        }}
      />
    </>
  );
}
