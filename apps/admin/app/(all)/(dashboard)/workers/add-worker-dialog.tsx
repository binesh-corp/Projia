/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { InputField } from "@makeplane/propel/components/input-field";
import { copyTextToClipboard } from "@plane/utils";

import { useAdminLanguage } from "@/hooks/use-admin-language";
import { getErrorMessage } from "../billing/utils";
import { chatWorkerService } from "./shared";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
};

export function AddWorkerDialog({ isOpen, onClose, onAdded }: Props) {
  const { t, dir } = useAdminLanguage();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  // lives only as long as the dialog is open: the server never returns it again
  const [credential, setCredential] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const close = () => {
    // closing now would lose the credential that is on its way
    if (busy) return;
    setName("");
    setAddress("");
    setCredential(null);
    setMessage(null);
    onClose();
  };

  const add = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const added = await chatWorkerService.add({ name: name.trim(), address: address.trim() });
      setCredential(added.credential);
      await onAdded();
    } catch (error) {
      setMessage(getErrorMessage(error, t("chat_workers.save_failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      // a stray outside click must not throw the credential away
      disablePointerDismissal={credential !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{t(credential ? "chat_workers.credential_title" : "chat_workers.add")}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div dir={dir} className="flex flex-col gap-4">
              {credential ? (
                <>
                  <p className="text-body-sm-regular text-danger-primary">{t("chat_workers.credential_warning")}</p>
                  <code dir="ltr" className="text-body-xs-regular break-all text-primary select-all">
                    {credential}
                  </code>
                </>
              ) : (
                <>
                  <InputField
                    size="lg"
                    orientation="vertical"
                    label={t("chat_workers.name")}
                    hint={t("chat_workers.name_hint")}
                    maxLength={80}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <InputField
                    size="lg"
                    orientation="vertical"
                    label={t("chat_workers.address")}
                    hint={t("chat_workers.address_hint")}
                    maxLength={255}
                    dir="ltr"
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                  />
                </>
              )}
              {message && <p className="text-body-xs-regular text-secondary">{message}</p>}
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label={t(credential ? "common.close" : "common.cancel")}
            disabled={busy}
            onClick={close}
          />
          {credential ? (
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={t("chat_workers.copy")}
              onClick={() =>
                copyTextToClipboard(credential)
                  .then(() => setMessage(t("common.copied")))
                  .catch(() => setMessage(t("common.copy_failed")))
              }
            />
          ) : (
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={t("chat_workers.create")}
              loading={busy}
              disabled={busy || !name.trim() || !address.trim()}
              onClick={add}
            />
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
