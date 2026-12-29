/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Shapes returned by the git integration API (apps/api/plane/app/serializers/git.py).

import type { TGitTrigger } from "./helpers";

export type TGitProvider = "github" | "gitlab" | "gitea";

export type TGitAuthType = "token" | "oauth" | "github_app";

export type TGitConnectionStatus = "active" | "error" | "revoked";

export type TGitConnection = {
  id: string;
  workspace_id: string;
  provider: TGitProvider;
  name: string;
  base_url: string;
  auth_type: TGitAuthType;
  status: TGitConnectionStatus;
  last_error: string;
  last_verified_at: string | null;
  token_expires_at: string | null;
  app_id: string;
  installation_id: string;
  has_access_token: boolean;
  webhook_url: string;
  /** Only returned when the connection is created or its secret is rotated. */
  webhook_secret: string | null;
  created_at: string;
  updated_at: string;
};

export type TGitRepository = {
  id: string;
  connection_id: string;
  provider: TGitProvider;
  connection_name: string;
  external_id: string;
  name: string;
  full_name: string;
  url: string;
  clone_url: string;
  default_branch: string;
  is_private: boolean;
  webhook_id: string;
  capabilities: Record<string, boolean | string>;
  last_synced_at: string | null;
  /** Why the last sync of this repository failed; empty when it did not. */
  sync_error: string;
  created_at: string;
  updated_at: string;
};

export type TGitMapping = {
  id: string;
  project_id: string;
  repository: TGitRepository;
  is_active: boolean;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  /** Only returned by linking, when the repository is linked but its webhook could not be installed. */
  webhook_error?: string;
};

export type TGitRemoteRepository = {
  external_id: string;
  name: string;
  full_name: string;
  url: string;
  clone_url: string;
  default_branch: string;
  is_private: boolean;
  is_linked: boolean;
};

export type TGitBranch = {
  name: string;
  head_sha: string;
  is_default: boolean;
  url: string;
};

export type TGitPullRequest = {
  id: string;
  repository_id: string;
  repository_full_name: string;
  provider: TGitProvider;
  external_id: string;
  number: number;
  title: string;
  state: "open" | "closed" | "merged";
  is_draft: boolean;
  source_branch: string;
  target_branch: string;
  author_name: string;
  author_username: string;
  url: string;
  additions: number;
  deletions: number;
  changed_files: number;
  commits_count: number;
  mergeable: boolean | null;
  has_conflicts: boolean;
  merged_at: string | null;
  closed_at: string | null;
  last_synced_at: string | null;
};

export type TGitAutomationRule = {
  id: string;
  project_id: string;
  /** Null means any repository of the project. */
  repository_id: string | null;
  name: string;
  trigger: TGitTrigger;
  conditions: { target_branch?: string; source_branch?: string };
  action_type: "set_state";
  action_config: { state_id?: string };
  is_enabled: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type TGitLink = {
  id: string;
  kind: "branch" | "commit" | "pull_request" | "review" | "pipeline";
  external_id: string;
  title: string;
  url: string;
  state: string;
  branch_name: string;
  target_branch: string;
  source: "auto" | "manual";
  repository_id: string;
  repository_full_name: string;
  provider: string;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type TGitRepositoryInPanel = {
  mapping_id: string;
  repository_id: string;
  provider: TGitProvider;
  full_name: string;
  url: string;
  default_branch: string;
  webhook_installed: boolean;
  capabilities: Record<string, boolean | string>;
};

export type TGitDevelopmentPanel = {
  work_item_id: string;
  identifier: string;
  links: Record<TGitLink["kind"], TGitLink[]>;
  repositories: TGitRepositoryInPanel[];
};

export type TGitConnectionPayload = {
  provider: TGitProvider;
  name: string;
  base_url?: string;
  auth_type?: TGitAuthType;
  access_token?: string;
  refresh_token?: string;
  app_id?: string;
  app_private_key?: string;
  installation_id?: string;
  webhook_secret?: string;
  token_expires_at?: string | null;
};

export type TGitConnectionUpdatePayload = {
  name?: string;
  base_url?: string;
  access_token?: string;
  refresh_token?: string;
  app_private_key?: string;
  rotate_webhook_secret?: boolean;
  webhook_secret?: string;
  status?: TGitConnectionStatus;
};

export type TGitLinkRepositoryPayload = {
  connection_id: string;
  external_id?: string;
  full_name?: string;
  install_webhook?: boolean;
};

export type TGitAutomationRulePayload = Partial<
  Pick<
    TGitAutomationRule,
    "repository_id" | "name" | "trigger" | "conditions" | "action_type" | "action_config" | "is_enabled"
  >
>;

export type TGitManualLinkPayload = {
  repository_id: string;
  kind: TGitLink["kind"];
  url: string;
  title?: string;
  external_id?: string;
  state?: string;
  branch_name?: string;
};

export type TGitCreateBranchPayload = {
  repository_id: string;
  name: string;
  from_branch?: string;
  work_item_id?: string;
};

export type TGitCreatedBranch = {
  name: string;
  url: string;
  from_branch: string;
  linked_work_items: string[];
};

export type TGitCreatePullRequestPayload = {
  repository_id: string;
  source_branch: string;
  title: string;
  target_branch?: string;
  body?: string;
  draft?: boolean;
  work_item_id?: string;
};
