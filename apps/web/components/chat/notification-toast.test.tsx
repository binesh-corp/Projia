/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  setToast: vi.fn(),
  push: vi.fn(),
  read: vi.fn(() => Promise.resolve()),
  activeId: undefined as string | undefined,
  arrived: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@plane/blocks/toast", () => ({ setToast: state.setToast }));
vi.mock("@plane/i18n", () => ({
  useTranslation: () => ({ t: (key: string, values?: { name: string }) => `${key}:${values?.name ?? ""}` }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/hooks/store/use-chat", () => ({
  useChat: () => ({
    activeId: state.activeId,
    arrivedNotification: state.arrived,
    markNotificationsRead: state.read,
  }),
}));
vi.mock("./use-chat-names", () => ({ useChatNames: () => ({ personName: () => "Sara" }) }));

import { useChatNotificationToast } from "./notification-toast";

function Probe() {
  useChatNotificationToast("acme");
  return null;
}

const arrived = { id: "n1", kind: "message", conversation_id: "c1", message_id: "m1", actor_id: "u2", preview: "hi" };

const visibility = (value: string) =>
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });

describe("chat notification toast", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.activeId = undefined;
    state.arrived = arrived;
    visibility("visible");
  });
  afterEach(() => visibility("visible"));

  it("says who wrote and what", () => {
    render(<Probe />);
    expect(state.setToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: "info", title: "chat.messaged:Sara", message: "hi" })
    );
  });

  it("opens the message and marks it read", () => {
    render(<Probe />);
    state.setToast.mock.calls[0][0].actionItems[0].onClick();
    expect(state.read).toHaveBeenCalledWith("acme", ["n1"]);
    expect(state.push).toHaveBeenCalledWith("/acme/chat/c1?message=m1");
  });

  it("stays quiet for the conversation on screen", () => {
    state.activeId = "c1";
    render(<Probe />);
    expect(state.setToast).not.toHaveBeenCalled();
  });

  it("still speaks when that conversation is in a hidden tab", () => {
    state.activeId = "c1";
    visibility("hidden");
    render(<Probe />);
    expect(state.setToast).toHaveBeenCalledOnce();
  });

  it("does nothing before anything arrives", () => {
    state.arrived = undefined;
    render(<Probe />);
    expect(state.setToast).not.toHaveBeenCalled();
  });
});
