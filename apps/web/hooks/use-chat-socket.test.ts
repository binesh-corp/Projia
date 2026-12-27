/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({ catchUp: vi.fn(() => Promise.resolve()), applyEvent: vi.fn() }));
vi.mock("@/hooks/store/use-chat", () => ({ useChat: () => chat }));
vi.mock("@/hooks/use-workspace-feature-flag", () => ({ useWorkspaceFeatureFlag: () => () => true }));

const route = vi.hoisted(() => ({ projectId: undefined as string | undefined, pathname: "/acme/" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: route.projectId }),
  usePathname: () => route.pathname,
}));
const presence = vi.hoisted(() => ({
  spotlightIn: vi.fn(() => ({ user_id: "me", data: {} })),
  applyEvent: vi.fn(),
  reset: vi.fn(),
}));
vi.mock("@/hooks/store/use-presence", () => ({ usePresence: () => presence }));
const user = vi.hoisted(() => ({ data: { id: "me" } }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => user }));
vi.mock("@/hooks/store/use-workspace", () => ({ useWorkspace: () => ({ getWorkspaceBySlug: () => ({ id: "w1" }) }) }));

const { useChatSocket } = await import("./use-chat-socket");

class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readyState = 1;
  send = vi.fn();
  constructor() {
    super();
    FakeSocket.last = this;
  }
  close() {}
  receive(data: object) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(data) }));
  }
}

describe("useChatSocket", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("WebSocket", FakeSocket);
    route.projectId = undefined;
    route.pathname = "/acme/";
    user.data = { id: "me" };
  });

  const paths = () => FakeSocket.last.send.mock.calls.map(([raw]) => JSON.parse(raw as string).path);
  const openProject = () => {
    route.projectId = "p1";
    route.pathname = "/acme/projects/p1/issues/";
    const view = renderHook(() => useChatSocket("acme"));
    act(() => FakeSocket.last.receive({ type: "ready" }));
    return view;
  };

  it("sends where the presenter is, at once and on every page change", () => {
    const view = openProject();

    route.pathname = "/acme/projects/p1/cycles/";
    view.rerender();
    route.pathname = "/acme/settings/";
    view.rerender();

    expect(paths()).toEqual(["/acme/projects/p1/issues/", "/acme/projects/p1/cycles/", undefined]);
  });

  it("sends no path, and no extra heartbeat, for someone who is not presenting", () => {
    user.data = { id: "someone-else" };
    const view = openProject();

    route.pathname = "/acme/projects/p1/cycles/";
    view.rerender();

    expect(paths()).toEqual([undefined]);
  });

  it("catches up once the server says it is listening, not on open", () => {
    renderHook(() => useChatSocket("acme"));
    chat.catchUp.mockClear();

    FakeSocket.last.dispatchEvent(new Event("open"));
    expect(chat.catchUp).not.toHaveBeenCalled();

    FakeSocket.last.receive({ type: "ready" });
    expect(chat.catchUp).toHaveBeenCalledTimes(1);
    expect(chat.applyEvent).not.toHaveBeenCalled();
  });

  it("waits longer each time the server refuses it", () => {
    vi.useFakeTimers();
    renderHook(() => useChatSocket("acme"));
    const refuse = () => {
      const socket = FakeSocket.last;
      socket.dispatchEvent(new Event("open"));
      socket.dispatchEvent(new Event("close"));
      return socket;
    };

    const first = refuse();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.last).not.toBe(first);
    const second = refuse();
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.last).toBe(second);
    vi.advanceTimersByTime(1000);
    expect(FakeSocket.last).not.toBe(second);
    vi.useRealTimers();
  });
});
