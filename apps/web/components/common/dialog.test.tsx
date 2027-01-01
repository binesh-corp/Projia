/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DialogContent, DialogTitle } from "@makeplane/propel/components/dialog";

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { Dialog } from "./dialog";

const open = (props: {
  onOpenChange: (open: boolean) => void;
  hasContent?: boolean;
  disablePointerDismissal?: boolean;
}) =>
  render(
    <Dialog open {...props}>
      <DialogContent size="md">
        <DialogTitle>Form</DialogTitle>
        <input aria-label="name" />
        <input aria-label="agree" type="checkbox" />
      </DialogContent>
    </Dialog>
  );

const clickOutside = () => {
  const backdrop = document.querySelector('[role="presentation"]') ?? document.body;
  fireEvent.pointerDown(backdrop);
  fireEvent.mouseDown(backdrop);
  fireEvent.mouseUp(backdrop);
  fireEvent.click(backdrop);
};

const type = (value: string) => fireEvent.input(screen.getByLabelText("name"), { target: { value } });
const warning = () => screen.queryByText("discard_changes.title");

describe("Dialog", () => {
  afterEach(cleanup);

  it("closes on an outside press when nothing was entered, even where the caller had turned that off", () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange, disablePointerDismissal: true });
    clickOutside();
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
    expect(warning()).toBeNull();
  });

  it("asks before it closes over entered text", () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange });
    type("draft");
    clickOutside();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(warning()).not.toBeNull();
  });

  it("closes once the person agrees to discard", () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange });
    type("draft");
    clickOutside();
    fireEvent.click(screen.getByRole("button", { name: "discard_changes.confirm" }));
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
  });

  it("does not ask when the entered text was removed again", () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange });
    type("draft");
    type("");
    clickOutside();
    expect(onOpenChange).toHaveBeenCalled();
  });

  it("asks when the caller says there is something to lose, such as a secret shown once", () => {
    const onOpenChange = vi.fn();
    open({ onOpenChange, hasContent: true });
    clickOutside();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(warning()).not.toBeNull();
  });
});
