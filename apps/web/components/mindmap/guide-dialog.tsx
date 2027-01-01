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

/** Sections of the guide and how many points each has. */
export const GUIDE_SECTIONS = [
  ["start", 3],
  ["keyboard", 7],
  ["canvas", 4],
  ["style", 3],
  ["tasks", 5],
  ["references", 4],
  ["filters", 3],
  ["sprint", 3],
] as const;

/** The "how to use the mind map" button and its modal. */
export function MindmapGuide() {
  const { t, currentLocale } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        stretch="auto"
        label={t("mindmap.guide.open")}
        onClick={() => setOpen(true)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="flex max-h-[80vh] flex-col" dir={currentLocale === "fa" ? "rtl" : "ltr"}>
            <div className="flex items-center justify-between gap-3 border-b border-subtle px-5 py-3">
              <h3 className="text-16 font-semibold text-primary">{t("mindmap.guide.title")}</h3>
              <Button variant="ghost" size="sm" stretch="auto" label={t("close")} onClick={() => setOpen(false)} />
            </div>
            <div className="space-y-4 overflow-y-auto px-5 py-4">
              {GUIDE_SECTIONS.map(([section, count]) => (
                <section key={section}>
                  <h4 className="mb-1.5 text-14 font-semibold text-primary">{t(`mindmap.guide.${section}.title`)}</h4>
                  <ul className="list-disc space-y-1 ps-5 text-13 leading-6 text-secondary">
                    {Array.from({ length: count }, (_, i) => (
                      <li key={i}>{t(`mindmap.guide.${section}.p${i + 1}`)}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
