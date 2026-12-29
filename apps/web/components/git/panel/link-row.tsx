/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { copyTextToClipboard } from "@plane/utils";
// local imports
import { gitCheckoutCommand, isKnownGitState } from "../helpers";
import type { TGitLink } from "../types";

type Props = {
  link: TGitLink;
  /** Set only for a manual link the user may delete. */
  onDelete?: () => void;
};

export function GitLinkRow({ link, onDelete }: Props) {
  // hooks
  const { t } = useTranslation();
  // derived values
  const checkoutCommand = gitCheckoutCommand(link.branch_name);

  const copy = async (text: string) => {
    try {
      await copyTextToClipboard(text);
      setToast({ type: "success", title: t("toast.success"), message: t("git_integration.connections.secret.copied") });
    } catch {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("git_integration.connections.secret.copy_failed"),
      });
    }
  };

  return (
    <li className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-subtle px-2.5 py-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-1.5 text-body-xs-medium">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-primary hover:underline"
            title={link.title || link.external_id}
            dir="auto"
            // a branch name is an identifier, so it keeps Latin digits in Persian and Arabic
            data-latin-digits={!link.title || link.title === link.branch_name ? true : undefined}
          >
            {link.title || link.branch_name || link.external_id}
          </a>
          {link.state && (
            <span className="shrink-0 text-tertiary">
              {isKnownGitState(link.state) ? t(`git_integration.states.${link.state}`) : link.state.replace(/_/g, " ")}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-body-xs-regular text-tertiary">
          <bdi data-latin-digits>{link.repository_full_name}</bdi>
          {(link.branch_name || link.target_branch) && (
            // one left-to-right run, so the arrow points at the target in right-to-left pages too
            <span dir="ltr" data-latin-digits>
              {link.branch_name}
              {link.target_branch && ` → ${link.target_branch}`}
            </span>
          )}
          {link.source === "manual" && <span>{t("git_integration.panel.manual")}</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1">
        {link.branch_name && (
          <>
            <Button
              variant="ghost"
              size="sm"
              stretch="auto"
              label={t("git_integration.panel.copy_branch")}
              onClick={() => void copy(link.branch_name)}
            />
            {checkoutCommand && (
              <Button
                variant="ghost"
                size="sm"
                stretch="auto"
                label={t("git_integration.panel.copy_command")}
                onClick={() => void copy(checkoutCommand)}
              />
            )}
          </>
        )}
        {onDelete && (
          <Button
            variant="ghost"
            size="sm"
            stretch="auto"
            label={t("git_integration.panel.delete_link")}
            onClick={onDelete}
          />
        )}
      </div>
    </li>
  );
}
