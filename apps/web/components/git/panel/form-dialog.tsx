/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import type { FormEvent, ReactNode, RefObject } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Dialog } from "@/components/common/dialog";
import { useTranslation } from "@plane/i18n";
// local imports
import { gitErrorMessage } from "../helpers";

type FormProps = {
  title: string;
  submitLabel: string;
  canSubmit: boolean;
  failureMessage: string;
  isSavingRef: RefObject<boolean>;
  onSubmit: () => Promise<unknown>;
  onDone: () => void;
  onClose: () => void;
  children: ReactNode;
};

export function GitForm(props: FormProps) {
  const { title, submitLabel, canSubmit, failureMessage, isSavingRef, onSubmit, onDone, onClose, children } = props;
  // states
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // hooks
  const { t } = useTranslation();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // the ref also stops a second submit before the button has re-rendered
    if (!canSubmit || isSavingRef.current) return;
    isSavingRef.current = true;
    setError("");
    setIsSubmitting(true);
    try {
      await onSubmit();
      isSavingRef.current = false;
      onDone();
      onClose();
    } catch (rejection) {
      isSavingRef.current = false;
      setError(gitErrorMessage(rejection, failureMessage));
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col">
      <DialogMain>
        <DialogHeader>
          <DialogHeading>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeading>
        </DialogHeader>
        <DialogBody tabIndex={0}>
          <div className="space-y-4">
            {children}
            {error && (
              <p role="alert" className="text-body-xs-regular text-danger-primary" dir="auto">
                {error}
              </p>
            )}
          </div>
        </DialogBody>
      </DialogMain>
      <DialogActions>
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("cancel")}
          disabled={isSubmitting}
          onClick={onClose}
        />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          type="submit"
          disabled={!canSubmit}
          loading={isSubmitting}
          label={submitLabel}
        />
      </DialogActions>
    </form>
  );
}

type DialogProps = {
  isOpen: boolean;
  onClose: () => void;
  /** The form is mounted only while the dialog is open, so every opening starts clean. */
  children: (isSavingRef: RefObject<boolean>) => ReactNode;
};

export function GitFormDialog({ isOpen, onClose, children }: DialogProps) {
  // closing while saving would drop the answer
  const isSavingRef = useRef(false);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSavingRef.current) onClose();
      }}
    >
      <DialogContent size="md">{children(isSavingRef)}</DialogContent>
    </Dialog>
  );
}
