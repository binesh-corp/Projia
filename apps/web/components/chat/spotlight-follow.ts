/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef } from "react";
import { useParams, usePathname } from "next/navigation";
import { useNavigationType } from "react-router";
import { usePresence } from "@/hooks/store/use-presence";
import { useUser } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
import { useWorkspaceFeatureFlag } from "@/hooks/use-workspace-feature-flag";
import { presenterPath } from "@/store/presence.helpers";

/** What was last seen of the one broadcast a viewer is watching. */
export type TFollowSession = {
  projectId: string;
  pathname: string;
  target?: string;
  isFollowing: boolean;
  /** pages asked for by follow that the viewer has not reached yet */
  pending: string[];
};

type TFollowInput = {
  projectId: string;
  pathname: string;
  /** the presenter's page, when known */
  target?: string;
  isFollowing: boolean;
  /** a redirect rather than the viewer's own choice */
  isReplace: boolean;
};

const withSlash = (path: string) => (path.endsWith("/") ? path : `${path}/`);

/**
 * One change of page, presenter or follow switch, seen by a viewer.
 * A page change that follow did not ask for is the viewer's own, and turns follow off.
 */
export function followStep(session: TFollowSession | null, input: TFollowInput) {
  const pathname = withSlash(input.pathname);
  const target = input.target && withSlash(input.target);
  let pending = session?.pending ?? [];
  let isFollowing = input.isFollowing;

  if (session && session.pathname !== pathname) {
    if (!input.isReplace && pathname !== target && !pending.includes(pathname)) isFollowing = false;
    if (!isFollowing || pathname === target) pending = [];
  }

  // only a new page of the presenter, or follow being switched on, moves the viewer
  const isNews = !session?.isFollowing || session.target !== target;
  const navigate = isFollowing && isNews && target !== pathname ? input.target : undefined;
  if (navigate && target) pending = [...pending, target];

  return {
    session: { projectId: input.projectId, pathname, target, isFollowing, pending } satisfies TFollowSession,
    navigate,
    unfollow: input.isFollowing && !isFollowing,
  };
}

/**
 * Takes a viewer to each page the presenter opens. Mount it once per workspace, inside an
 * observer: it has to outlive the pages it moves between.
 */
export function useSpotlightFollow(workspaceSlug: string) {
  const presence = usePresence();
  const router = useAppRouter();
  const pathname = usePathname();
  const navigationType = useNavigationType();
  const projectId = useParams().projectId?.toString();
  const { data: currentUser } = useUser();
  const isEnabled = useWorkspaceFeatureFlag(workspaceSlug)("project_spotlight");
  const session = useRef<TFollowSession | null>(null);

  // read while rendering, so that the observer renders again when they change
  const spotlight = projectId ? presence.spotlightIn(projectId) : null;
  const presenterId = spotlight?.user_id;
  const target = projectId ? presenterPath(spotlight, workspaceSlug, projectId) : undefined;
  const isFollowing = !!projectId && presence.isFollowing(projectId);

  useEffect(() => {
    const step = (watched: string) => {
      const broadcast = presence.spotlightIn(watched);
      // nothing to follow: no flag, no broadcast, or the broadcast is the user's own
      if (!isEnabled || !currentUser || !broadcast || broadcast.user_id === currentUser.id) return null;
      const result = followStep(session.current?.projectId === watched ? session.current : null, {
        projectId: watched,
        pathname,
        target: presenterPath(broadcast, workspaceSlug, watched),
        isFollowing: presence.isFollowing(watched),
        isReplace: navigationType === "REPLACE",
      });
      if (result.unfollow) presence.unfollow(watched);
      if (result.navigate) router.push(result.navigate);
      return result.session;
    };

    const left = session.current?.projectId;
    // leaving the project is the viewer's own navigation too
    if (left && left !== projectId) step(left);
    session.current = projectId ? step(projectId) : session.current && step(session.current.projectId);
  }, [
    pathname,
    navigationType,
    projectId,
    presenterId,
    target,
    isFollowing,
    isEnabled,
    currentUser,
    workspaceSlug,
    presence,
    router,
  ]);
}
