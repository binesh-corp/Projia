/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstanceService } from "@plane/services";
import type { TContactMessage, TContactMessageListResponse } from "@plane/types";
import ContactMessagesPage from "../app/(all)/(dashboard)/contact-messages/page";

// jsdom has no PointerEvent, which the button constructs on click
vi.stubGlobal("PointerEvent", window.MouseEvent);

const message: TContactMessage = {
  id: "m1",
  name: "Sara",
  phone: "+989121234567",
  email: "sara@example.com",
  message: "Please call me",
  language: "fa",
  is_handled: false,
  created_at: "2026-12-25T10:00:00Z",
};

const answer = (results: TContactMessage[]) =>
  ({ results, total_results: results.length, total_pages: 1 }) as TContactMessageListResponse;

const show = () =>
  render(
    <MemoryRouter initialEntries={["/contact-messages/"]}>
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ContactMessagesPage />
      </SWRConfig>
    </MemoryRouter>
  );

const button = (name: RegExp) => screen.findByRole("button", { name });

describe("contact messages", () => {
  const list = vi.spyOn(InstanceService.prototype, "contactMessages");

  beforeEach(() => {
    list.mockReset().mockResolvedValue(answer([message]));
  });
  afterEach(cleanup);

  it("opens on the new messages, with a number and an address that can be used", async () => {
    show();
    expect((await screen.findByText(message.phone)).getAttribute("href")).toBe("tel:+989121234567");
    expect(screen.getByText(message.email).getAttribute("href")).toBe("mailto:sara@example.com");
    expect(screen.getByText(message.message)).toBeTruthy();
    expect(list).toHaveBeenCalledWith({ cursor: "20:0:0", per_page: 20, is_handled: false });
  });

  it("asks for the handled ones and for all", async () => {
    show();
    fireEvent.click(await button(/^(پیگیری‌شده|Handled)$/));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ is_handled: true })));
    fireEvent.click(await button(/^(همه|All)$/));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ is_handled: undefined })));
  });

  it("marks a message handled and reads the list again", async () => {
    const update = vi.spyOn(InstanceService.prototype, "updateContactMessage").mockResolvedValue(message);
    show();
    const mark = await button(/پیگیری شد|Mark as handled/);
    list.mockResolvedValue(answer([]));
    fireEvent.click(mark);
    expect(await screen.findByText(/پیام جدیدی نیست|no new messages/)).toBeTruthy();
    expect(update).toHaveBeenCalledWith("m1", { is_handled: true });
  });

  it("deletes only after a second click", async () => {
    const remove = vi.spyOn(InstanceService.prototype, "deleteContactMessage").mockResolvedValue();
    show();
    fireEvent.click(await button(/^(حذف|Delete)$/));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(await button(/برای همیشه|for good/));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("m1"));
  });

  it("says so when a change was not saved, and keeps the message", async () => {
    vi.spyOn(InstanceService.prototype, "updateContactMessage").mockRejectedValue(undefined);
    show();
    fireEvent.click(await button(/پیگیری شد|Mark as handled/));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText(message.name)).toBeTruthy();
  });
});
