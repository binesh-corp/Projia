/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { useTranslation } from "@plane/i18n";

type Props = {
  scale: number;
  direction: "ltr" | "rtl";
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onFit: () => void;
  /** Left out on a workspace map, which has no modules or work items. */
  onFill?: () => void;
  /** Task nodes waiting for their work item. */
  pendingTasks: number;
  onCreateTasks?: () => void;
};

const BUTTON =
  "flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-13 text-secondary transition-colors hover:bg-layer-1-hover hover:text-primary";

const SHORTCUTS = [
  ["sibling", "Enter"],
  ["newline", "Shift + Enter"],
  ["child", "Tab"],
  ["task", "Shift + T"],
  ["parent", "Shift + Tab"],
  ["move", "Shift + ↑ / ↓"],
  ["navigate", "↑ ↓ ← →"],
  ["delete", "delete_keys"],
  ["menu", "menu_keys"],
  ["pan", "pan_keys"],
  ["zoom", "zoom_keys"],
] as const;

/** Floating controls at the bottom of the canvas, with the list of shortcuts. */
export function MindmapToolbar({
  scale,
  direction,
  onZoomIn,
  onZoomOut,
  onReset,
  onFit,
  onFill,
  pendingTasks,
  onCreateTasks,
}: Props) {
  const { t } = useTranslation();
  const [help, setHelp] = useState(false);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3"
      dir={direction}
    >
      {help && (
        <div className="pointer-events-auto w-80 max-w-full rounded-xl border border-subtle bg-surface-1 p-3 shadow-raised-200">
          <p className="mb-2 text-13 font-semibold text-primary">{t("mindmap.shortcuts")}</p>
          <dl className="space-y-1.5">
            {SHORTCUTS.filter(([name]) => onCreateTasks || name !== "task").map(([name, keys]) => (
              <div key={name} className="flex items-center justify-between gap-3 text-12">
                <dt className="text-secondary">{t(`mindmap.shortcut.${name}`)}</dt>
                <dd className="rounded-md border border-subtle bg-layer-1 px-1.5 py-0.5 text-11 text-tertiary">
                  {keys.endsWith("_keys") ? t(`mindmap.shortcut.${keys}`) : <bdi dir="ltr">{keys}</bdi>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-0.5 rounded-xl border border-subtle bg-surface-1 p-1 shadow-raised-200">
        <div className="flex items-center gap-0.5" dir="ltr">
          <button
            type="button"
            aria-label={t("mindmap.zoom_out")}
            title={t("mindmap.zoom_out")}
            onClick={onZoomOut}
            className={BUTTON}
          >
            −
          </button>
          <button
            type="button"
            aria-label={t("mindmap.zoom_reset")}
            title={t("mindmap.zoom_reset")}
            onClick={onReset}
            className={`${BUTTON} w-14 tabular-nums`}
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            aria-label={t("mindmap.zoom_in")}
            title={t("mindmap.zoom_in")}
            onClick={onZoomIn}
            className={BUTTON}
          >
            +
          </button>
        </div>
        <span className="mx-1 h-5 w-px bg-layer-1" />
        <button type="button" onClick={onFit} className={BUTTON}>
          {t("mindmap.fit")}
        </button>
        {onFill && (
          <button type="button" onClick={onFill} className={BUTTON}>
            {t("mindmap.fill_from_modules")}
          </button>
        )}
        {onCreateTasks && (
          <button type="button" onClick={onCreateTasks} className={`${BUTTON} gap-1.5 font-medium`}>
            {t("mindmap.tasks.create")}
            {pendingTasks > 0 && (
              <span className="rounded-full bg-accent-primary px-1.5 text-10 text-on-color">{pendingTasks}</span>
            )}
          </button>
        )}
        <button
          type="button"
          aria-label={t("mindmap.shortcuts")}
          title={t("mindmap.shortcuts")}
          aria-expanded={help}
          onClick={() => setHelp((open) => !open)}
          className={BUTTON}
        >
          ?
        </button>
      </div>
    </div>
  );
}
