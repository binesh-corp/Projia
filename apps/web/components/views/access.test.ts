/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { EViewAccess } from "@plane/types";
import { canEditView, getViewAccessPayload, getViewAccessState } from "./access";

const lockedDown = { default_view_access: EViewAccess.PRIVATE, members_can_change_view_access: false };
const base = { isProjectAdmin: false, project: lockedDown, selectedAccess: undefined, isShared: false };

describe("getViewAccessState", () => {
  it("pre-selects the project default for a new view", () => {
    expect(getViewAccessState({ ...base, isProjectAdmin: true }).access).toBe(EViewAccess.PRIVATE);
  });

  it("falls back to public when the project has no policy", () => {
    const state = getViewAccessState({ ...base, project: undefined });
    expect(state).toMatchObject({ canChooseAccess: true, access: EViewAccess.PUBLIC });
  });

  it("hides the choice from members when the project forbids it, but not from admins", () => {
    expect(getViewAccessState(base).canChooseAccess).toBe(false);
    expect(getViewAccessState({ ...base, isProjectAdmin: true }).canChooseAccess).toBe(true);
  });

  it("forces a shared view to public and disables the choice", () => {
    const state = getViewAccessState({
      ...base,
      isProjectAdmin: true,
      selectedAccess: EViewAccess.PRIVATE,
      isShared: true,
    });
    expect(state).toMatchObject({ access: EViewAccess.PUBLIC, isAccessDisabled: true });
  });
});

describe("getViewAccessPayload", () => {
  it("sends nothing for a member who may not choose", () => {
    expect(getViewAccessPayload({ ...base, selectedAccess: EViewAccess.PUBLIC })).toEqual({});
  });

  it("sends only access for a member who may choose", () => {
    const project = { ...lockedDown, members_can_change_view_access: true };
    expect(getViewAccessPayload({ ...base, project })).toEqual({ access: EViewAccess.PRIVATE });
  });

  it("sends the shared flag for admins", () => {
    expect(getViewAccessPayload({ ...base, isProjectAdmin: true, isShared: true })).toEqual({
      access: EViewAccess.PUBLIC,
      is_locked: true,
    });
  });
});

describe("canEditView", () => {
  it("lets only admins edit a shared view", () => {
    expect(canEditView({ isLocked: true, isOwner: true, isProjectAdmin: false })).toBe(false);
    expect(canEditView({ isLocked: true, isOwner: false, isProjectAdmin: true })).toBe(true);
  });

  it("lets only the owner edit other views", () => {
    expect(canEditView({ isLocked: false, isOwner: true, isProjectAdmin: false })).toBe(true);
    expect(canEditView({ isLocked: false, isOwner: false, isProjectAdmin: true })).toBe(false);
  });
});
