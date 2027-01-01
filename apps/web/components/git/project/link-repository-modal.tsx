/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import Link from "next/link";
import useSWRInfinite from "swr/infinite";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { CheckboxField } from "@makeplane/propel/components/checkbox-field";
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
import { cn } from "@plane/utils";
// services
import { GitService } from "@/services/git.service";
// local imports
import { GIT_PROVIDER_NAMES } from "../connections/connection-list";
import { CopyField } from "../connections/webhook-secret-modal";
import { gitErrorMessage } from "../helpers";
import type { TGitConnection, TGitMapping, TGitRemoteRepository } from "../types";

const gitService = new GitService();

/** A shorter page is taken as the last one. Gitea caps pages at 50, the others send 100. */
const MIN_FULL_PAGE = 50;

type FormProps = {
  workspaceSlug: string;
  projectId: string;
  /** Undefined while loading. */
  connections: TGitConnection[] | undefined;
  connectionsError: unknown;
  /** Repositories already linked to this project. */
  mappings: TGitMapping[];
  onClose: () => void;
  onLinked: () => void;
};

function FormHeader({ title }: { title: string }) {
  return (
    <DialogHeader>
      <DialogHeading>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeading>
    </DialogHeader>
  );
}

/** Mounted only while the dialog is open, so every opening starts clean. */
function LinkRepositoryForm(props: FormProps & { isSavingRef: RefObject<boolean> }) {
  const { workspaceSlug, projectId, connections, connectionsError, mappings, onClose, onLinked, isSavingRef } = props;
  // states
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TGitRemoteRepository | null>(null);
  const [fullName, setFullName] = useState("");
  const [installWebhook, setInstallWebhook] = useState(true);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // set when the repository is linked but its webhook could not be installed
  const [webhookError, setWebhookError] = useState("");
  // hooks
  const { t } = useTranslation();
  // derived values
  const usable = connections?.filter((connection) => connection.status !== "revoked") ?? [];
  const connection = usable.find((item) => item.id === selectedConnectionId) ?? usable[0];
  const connectionId = connection?.id;

  const {
    data: pages,
    error: listError,
    size,
    setSize,
    isValidating,
  } = useSWRInfinite(
    (index, previous: TGitRemoteRepository[] | null) =>
      connectionId && !(previous && previous.length < MIN_FULL_PAGE)
        ? (["GIT_REMOTE_REPOSITORIES", connectionId, index + 1] as const)
        : null,
    ([, id, page]) => gitService.listRemoteRepositories(workspaceSlug, id, page),
    { revalidateFirstPage: false, revalidateOnFocus: false }
  );

  const lastPage = pages?.[pages.length - 1];
  const hasMore = !!lastPage && lastPage.length >= MIN_FULL_PAGE;
  const query = search.trim().toLowerCase();
  const repositories = (pages ?? []).flat().filter((repo) => repo.full_name.toLowerCase().includes(query));
  const linkedHere = new Set(
    mappings.filter((m) => m.repository.connection_id === connectionId).map((m) => m.repository.external_id)
  );
  const typedName = fullName.trim().replace(/^\/+|\/+$/g, "");
  const canSubmit = !!connectionId && (!!selected || typedName.includes("/"));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isSubmitting || !connectionId) return;
    setError("");
    setIsSubmitting(true);
    isSavingRef.current = true;
    try {
      const mapping = await gitService.linkRepository(workspaceSlug, projectId, {
        connection_id: connectionId,
        // GitHub and Gitea look repositories up by name, so it is always sent
        ...(selected ? { external_id: selected.external_id, full_name: selected.full_name } : { full_name: typedName }),
        install_webhook: installWebhook,
      });
      onLinked();
      if (mapping.webhook_error) setWebhookError(mapping.webhook_error);
      else onClose();
    } catch (rejection) {
      setError(gitErrorMessage(rejection, t("git_integration.project.link.failed")));
      setIsSubmitting(false);
    }
    isSavingRef.current = false;
  };

  if (webhookError && connection) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <DialogMain>
          <FormHeader title={t("git_integration.project.link.webhook_title")} />
          <DialogBody tabIndex={0}>
            <div className="space-y-4">
              <p role="alert" className="text-body-xs-regular break-words text-danger-primary">
                <bdi>{webhookError}</bdi>
              </p>
              <p className="text-body-xs-regular text-secondary">{t("git_integration.project.link.webhook_steps")}</p>
              <CopyField label={t("git_integration.connections.secret.url")} value={connection.webhook_url} />
              <p className="text-body-xs-regular text-tertiary">{t("git_integration.project.link.webhook_secret")}</p>
              <Link
                href={`/${workspaceSlug}/settings/git/`}
                className="text-body-xs-medium text-accent-primary hover:underline"
              >
                {t("git_integration.project.link.open_workspace_settings")}
              </Link>
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={t("git_integration.project.link.done")}
            onClick={onClose}
          />
        </DialogActions>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogMain>
        <FormHeader title={t("git_integration.project.link.title")} />
        <DialogBody tabIndex={0}>
          {!connection ? (
            <div className="space-y-2 text-body-xs-regular">
              {connectionsError ? (
                <p role="alert" className="text-danger-primary">
                  {gitErrorMessage(connectionsError, t("git_integration.connections.load_failed"))}
                </p>
              ) : !connections ? (
                <p className="text-tertiary">{t("git_integration.project.link.loading")}</p>
              ) : (
                <>
                  <p className="text-secondary">{t("git_integration.project.link.no_connections")}</p>
                  <Link
                    href={`/${workspaceSlug}/settings/git/`}
                    className="font-medium text-accent-primary hover:underline"
                  >
                    {t("git_integration.project.link.open_workspace_settings")}
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <SelectField<string>
                size="lg"
                label={t("git_integration.project.link.connection")}
                value={connection.id}
                onValueChange={(value) => {
                  if (!value) return;
                  setSelectedConnectionId(value);
                  setSelected(null);
                  setError("");
                }}
                options={usable.map((item) => ({
                  value: item.id,
                  label: `${item.name} (${GIT_PROVIDER_NAMES[item.provider]})`,
                }))}
                itemToStringLabel={(value) => usable.find((item) => item.id === value)?.name ?? ""}
              />
              <div className="space-y-2">
                <InputField
                  size="lg"
                  orientation="vertical"
                  name="search"
                  label={t("git_integration.project.link.repository")}
                  placeholder={t("git_integration.project.link.search")}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    // a pick that the new search may no longer show must not be linked unseen
                    setSelected(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                />
                <ul
                  className={cn(
                    "max-h-48 overflow-y-auto rounded-md border border-subtle",
                    // a failed load is not "no repositories found"; the error below says why
                    listError && repositories.length === 0 && "hidden"
                  )}
                >
                  {repositories.map((repo) => {
                    const isLinked = linkedHere.has(repo.external_id);
                    const isSelected = selected?.external_id === repo.external_id;
                    return (
                      <li key={repo.external_id}>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          disabled={isLinked}
                          onClick={() => {
                            setSelected(isSelected ? null : repo);
                            setFullName("");
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 px-3 py-1.5 text-body-xs-regular text-primary hover:bg-layer-1 disabled:cursor-not-allowed disabled:text-tertiary",
                            isSelected && "bg-accent-subtle"
                          )}
                        >
                          <span className="truncate" dir="ltr">
                            {repo.full_name}
                          </span>
                          {isLinked && (
                            <span className="shrink-0 text-caption-sm-regular">
                              {t("git_integration.project.link.linked")}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                  {repositories.length === 0 && (
                    <li className="px-3 py-2 text-body-xs-regular text-tertiary">
                      {!pages && !listError
                        ? t("git_integration.project.link.loading")
                        : t("git_integration.project.link.no_results")}
                    </li>
                  )}
                </ul>
                {listError && (
                  <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
                    {gitErrorMessage(listError, t("git_integration.project.link.list_failed"))}
                  </p>
                )}
                {hasMore && (
                  <Button
                    variant="secondary"
                    size="sm"
                    stretch="auto"
                    label={t("git_integration.project.link.load_more")}
                    loading={isValidating}
                    onClick={() => void setSize(size + 1)}
                  />
                )}
              </div>
              <InputField
                size="lg"
                orientation="vertical"
                name="full_name"
                dir="ltr"
                placeholder="owner/name"
                label={t("git_integration.project.link.full_name")}
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value);
                  setSelected(null);
                }}
              />
              <CheckboxField
                size="lg"
                stretch="full"
                name="install_webhook"
                label={t("git_integration.project.link.install_webhook")}
                description={t("git_integration.project.link.install_webhook_hint")}
                checked={installWebhook}
                onCheckedChange={(checked) => setInstallWebhook(checked === true)}
              />
              {error && (
                <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
                  {error}
                </p>
              )}
            </div>
          )}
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
          label={t("git_integration.project.repositories.link")}
        />
      </DialogActions>
    </form>
  );
}

type Props = FormProps & { isOpen: boolean };

export function LinkRepositoryModal(props: Props) {
  const { isOpen, ...formProps } = props;
  // closing while saving would drop the answer, and with it a webhook error
  const isSavingRef = useRef(false);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSavingRef.current) formProps.onClose();
      }}
    >
      <DialogContent size="md">
        <LinkRepositoryForm {...formProps} isSavingRef={isSavingRef} />
      </DialogContent>
    </Dialog>
  );
}
