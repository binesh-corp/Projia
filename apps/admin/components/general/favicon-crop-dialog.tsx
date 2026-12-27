/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
// plane imports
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
import type { TInstanceFavicon } from "@plane/types";
// hooks
import { useAdminLanguage } from "@/hooks/use-admin-language";
// lib
import {
  drawCrop,
  FAVICON_MAX_ZOOM,
  getInitialCrop,
  panCrop,
  renderFavicon,
  toSourceRect,
  zoomCrop,
} from "@/lib/favicon";
import type { TCrop } from "@/lib/favicon";

/** on-screen side of the crop frame, in CSS pixels */
const FRAME_SIZE = 256;

type Props = {
  /** the decoded image; the dialog is open while there is one */
  source: HTMLCanvasElement | null;
  isSaving: boolean;
  handleClose: () => void;
  handleApply: (favicon: TInstanceFavicon) => void;
};

type TCropperProps = Omit<Props, "source"> & { source: HTMLCanvasElement };

function Cropper(props: TCropperProps) {
  const { source, isSaving, handleClose, handleApply } = props;
  const { t } = useAdminLanguage();
  // state
  const [crop, setCrop] = useState<TCrop>(() => getInitialCrop(source));
  // refs
  const frameRef = useRef<HTMLCanvasElement>(null);
  const smallPreviewRef = useRef<HTMLCanvasElement>(null);
  const largePreviewRef = useRef<HTMLCanvasElement>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  // a new callback ref on each render, so every canvas is redrawn on mount and on each crop change
  const attach = (ref: React.RefObject<HTMLCanvasElement | null>) => (canvas: HTMLCanvasElement | null) => {
    ref.current = canvas;
    if (canvas) drawCrop(canvas, source, toSourceRect(source, crop));
  };

  const endDrag = () => {
    lastPointRef.current = null;
  };

  return (
    <DialogContent size="md">
      <DialogMain>
        <DialogHeader>
          <DialogHeading>
            <DialogTitle>{t("favicon.crop_title")}</DialogTitle>
          </DialogHeading>
        </DialogHeader>
        <DialogBody>
          <p className="pb-3 text-body-xs-regular text-tertiary">{t("favicon.crop_hint")}</p>
          <div className="flex flex-wrap items-start gap-6">
            <div className="flex flex-col gap-3" style={{ width: FRAME_SIZE }}>
              <canvas
                ref={attach(frameRef)}
                width={FRAME_SIZE * 2}
                height={FRAME_SIZE * 2}
                className="cursor-move touch-none rounded-md border border-subtle bg-layer-2"
                style={{ width: FRAME_SIZE, height: FRAME_SIZE }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  lastPointRef.current = { x: event.clientX, y: event.clientY };
                }}
                onPointerMove={(event) => {
                  const last = lastPointRef.current;
                  if (!last) return;
                  const deltaX = event.clientX - last.x;
                  const deltaY = event.clientY - last.y;
                  lastPointRef.current = { x: event.clientX, y: event.clientY };
                  setCrop((current) => panCrop(source, current, deltaX, deltaY, FRAME_SIZE));
                }}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
              <label className="flex items-center gap-2 text-body-xs-medium text-primary">
                {t("favicon.zoom")}
                <input
                  type="range"
                  min={1}
                  max={FAVICON_MAX_ZOOM}
                  step={0.01}
                  value={crop.zoom}
                  onChange={(event) => {
                    const zoom = Number(event.target.value);
                    setCrop((current) => zoomCrop(source, current, zoom));
                  }}
                  className="w-full"
                />
              </label>
            </div>
            <div className="flex flex-col items-start gap-3">
              <span className="text-body-xs-medium text-primary">{t("favicon.preview")}</span>
              <canvas ref={attach(smallPreviewRef)} width={32} height={32} className="size-8 bg-layer-2" />
              <canvas ref={attach(largePreviewRef)} width={180} height={180} className="size-[180px] bg-layer-2" />
            </div>
          </div>
        </DialogBody>
      </DialogMain>
      <DialogActions>
        <Button variant="secondary" size="md" stretch="auto" onClick={handleClose} label={t("common.cancel")} />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          loading={isSaving}
          onClick={() => handleApply(renderFavicon(source, toSourceRect(source, crop)))}
          label={t("favicon.apply")}
        />
      </DialogActions>
    </DialogContent>
  );
}

export function FaviconCropDialog(props: Props) {
  const { source, ...rest } = props;

  return (
    <Dialog
      open={source !== null}
      onOpenChange={(open) => {
        if (!open) rest.handleClose();
      }}
    >
      {source && <Cropper source={source} {...rest} />}
    </Dialog>
  );
}
