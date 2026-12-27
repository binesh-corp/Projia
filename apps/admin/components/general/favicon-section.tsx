/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { setToast } from "@plane/blocks/toast";
import type { TInstanceFavicon } from "@plane/types";
// hooks
import { useInstance } from "@/hooks/store";
import { useAdminLanguage } from "@/hooks/use-admin-language";
// lib
import { FAVICON_ACCEPTED_TYPES, getFaviconFileError, loadFaviconSource } from "@/lib/favicon";
// local imports
import { FaviconCropDialog } from "./favicon-crop-dialog";

export const FaviconSection = observer(function FaviconSection() {
  const { instance, updateInstanceInfo } = useInstance();
  const { t } = useAdminLanguage();
  // state
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // refs
  const inputRef = useRef<HTMLInputElement>(null);

  const favicon = instance?.favicon;

  const showError = (message: string) => setToast({ type: "error", title: t("common.error"), message });

  const handleFile = async (file: File) => {
    const fileError = getFaviconFileError(file);
    if (fileError) {
      showError(t(fileError === "type" ? "favicon.invalid_type" : "favicon.too_large"));
      return;
    }
    try {
      setSource(await loadFaviconSource(file));
    } catch (error) {
      console.error(error);
      showError(t("favicon.read_failed"));
    }
  };

  const save = async (next: TInstanceFavicon | null) => {
    setIsSaving(true);
    try {
      await updateInstanceInfo({ favicon: next });
      setSource(null);
      setToast({
        type: "success",
        title: t("common.success"),
        message: t(next ? "favicon.saved" : "favicon.removed"),
      });
    } catch (error) {
      console.error(error);
      showError(t("favicon.save_failed"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="text-body-md-medium text-primary">{t("favicon.title")}</div>
        <div className="text-caption-sm-regular text-tertiary">{t("favicon.description")}</div>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-subtle bg-layer-2">
          {favicon ? (
            <img src={favicon["180"]} alt={t("favicon.current")} className="size-12" />
          ) : (
            <span className="text-center text-caption-sm-regular text-tertiary">{t("favicon.none")}</span>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={FAVICON_ACCEPTED_TYPES.join(",")}
          className="hidden"
          aria-label={t("favicon.upload")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // lets the same file be picked again
            event.target.value = "";
            if (file) void handleFile(file);
          }}
        />
        <Button
          variant="secondary"
          size="md"
          stretch="auto"
          onClick={() => inputRef.current?.click()}
          disabled={isSaving}
          label={t("favicon.upload")}
        />
        {favicon && (
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            onClick={() => void save(null)}
            disabled={isSaving}
            label={t("favicon.remove")}
          />
        )}
      </div>
      <FaviconCropDialog
        source={source}
        isSaving={isSaving}
        handleClose={() => setSource(null)}
        handleApply={(next) => void save(next)}
      />
    </div>
  );
});
