/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TInstanceFavicon } from "@plane/types";

export const FAVICON_ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
export const FAVICON_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const FAVICON_MAX_ZOOM = 4;
/** longest side of the working copy of the image that gets cropped */
const SOURCE_MAX_SIDE = 2048;
/** vector images may declare a tiny intrinsic size, so they are rasterised at least this large */
const SVG_MIN_SIDE = 1024;

export type TImageSize = { width: number; height: number };
/** the square crop, described by its zoom and its centre in image pixels */
export type TCrop = { zoom: number; centerX: number; centerY: number };
export type TSourceRect = { x: number; y: number; size: number };

export type TFaviconFileError = "type" | "size";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export const getFaviconFileError = (file: { type: string; size: number }): TFaviconFileError | null => {
  if (!FAVICON_ACCEPTED_TYPES.includes(file.type)) return "type";
  if (file.size > FAVICON_MAX_FILE_BYTES) return "size";
  return null;
};

/** side of the cropped square in image pixels; zoom 1 covers the frame with the shorter side */
const cropSide = (image: TImageSize, zoom: number) => Math.min(image.width, image.height) / zoom;

/** keeps the zoom in range and the crop square inside the image */
export const clampCrop = (image: TImageSize, crop: TCrop): TCrop => {
  const zoom = clamp(crop.zoom, 1, FAVICON_MAX_ZOOM);
  const half = cropSide(image, zoom) / 2;
  return {
    zoom,
    centerX: clamp(crop.centerX, half, image.width - half),
    centerY: clamp(crop.centerY, half, image.height - half),
  };
};

export const getInitialCrop = (image: TImageSize): TCrop => ({
  zoom: 1,
  centerX: image.width / 2,
  centerY: image.height / 2,
});

/** dragging the image by some frame pixels moves the crop the opposite way */
export const panCrop = (image: TImageSize, crop: TCrop, deltaX: number, deltaY: number, frameSize: number): TCrop => {
  const scale = cropSide(image, crop.zoom) / frameSize;
  return clampCrop(image, {
    zoom: crop.zoom,
    centerX: crop.centerX - deltaX * scale,
    centerY: crop.centerY - deltaY * scale,
  });
};

export const zoomCrop = (image: TImageSize, crop: TCrop, zoom: number): TCrop => clampCrop(image, { ...crop, zoom });

export const toSourceRect = (image: TImageSize, crop: TCrop): TSourceRect => {
  const safe = clampCrop(image, crop);
  const size = cropSide(image, safe.zoom);
  return { x: safe.centerX - size / 2, y: safe.centerY - size / 2, size };
};

export const buildFavicon = (render: (size: number) => string): TInstanceFavicon => ({
  "32": render(32),
  "180": render(180),
  "512": render(512),
});

export const getRasterSize = (image: TImageSize, isVector: boolean): TImageSize => {
  const longest = Math.max(image.width, image.height);
  let target = Math.min(longest, SOURCE_MAX_SIDE);
  if (isVector) target = Math.max(target, SVG_MIN_SIDE);
  const scale = target / longest;
  return {
    width: Math.max(1, Math.round(image.width * scale)),
    height: Math.max(1, Math.round(image.height * scale)),
  };
};

// Thin canvas layer: everything above is plain math.

export const drawCrop = (canvas: HTMLCanvasElement, source: CanvasImageSource, rect: TSourceRect): void => {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, rect.x, rect.y, rect.size, rect.size, 0, 0, canvas.width, canvas.height);
};

export const renderFavicon = (source: CanvasImageSource, rect: TSourceRect): TInstanceFavicon =>
  buildFavicon((size) => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    drawCrop(canvas, source, rect);
    return canvas.toDataURL("image/png");
  });

/** decodes the file into a canvas, so the crop dialog does not depend on an object url */
export const loadFaviconSource = (file: File): Promise<HTMLCanvasElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const fail = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the image"));
    };
    image.addEventListener("load", () => {
      if (!image.naturalWidth || !image.naturalHeight) return fail();
      const size = getRasterSize(
        { width: image.naturalWidth, height: image.naturalHeight },
        file.type === "image/svg+xml"
      );
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) return fail();
      context.drawImage(image, 0, 0, size.width, size.height);
      URL.revokeObjectURL(url);
      resolve(canvas);
    });
    image.addEventListener("error", fail);
    image.src = url;
  });
