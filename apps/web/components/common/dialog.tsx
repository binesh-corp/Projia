/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { ComponentProps, SyntheticEvent } from "react";
import { Dialog as PropelDialog } from "@makeplane/propel/components/dialog";
import { useTranslation } from "@plane/i18n";

const TEXT_FIELDS = [
  "textarea:not([readonly])",
  'input:not([readonly]):not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="file"]):not([type="button"]):not([type="submit"])',
  '[contenteditable="true"]',
].join(",");

const hasText = (dialog: Element) =>
  [...dialog.querySelectorAll<HTMLElement>(TEXT_FIELDS)].some((field) =>
    ("value" in field ? String(field.value) : (field.textContent ?? "")).trim()
  );

type Props = ComponentProps<typeof PropelDialog> & {
  /** something would be lost that the person did not type, such as a secret shown only once */
  hasContent?: boolean;
};

/**
 * Every dialog of the app: a press outside closes it. When the person has typed something into it,
 * they are asked first, and the same goes for Escape and the close button.
 */
export function Dialog({ children, discard, hasContent, disablePointerDismissal: _, open, ...props }: Props) {
  const { t } = useTranslation();
  const [isTyped, setIsTyped] = useState(false);
  // what was typed goes away with the dialog
  if (!open && isTyped) setIsTyped(false);

  const look = (event: SyntheticEvent) => {
    const dialog = (event.target as Element).closest('[role="dialog"]');
    // the editor applies a paste or a key after the event
    if (dialog) setTimeout(() => setIsTyped(hasText(dialog)), 0);
    if (dialog && event.type === "input") setIsTyped(hasText(dialog));
  };

  return (
    <PropelDialog
      {...props}
      open={open}
      discard={
        discard ?? {
          when: isTyped || !!hasContent,
          title: t("discard_changes.title"),
          description: t("discard_changes.description"),
          keepLabel: t("discard_changes.keep"),
          discardLabel: t("discard_changes.confirm"),
        }
      }
    >
      {typeof children === "function" ? (
        children
      ) : (
        // the wrapper only listens to what bubbles up from the fields, it is not a control
        // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
        <div className="contents" onInput={look} onKeyUp={look} onPaste={look} onDrop={look}>
          {children}
        </div>
      )}
    </PropelDialog>
  );
}
