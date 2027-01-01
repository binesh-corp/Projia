/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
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
import { TextAreaField } from "@makeplane/propel/components/text-area-field";
import { useTranslation } from "@plane/i18n";
// services
import { GitService } from "@/services/git.service";
// local imports
import { gitErrorMessage } from "../helpers";
import type { TGitAuthType, TGitConnection, TGitConnectionUpdatePayload, TGitProvider } from "../types";
import { GIT_PROVIDER_NAMES } from "./connection-list";

const gitService = new GitService();

const PROVIDERS = Object.keys(GIT_PROVIDER_NAMES) as TGitProvider[];

type FormProps = {
  workspaceSlug: string;
  /** Null creates a new connection. */
  connection: TGitConnection | null;
  onClose: () => void;
  onSaved: (connection: TGitConnection) => void;
};

/** Mounted only while the dialog is open, so typed secrets are dropped on close. */
function ConnectionForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, connection, onClose, onSaved, isSavingRef } = props;
  // states
  const [provider, setProvider] = useState<TGitProvider>(connection?.provider ?? "github");
  const [authType, setAuthType] = useState<TGitAuthType>(connection?.auth_type ?? "token");
  const [name, setName] = useState(connection?.name ?? "");
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? "");
  const [token, setToken] = useState("");
  const [appId, setAppId] = useState(connection?.app_id ?? "");
  const [installationId, setInstallationId] = useState(connection?.installation_id ?? "");
  const [privateKey, setPrivateKey] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t } = useTranslation();
  // derived values
  const isEdit = !!connection;
  const isApp = provider === "github" && authType === "github_app";
  // the stored secret belongs to the old server, so the API wants it again for a new one
  const isUrlChanged = !!connection && baseUrl.trim().replace(/\/+$/, "") !== connection.base_url;
  const needsSecret = !isEdit || isUrlChanged;
  const secretHint = isEdit
    ? t(`git_integration.connections.form.${isUrlChanged ? "secret_url_changed_hint" : "secret_keep_hint"}`)
    : undefined;
  const hasSecret = isApp ? !!privateKey.trim() : !!token.trim();
  const hasIds = isEdit || !isApp || (!!appId.trim() && !!installationId.trim());
  const hasCredentials = hasIds && (!needsSecret || hasSecret);
  const canSubmit = !!name.trim() && hasCredentials;

  const save = async (): Promise<TGitConnection | null> => {
    const trimmedName = name.trim();
    const trimmedUrl = baseUrl.trim().replace(/\/+$/, "");
    if (!connection) {
      return gitService.createConnection(workspaceSlug, {
        provider,
        name: trimmedName,
        ...(trimmedUrl && { base_url: trimmedUrl }),
        auth_type: isApp ? "github_app" : "token",
        ...(isApp
          ? { app_id: appId.trim(), installation_id: installationId.trim(), app_private_key: privateKey.trim() }
          : { access_token: token.trim() }),
      });
    }
    // only what changed; an empty secret field keeps the stored one
    const changes: TGitConnectionUpdatePayload = {
      ...(trimmedName !== connection.name && { name: trimmedName }),
      ...(trimmedUrl !== connection.base_url && { base_url: trimmedUrl }),
      ...(!isApp && token.trim() && { access_token: token.trim() }),
      ...(isApp && privateKey.trim() && { app_private_key: privateKey.trim() }),
    };
    if (Object.keys(changes).length === 0) return null;
    return gitService.updateConnection(workspaceSlug, connection.id, changes);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isSubmitting) return;
    setError("");
    setIsSubmitting(true);
    isSavingRef.current = true;
    try {
      const saved = await save();
      isSavingRef.current = false;
      if (saved) onSaved(saved);
      onClose();
    } catch (rejection) {
      isSavingRef.current = false;
      setError(gitErrorMessage(rejection, t("git_integration.connections.form.save_failed")));
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogMain>
        <DialogHeader>
          <DialogHeading>
            <DialogTitle>{t(`git_integration.connections.form.${isEdit ? "edit_title" : "add_title"}`)}</DialogTitle>
          </DialogHeading>
        </DialogHeader>
        <DialogBody tabIndex={0}>
          <div className="space-y-4">
            <SelectField<TGitProvider>
              size="lg"
              label={t("git_integration.connections.form.provider")}
              disabled={isEdit}
              value={provider}
              onValueChange={(value) => {
                if (value) setProvider(value);
              }}
              options={PROVIDERS.map((value) => ({ value, label: GIT_PROVIDER_NAMES[value] }))}
              itemToStringLabel={(value) => GIT_PROVIDER_NAMES[value]}
            />
            <InputField
              size="lg"
              orientation="vertical"
              name="name"
              label={t("git_integration.connections.form.name")}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <InputField
              size="lg"
              orientation="vertical"
              name="base_url"
              type="url"
              dir="ltr"
              label={t("git_integration.connections.form.base_url")}
              hint={t("git_integration.connections.form.base_url_hint")}
              placeholder="https://git.example.com"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
            {provider === "github" && (
              <SelectField<TGitAuthType>
                size="lg"
                label={t("git_integration.connections.form.auth_type")}
                disabled={isEdit}
                value={authType}
                onValueChange={(value) => {
                  if (value) setAuthType(value);
                }}
                options={[
                  { value: "token", label: t("git_integration.connections.form.auth_token") },
                  { value: "github_app", label: t("git_integration.connections.form.auth_app") },
                ]}
                itemToStringLabel={(value) =>
                  t(`git_integration.connections.form.${value === "github_app" ? "auth_app" : "auth_token"}`)
                }
              />
            )}
            {isApp ? (
              <>
                <InputField
                  size="lg"
                  orientation="vertical"
                  name="app_id"
                  dir="ltr"
                  label={t("git_integration.connections.form.app_id")}
                  required={!isEdit}
                  disabled={isEdit}
                  value={appId}
                  onChange={(event) => setAppId(event.target.value)}
                />
                <InputField
                  size="lg"
                  orientation="vertical"
                  name="installation_id"
                  dir="ltr"
                  label={t("git_integration.connections.form.installation_id")}
                  required={!isEdit}
                  disabled={isEdit}
                  value={installationId}
                  onChange={(event) => setInstallationId(event.target.value)}
                />
                <TextAreaField
                  size="lg"
                  name="app_private_key"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  label={t("git_integration.connections.form.private_key")}
                  required={needsSecret}
                  hint={secretHint}
                  value={privateKey}
                  onChange={(event) => setPrivateKey(event.target.value)}
                />
              </>
            ) : (
              <InputField
                size="lg"
                orientation="vertical"
                name="access_token"
                type="password"
                autoComplete="new-password"
                dir="ltr"
                label={t("git_integration.connections.form.token")}
                required={needsSecret}
                hint={secretHint}
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
            )}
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
          label={t(isEdit ? "git_integration.connections.form.save" : "git_integration.connections.add")}
        />
      </DialogActions>
    </form>
  );
}

type Props = FormProps & { isOpen: boolean };

export function ConnectionFormModal(props: Props) {
  const { isOpen, ...formProps } = props;
  // closing while saving would drop the answer, and with it a new webhook secret
  const isSavingRef = useRef(false);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSavingRef.current) formProps.onClose();
      }}
    >
      <DialogContent size="md">
        <ConnectionForm {...formProps} isSavingRef={isSavingRef} />
      </DialogContent>
    </Dialog>
  );
}
