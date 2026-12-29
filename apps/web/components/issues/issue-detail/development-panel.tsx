/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
// services
import { GitService } from "@/services/git.service";
// types
import type { TGitDevelopmentPanel, TGitLink } from "@/components/git/types";

const gitService = new GitService();

const KIND_LABEL: Record<TGitLink["kind"], string> = {
  branch: "شاخه",
  commit: "کامیت",
  pull_request: "پول‌ریکوئست / مرج‌ریکوئست",
  review: "بازبینی",
  pipeline: "پایپ‌لاین",
};

const STATE_LABEL: Record<string, string> = {
  open: "باز",
  closed: "بسته",
  merged: "مرج‌شده",
  success: "موفق",
  failed: "ناموفق",
  running: "در حال اجرا",
  pending: "در انتظار",
  canceled: "لغو‌شده",
  skipped: "رد‌شده",
  approved: "تأیید‌شده",
  changes_requested: "نیاز به تغییر",
  commented: "نظر داده‌شده",
  committed: "ثبت‌شده",
  deleted: "حذف‌شده",
};

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
};

/** Development panel: branches, commits, PRs/MRs, reviews and pipelines linked to a work item. */
export const GitDevelopmentPanel = observer(function GitDevelopmentPanel(props: Props) {
  const { workspaceSlug, projectId, issueId } = props;
  const [data, setData] = useState<TGitDevelopmentPanel | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setFailed(false);
    gitService
      .fetchDevelopmentPanel(workspaceSlug, projectId, issueId)
      .then((result) => {
        if (active) setData(result);
        return result;
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [workspaceSlug, projectId, issueId]);

  const copy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((value) => (value === key ? null : value)), 1500);
    } catch {
      // Clipboard can be blocked by the browser; the user can still copy manually.
    }
  }, []);

  if (failed || !data) return null;

  const links: TGitLink[] = [
    ...(data.links.pull_request ?? []),
    ...(data.links.branch ?? []),
    ...(data.links.commit ?? []),
    ...(data.links.review ?? []),
    ...(data.links.pipeline ?? []),
  ];

  const hasRepositories = data.repositories.length > 0;
  if (!hasRepositories) return null;

  return (
    <section className="flex flex-col gap-2 border-t border-subtle pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body-xs-medium text-secondary">توسعه (Git)</h3>
        <span className="text-body-xs-regular text-tertiary">
          {hasRepositories ? data.repositories.map((repo) => repo.full_name).join("، ") : ""}
        </span>
      </div>

      {links.length === 0 ? (
        <p className="text-body-xs-regular text-tertiary">
          هنوز شاخه، کامیت یا پول‌ریکوئستی به این تسک وصل نشده است. شناسه {data.identifier} را در پیام کامیت یا نام شاخه
          بنویسید.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {links.map((link) => (
            <li
              key={link.id}
              className="flex items-start justify-between gap-2 rounded-md border border-subtle px-2.5 py-2"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex min-w-0 items-center gap-1.5 text-body-xs-medium">
                  <span className="shrink-0 text-tertiary">{KIND_LABEL[link.kind] ?? link.kind}</span>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate text-primary hover:underline"
                    title={link.title || link.external_id}
                  >
                    {link.title || link.branch_name || link.external_id}
                  </a>
                  {link.state && (
                    <span className="shrink-0 text-tertiary">{STATE_LABEL[link.state] ?? link.state}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-body-xs-regular text-tertiary">
                  {link.branch_name && <span dir="ltr">{link.branch_name}</span>}
                  {link.target_branch && <span dir="ltr">→ {link.target_branch}</span>}
                  {link.source === "manual" && <span>دستی</span>}
                </div>
              </div>
              {link.branch_name && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    stretch="auto"
                    label={copied === `branch:${link.id}` ? "کپی شد" : "کپی نام شاخه"}
                    onClick={() => void copy(link.branch_name, `branch:${link.id}`)}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    stretch="auto"
                    label={copied === `cmd:${link.id}` ? "کپی شد" : "کپی دستور Git"}
                    onClick={() => void copy(`git fetch origin && git checkout ${link.branch_name}`, `cmd:${link.id}`)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
