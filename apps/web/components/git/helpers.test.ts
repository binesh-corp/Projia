/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import {
  GIT_TRIGGERS,
  defaultBranchName,
  gitCheckoutCommand,
  gitErrorMessage,
  isKnownGitState,
  supportsTargetBranch,
} from "./helpers";

describe("defaultBranchName", () => {
  it("joins the identifier and the slugged title", () => {
    expect(defaultBranchName("P-125", "Fix login: 500 error!")).toBe("P-125-fix-login-500-error");
  });

  it("keeps only the identifier when the title has no ASCII letters or digits", () => {
    expect(defaultBranchName("P-1", "رفع خطای ورود")).toBe("P-1");
  });

  it("stays within 60 characters", () => {
    expect(defaultBranchName("P-1", "a".repeat(200)).length).toBeLessThanOrEqual(60);
  });
});

describe("supportsTargetBranch", () => {
  it("is true for pull request and review triggers only", () => {
    expect(supportsTargetBranch("review.approved")).toBe(true);
    expect(supportsTargetBranch("pipeline.failed")).toBe(false);
    expect(GIT_TRIGGERS.filter(supportsTargetBranch)).toHaveLength(6);
  });
});

describe("gitErrorMessage", () => {
  it("reads the API error and serializer errors, else the fallback", () => {
    expect(gitErrorMessage({ error: "Invalid branch name" }, "x")).toBe("Invalid branch name");
    expect(gitErrorMessage({ name: ["Required"] }, "x")).toBe("Required");
    expect(gitErrorMessage(undefined, "x")).toBe("x");
  });
});

describe("gitCheckoutCommand", () => {
  it("quotes a branch name the shell would interpret", () => {
    expect(gitCheckoutCommand("feat/P-1_fix.v2")).toBe("git fetch origin && git checkout feat/P-1_fix.v2");
    expect(gitCheckoutCommand("a;rm$(x)'b")).toBe("git fetch origin && git checkout 'a;rm$(x)'\\''b'");
  });

  it("gives no command for a name git or the terminal would act on", () => {
    expect(gitCheckoutCommand("--upload-pack=x")).toBeNull();
    expect(gitCheckoutCommand("a\nrm -rf ~")).toBeNull();
    expect(gitCheckoutCommand("a\u001b[2J")).toBeNull();
  });
});

describe("isKnownGitState", () => {
  it("rejects states without a translation", () => {
    expect(isKnownGitState("dismissed")).toBe(true);
    expect(isKnownGitState("neutral")).toBe(false);
  });
});
