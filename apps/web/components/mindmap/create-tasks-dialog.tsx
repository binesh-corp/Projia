/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Button } from "@makeplane/propel/components/button";
import { DialogContent } from "@makeplane/propel/components/dialog";
import { Dialog } from "@/components/common/dialog";
import { useTranslation } from "@plane/i18n";
import type { TMindmapTaskPreview } from "@plane/types";

type Props = {
  preview: TMindmapTaskPreview;
  onClose: () => void;
  onCreate: (addToActiveCycle: boolean) => Promise<void>;
};

/** Confirms turning task nodes into work items, and asks about the running sprint when there is one. */
export function CreateTasksDialog({ preview, onClose, onCreate }: Props) {
  const { t, currentLocale } = useTranslation();
  const [busy, setBusy] = useState(false);
  const cycle = preview.active_cycle;

  const create = async (addToCycle: boolean) => {
    setBusy(true);
    await onCreate(addToCycle);
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <div className="flex flex-col gap-3 p-5" dir={currentLocale === "fa" ? "rtl" : "ltr"}>
          <h3 className="text-16 font-semibold text-primary">{t("mindmap.tasks.create")}</h3>
          <p className="text-13 text-secondary">{t("mindmap.tasks.pending", { count: preview.pending })}</p>
          {cycle && <p className="text-13 text-primary">{t("mindmap.tasks.ask_cycle", { name: cycle.name })}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button variant="ghost" size="md" stretch="auto" label={t("cancel")} disabled={busy} onClick={onClose} />
            {cycle && (
              <Button
                variant="secondary"
                size="md"
                stretch="auto"
                label={t("mindmap.tasks.without_cycle")}
                disabled={busy}
                onClick={() => void create(false)}
              />
            )}
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              label={cycle ? t("mindmap.tasks.with_cycle") : t("mindmap.tasks.confirm")}
              loading={busy}
              onClick={() => void create(Boolean(cycle))}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
