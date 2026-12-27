/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IPartialProject, IProjectView } from "@plane/types";
import { EViewAccess } from "@plane/types";

type TProjectViewAccessPolicy = Pick<IPartialProject, "default_view_access" | "members_can_change_view_access">;

type TViewAccessInput = {
  isProjectAdmin: boolean;
  project: TProjectViewAccessPolicy | null | undefined;
  /** Access stored on the view or picked in the form; empty for an untouched new view. */
  selectedAccess: EViewAccess | undefined;
  isShared: boolean;
};

/** What the view form shows for the access of a view. Mirrors the rules of the view API. */
export const getViewAccessState = ({ isProjectAdmin, project, selectedAccess, isShared }: TViewAccessInput) => {
  const canChooseAccess = isProjectAdmin || (project?.members_can_change_view_access ?? true);
  const defaultAccess = project?.default_view_access ?? EViewAccess.PUBLIC;
  const access = isShared ? EViewAccess.PUBLIC : (selectedAccess ?? defaultAccess);
  return { canChooseAccess, isAccessDisabled: isShared, access, defaultAccess };
};

/** The access fields to send; fields the user may not set are left out. */
export const getViewAccessPayload = (input: TViewAccessInput): Partial<Pick<IProjectView, "access" | "is_locked">> => {
  const { canChooseAccess, access } = getViewAccessState(input);
  return {
    ...(canChooseAccess ? { access } : {}),
    ...(input.isProjectAdmin ? { is_locked: input.isShared } : {}),
  };
};

/** A shared (locked) view is edited by project admins only, any other view by its owner. */
export const canEditView = ({
  isLocked,
  isOwner,
  isProjectAdmin,
}: {
  isLocked: boolean | undefined;
  isOwner: boolean;
  isProjectAdmin: boolean;
}) => (isLocked ? isProjectAdmin : isOwner);
