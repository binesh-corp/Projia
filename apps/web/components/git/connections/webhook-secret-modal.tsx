/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import {
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Dialog } from "@/components/common/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { CopyOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { copyTextToClipboard } from "@plane/utils";
// local imports
import type { TGitConnection } from "../types";

export function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const copyLabel = `${t("git_integration.connections.secret.copy")}: ${label}`;

  const handleCopy = () =>
    copyTextToClipboard(value)
      .then(() =>
        setToast({
          type: "success",
          title: t("toast.success"),
          message: t("git_integration.connections.secret.copied"),
        })
      )
      .catch(() =>
        setToast({
          type: "error",
          title: t("toast.error"),
          message: t("git_integration.connections.secret.copy_failed"),
        })
      );

  return (
    <div className="space-y-1">
      <div className="text-body-xs-medium text-secondary">{label}</div>
      <InputGroup size="md">
        <Input size="md" readOnly dir="ltr" value={value} aria-label={label} />
        <IconButton
          type="button"
          variant="ghost"
          size="xs"
          aria-label={copyLabel}
          onClick={() => void handleCopy()}
          icon={<Icon icon={CopyOutline} />}
        />
      </InputGroup>
    </div>
  );
}

type Props = {
  /** The answer of a create or rotate, the only ones carrying the secret. Null closes the dialog. */
  connection: TGitConnection | null;
  onClose: () => void;
};

export function WebhookSecretModal(props: Props) {
  const { connection, onClose } = props;
  const { t } = useTranslation();
  // the last connection stays on screen until the dialog has animated out
  const [shown, setShown] = useState(connection);
  if (connection && connection !== shown) setShown(connection);

  return (
    <Dialog
      open={!!connection}
      // the secret is shown once: closing by a press outside asks first
      hasContent
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setShown(null);
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{t("git_integration.connections.secret.title")}</DialogTitle>
              <DialogDescription>{t("git_integration.connections.secret.description")}</DialogDescription>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-4">
              <CopyField label={t("git_integration.connections.secret.url")} value={shown?.webhook_url ?? ""} />
              <CopyField label={t("git_integration.connections.secret.secret")} value={shown?.webhook_secret ?? ""} />
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label={t("close")} onClick={onClose} />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
