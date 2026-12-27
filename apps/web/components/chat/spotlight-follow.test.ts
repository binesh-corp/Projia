/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PresenceStore } from "@/store/presence.store";

const route = vi.hoisted(() => ({
  projectId: "p1" as string | undefined,
  pathname: "",
  type: "PUSH",
  push: vi.fn(),
  isFlagOn: true,
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: route.projectId }),
  usePathname: () => route.pathname,
}));
vi.mock("react-router", () => ({ useNavigationType: () => route.type }));
vi.mock("@/hooks/use-app-router", () => ({ useAppRouter: () => ({ push: route.push }) }));
vi.mock("@/hooks/use-workspace-feature-flag", () => ({ useWorkspaceFeatureFlag: () => () => route.isFlagOn }));
const user = vi.hoisted(() => ({ data: { id: "me" } }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => user }));
const context = vi.hoisted(() => ({ presence: undefined as unknown }));
vi.mock("@/hooks/store/use-presence", () => ({ usePresence: () => context.presence }));

const { useSpotlightFollow } = await import("./spotlight-follow");

const page = (name: string) => `/acme/projects/p1/${name}/`;

let presence: PresenceStore;

const start = (userId = "host") =>
  presence.applyEvent({ type: "spotlight.started", project_id: "p1", user_id: userId, data: {} });
const stop = () => presence.applyEvent({ type: "spotlight.stopped", project_id: "p1", user_id: "host" });
const presenterGoes = (name: string, userId = "host") =>
  presence.applyEvent({ type: "spotlight.path", project_id: "p1", user_id: userId, path: page(name) });

/** A viewer on the chat page of the project; `go` is any navigation, `arrive` the one asked for. */
function viewer() {
  const view = renderHook(() => useSpotlightFollow("acme"));
  const go = (pathname: string, type = "PUSH") => {
    route.pathname = pathname;
    route.type = type;
    route.projectId = /\/projects\/([^/]+)\//.exec(pathname)?.[1];
    view.rerender();
  };
  const arrive = () => go(route.push.mock.lastCall?.[0] as string);
  return { go, arrive, update: () => view.rerender() };
}

describe("useSpotlightFollow", () => {
  beforeEach(() => {
    route.push.mockReset();
    route.projectId = "p1";
    route.pathname = page("chat");
    route.type = "PUSH";
    route.isFlagOn = true;
    presence = new PresenceStore();
    context.presence = presence;
  });

  it("takes a viewer who joins to the presenter, then to every new page", () => {
    start();
    presenterGoes("issues");
    const me = viewer();
    expect(route.push.mock.calls).toEqual([[page("issues")]]);
    me.arrive();

    presenterGoes("cycles");
    me.update();
    me.arrive();

    expect(route.push.mock.calls).toEqual([[page("issues")], [page("cycles")]]);
    expect(presence.isFollowing("p1")).toBe(true);
  });

  it("stays put when the viewer is already there, and ignores a repeated path", () => {
    start();
    presenterGoes("chat");
    const me = viewer();
    presenterGoes("chat");
    me.update();

    expect(route.push).not.toHaveBeenCalled();
  });

  it("keeps following when the presenter moves on before the viewer has arrived", () => {
    start();
    const me = viewer();
    presenterGoes("issues");
    me.update();
    presenterGoes("cycles");
    me.update();
    me.go(page("issues"));
    me.go(page("cycles"));

    expect(presence.isFollowing("p1")).toBe(true);
    expect(route.push).toHaveBeenCalledTimes(2);
  });

  it("does not count a redirect as the viewer's own navigation", () => {
    start();
    const me = viewer();
    me.go(page("modules"), "REPLACE");

    expect(presence.isFollowing("p1")).toBe(true);
  });

  it("turns follow off on the viewer's own navigation, and back on again from the banner", () => {
    start();
    presenterGoes("issues");
    const me = viewer();
    me.arrive();

    me.go(page("views"));
    expect(presence.isFollowing("p1")).toBe(false);
    presenterGoes("cycles");
    me.update();
    expect(route.push).toHaveBeenCalledTimes(1);

    presence.follow("p1");
    me.update();
    expect(route.push.mock.lastCall).toEqual([page("cycles")]);
    me.arrive();
    expect(presence.isFollowing("p1")).toBe(true);
  });

  it("turns follow off when the viewer leaves the project, and leaves it off on the way back", () => {
    start();
    presenterGoes("chat");
    const me = viewer();

    me.go("/acme/settings/");
    me.go(page("views"));

    expect(presence.isFollowing("p1")).toBe(false);
    expect(route.push).not.toHaveBeenCalled();
  });

  it("never moves the presenter", () => {
    start("me");
    presenterGoes("issues", "me");
    const me = viewer();
    me.go(page("views"));

    expect(route.push).not.toHaveBeenCalled();
    expect(presence.isFollowing("p1")).toBe(true);
  });

  it("forgets follow when the broadcast stops", () => {
    start();
    presenterGoes("chat");
    const me = viewer();
    me.go(page("views"));

    stop();
    me.update();
    expect(presence.isFollowing("p1")).toBe(true);
    me.go(page("cycles"));
    expect(presence.isFollowing("p1")).toBe(true);
    expect(route.push).not.toHaveBeenCalled();
  });

  it("does nothing while project_spotlight is off", () => {
    route.isFlagOn = false;
    start();
    presenterGoes("issues");
    const me = viewer();
    me.go(page("views"));

    expect(route.push).not.toHaveBeenCalled();
    expect(presence.isFollowing("p1")).toBe(true);
  });
});
