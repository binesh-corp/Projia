/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Badge } from "@makeplane/propel/components/badge";
import type { BadgeVariant } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import { gitErrorMessage } from "../helpers";
import type { TGitConnection, TGitConnectionStatus, TGitProvider } from "../types";

const gitService = new GitService();

export const GIT_PROVIDER_NAMES: Record<TGitProvider, string> = {
  github: "GitHub",
  gitlab: "GitLab",
  gitea: "Gitea",
};

const STATUS_VARIANTS: Record<TGitConnectionStatus, BadgeVariant> = {
  active: "success",
  error: "danger",
  revoked: "neutral",
};

type TConfirmAction = { type: "rotate" | "disconnect"; connection: TGitConnection };

type Props = {
  workspaceSlug: string;
  connections: TGitConnection[];
  onEdit: (connection: TGitConnection) => void;
  onSecretRotated: (connection: TGitConnection) => void;
  onChanged: () => void;
};

export function ConnectionList(props: Props) {
  const { workspaceSlug, connections, onEdit, onSecretRotated, onChanged } = props;
  // states
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  // the action is kept after closing so the dialog does not change while it animates out
  const [confirm, setConfirm] = useState<TConfirmAction | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t } = useTranslation();

  const showError = (error: unknown, fallback: string) =>
    setToast({ type: "error", title: t("toast.error"), message: gitErrorMessage(error, fallback) });

  const handleVerify = async (connection: TGitConnection) => {
    setVerifyingId(connection.id);
    try {
      await gitService.verifyConnection(workspaceSlug, connection.id);
      setToast({
        type: "success",
        title: t("toast.success"),
        message: t("git_integration.connections.verify.success"),
      });
    } catch (error) {
      showError(error, t("git_integration.connections.verify.failed"));
    }
    setVerifyingId(null);
    // a failed check also changes the status and last error
    onChanged();
  };

  const askToConfirm = (action: TConfirmAction) => {
    setConfirm(action);
    setIsConfirmOpen(true);
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { type, connection } = confirm;
    setIsSubmitting(true);
    try {
      if (type === "rotate") {
        const rotated = await gitService.updateConnection(workspaceSlug, connection.id, {
          rotate_webhook_secret: true,
        });
        onSecretRotated(rotated);
      } else {
        await gitService.deleteConnection(workspaceSlug, connection.id);
        setToast({
          type: "success",
          title: t("toast.success"),
          message: t("git_integration.connections.disconnect.done"),
        });
      }
      setIsConfirmOpen(false);
      onChanged();
    } catch (error) {
      showError(error, t(`git_integration.connections.${type}.failed`));
    }
    setIsSubmitting(false);
  };

  return (
    <>
      <ul className="mt-4 divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
        {connections.map((connection) => (
          <li key={connection.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-body-sm-medium text-primary" dir="auto">
                  {connection.name}
                </span>
                <Badge size="sm" variant="neutral" label={GIT_PROVIDER_NAMES[connection.provider]} />
                <Badge
                  size="sm"
                  variant={STATUS_VARIANTS[connection.status]}
                  label={t(`git_integration.connections.status.${connection.status}`)}
                />
              </div>
              {connection.base_url && (
                <p className="truncate text-start text-caption-sm-regular text-tertiary" dir="ltr">
                  {connection.base_url}
                </p>
              )}
              {connection.last_error && (
                <p className="text-caption-sm-regular break-words text-danger-primary">
                  {t("git_integration.connections.last_error")}: <bdi>{connection.last_error}</bdi>
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                stretch="auto"
                label={t("git_integration.connections.actions.verify")}
                loading={verifyingId === connection.id}
                onClick={() => void handleVerify(connection)}
              />
              <Button
                variant="secondary"
                size="sm"
                stretch="auto"
                label={t("git_integration.connections.actions.edit")}
                onClick={() => onEdit(connection)}
              />
              <Button
                variant="secondary"
                size="sm"
                stretch="auto"
                label={t("git_integration.connections.actions.rotate")}
                onClick={() => askToConfirm({ type: "rotate", connection })}
              />
              <Button
                variant="danger"
                size="sm"
                stretch="auto"
                label={t("git_integration.connections.actions.disconnect")}
                onClick={() => askToConfirm({ type: "disconnect", connection })}
              />
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        isOpen={isConfirmOpen}
        handleClose={() => setIsConfirmOpen(false)}
        handleSubmit={handleConfirm}
        isSubmitting={isSubmitting}
        variant={confirm?.type === "rotate" ? "warning" : "danger"}
        title={t(`git_integration.connections.${confirm?.type ?? "disconnect"}.title`, {
          name: confirm?.connection.name ?? "",
        })}
        content={t(`git_integration.connections.${confirm?.type ?? "disconnect"}.confirm`, {
          name: confirm?.connection.name ?? "",
        })}
        primaryButtonText={{
          default: t(`git_integration.connections.actions.${confirm?.type ?? "disconnect"}`),
          loading: t(`git_integration.connections.actions.${confirm?.type ?? "disconnect"}`),
        }}
      />
    </>
  );
}
