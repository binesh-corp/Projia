/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Automation triggers, same list as apps/api/plane/utils/git/automation.py. */
export const GIT_TRIGGERS = [
  "pull_request.opened",
  "pull_request.reopened",
  "pull_request.merged",
  "pull_request.closed",
  "review.approved",
  "review.changes_requested",
  "pipeline.success",
  "pipeline.failed",
  "branch.created",
] as const;

export type TGitTrigger = (typeof GIT_TRIGGERS)[number];

const BRANCH_NAME_MAX_LENGTH = 60;

/** Only pull request and review rules can be narrowed to a target branch. */
export const supportsTargetBranch = (trigger: string): boolean =>
  trigger.startsWith("pull_request.") || trigger.startsWith("review.");

/** `<identifier>-<title slug>`, keeping only ASCII letters and digits of the title. */
export const defaultBranchName = (identifier: string, title: string): string => {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) return identifier;
  return `${identifier}-${slug}`.slice(0, BRANCH_NAME_MAX_LENGTH).replace(/-$/, "");
};

/** The message of an API rejection: `{ error }` or serializer field errors. */
export const gitErrorMessage = (error: unknown, fallback: string): string => {
  if (!error || typeof error !== "object") return fallback;
  const data = error as Record<string, unknown>;
  for (const value of [data.error, ...Object.values(data)]) {
    const message: unknown = Array.isArray(value) ? value[0] : value;
    if (typeof message === "string" && message) return message;
  }
  return fallback;
};
