/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { beforeEach, describe, expect, it, vi } from "vitest";

const lib = vi.hoisted(() => ({
  config: vi.fn(),
  isPushSupported: vi.fn(),
  isPushOn: vi.fn(),
  turnPushOn: vi.fn(),
  turnPushOff: vi.fn(),
  platform: vi.fn(),
  installed: vi.fn(),
  setToast: vi.fn(),
}));

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@plane/blocks/toast", () => ({ setToast: lib.setToast }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "sara" } }) }));
vi.mock("@/lib/pwa/platform", () => ({ getMobilePlatform: lib.platform, isInstalledApp: lib.installed }));
vi.mock("@/lib/pwa/push", () => lib);
vi.mock("@/services/push.service", () => ({
  PushService: class {
    config = lib.config;
  },
}));

const { PushNotificationsSettings } = await import("./push-notifications-settings");

const open = () =>
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <PushNotificationsSettings />
    </SWRConfig>
  );
const findSwitch = () => screen.findByRole("switch");
const tapSwitch = async () => {
  const element = await findSwitch();
  await waitFor(() => expect(element.getAttribute("aria-disabled")).not.toBe("true"));
  await act(async () => {
    fireEvent.click(element);
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  // jsdom has no PointerEvent, which the switch sends itself
  vi.stubGlobal("PointerEvent", MouseEvent);
  vi.stubGlobal("Notification", { permission: "default" });
  lib.config.mockResolvedValue({ enabled: true, public_key: "KEY" });
  lib.isPushSupported.mockReturnValue(true);
  lib.isPushOn.mockResolvedValue(false);
  lib.platform.mockReturnValue(null);
  lib.installed.mockReturnValue(false);
});

describe("the push switch of this device", () => {
  it("turns on for this person with the server's key", async () => {
    lib.turnPushOn.mockImplementation(async () => {
      lib.isPushOn.mockResolvedValue(true);
      return "granted";
    });
    open();

    await tapSwitch();

    expect(lib.turnPushOn).toHaveBeenCalledWith("KEY", "sara");
    await waitFor(async () => expect((await findSwitch()).getAttribute("aria-checked")).toBe("true"));
  });

  it("turns off", async () => {
    lib.isPushOn.mockResolvedValue(true);
    open();
    await waitFor(async () => expect((await findSwitch()).getAttribute("aria-checked")).toBe("true"));

    await tapSwitch();

    expect(lib.turnPushOff).toHaveBeenCalled();
  });

  it("stays off and says why when the person refuses", async () => {
    lib.turnPushOn.mockImplementation(async () => {
      vi.stubGlobal("Notification", { permission: "denied" });
      return "denied";
    });
    open();

    await tapSwitch();

    expect(await screen.findByText("pwa.push_blocked")).toBeTruthy();
    expect((await findSwitch()).getAttribute("aria-checked")).toBe("false");
    expect(lib.setToast).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    lib.turnPushOn.mockRejectedValue(new Error("offline"));
    open();

    await tapSwitch();

    expect(lib.setToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });

  it("tells iPhone users to install first, and does not when they have", async () => {
    lib.platform.mockReturnValue("ios");
    lib.isPushSupported.mockReturnValue(false);
    const view = open();
    expect(await screen.findByText("pwa.push_needs_install")).toBeTruthy();
    view.unmount();

    lib.installed.mockReturnValue(true);
    open();
    expect(await screen.findByText("pwa.push_unsupported")).toBeTruthy();
  });

  it("is absent when the plan or the server has no push", async () => {
    lib.config.mockResolvedValue({ enabled: false, public_key: "" });
    const { container } = open();

    await waitFor(() => expect(lib.config).toHaveBeenCalled());
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
  });
});
