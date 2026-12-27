/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatWorkerService } from "@plane/services";
import ChatWorkersPage from "../app/(all)/(dashboard)/workers/page";

// jsdom has none of these, which the dialog and the table's scroll area ask for
vi.stubGlobal("PointerEvent", window.MouseEvent);
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);
Object.assign(Element.prototype, { getAnimations: () => [] });

const stored = {
  id: "w1",
  name: "worker-1",
  address: "10.0.0.5:3020",
  status: "active" as const,
  online: true,
  last_heartbeat_at: "2026-12-27T10:00:00Z",
  partition_count: 8,
  created_at: "2026-12-27T09:00:00Z",
};

const show = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
      <MemoryRouter>
        <ChatWorkersPage />
      </MemoryRouter>
    </SWRConfig>
  );

const openDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "افزودن ورکر" }));
  return within(await screen.findByRole("dialog"));
};

describe("chat workers screen", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("lists the workers", async () => {
    vi.spyOn(ChatWorkerService.prototype, "list").mockResolvedValue([stored]);
    show();
    expect(await screen.findByText("worker-1")).toBeTruthy();
    expect(screen.getByText("10.0.0.5:3020")).toBeTruthy();
  });

  it("says when there is no worker", async () => {
    vi.spyOn(ChatWorkerService.prototype, "list").mockResolvedValue([]);
    show();
    expect(await screen.findByText("هنوز ورکری اضافه نشده است.")).toBeTruthy();
  });

  it("says when the list could not be read", async () => {
    vi.spyOn(ChatWorkerService.prototype, "list").mockRejectedValue({});
    show();
    expect(await screen.findByText("فهرست ورکرها خوانده نشد")).toBeTruthy();
  });

  it("shows a new credential once and forgets it when the dialog closes", async () => {
    vi.spyOn(ChatWorkerService.prototype, "list").mockResolvedValue([]);
    const add = vi
      .spyOn(ChatWorkerService.prototype, "add")
      .mockResolvedValue({ worker: stored, credential: "secret-credential" });
    show();

    let dialog = await openDialog();
    fireEvent.change(dialog.getByLabelText("نام"), { target: { value: " worker-1 " } });
    fireEvent.change(dialog.getByLabelText("آدرس"), { target: { value: "10.0.0.5:3020" } });
    fireEvent.click(dialog.getByRole("button", { name: "ساخت ورکر" }));

    expect(await screen.findByText("secret-credential")).toBeTruthy();
    expect(add).toHaveBeenCalledWith({ name: "worker-1", address: "10.0.0.5:3020" });

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "بستن" }));
    await waitFor(() => expect(screen.queryByText("secret-credential")).toBeNull());

    dialog = await openDialog();
    expect(dialog.queryByText("secret-credential")).toBeNull();
    expect((dialog.getByLabelText("نام") as HTMLInputElement).value).toBe("");
  });

  it("deletes only after the confirmation", async () => {
    vi.spyOn(ChatWorkerService.prototype, "list").mockResolvedValue([stored]);
    const remove = vi.spyOn(ChatWorkerService.prototype, "remove").mockResolvedValue();
    show();

    fireEvent.click(await screen.findByRole("button", { name: "حذف" }));
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(confirm.getByRole("button", { name: "حذف ورکر" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("w1"));
  });
});
