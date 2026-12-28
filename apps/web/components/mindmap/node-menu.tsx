/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@plane/i18n";
import { NODE_COLORS } from "./colors";

export type TMenuItem = { id: string; label: string; keys: string; run: () => void };

type Props = {
  /** Where to open, in viewport coordinates. */
  at: { x: number; y: number };
  color: string;
  items: TMenuItem[];
  activeIndex: number;
  onColor: (color: string) => void;
};

/**
 * The node's menu: colours and actions, each with its key. It never takes focus, the node's text field keeps it and
 * handles the keys.
 */
export function NodeMenu({ at, color, items, activeIndex, onColor }: Props) {
  const { t, currentLocale } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);

  // keep the whole menu on screen
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    setPlace({
      x: Math.max(8, Math.min(at.x, window.innerWidth - menu.offsetWidth - 8)),
      y: Math.max(8, Math.min(at.y, window.innerHeight - menu.offsetHeight - 8)),
    });
  }, [at.x, at.y]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      data-node-menu
      dir={currentLocale === "fa" ? "rtl" : "ltr"}
      className="fixed z-40 w-60 rounded-xl border border-subtle bg-surface-1 p-2 shadow-raised-200"
      style={{ left: place.x, top: place.y }}
      // the text field keeps the focus and the caret
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <p className="px-1 pb-1 text-11 text-tertiary">{t("mindmap.menu.color")}</p>
      <div className="mb-2 flex items-start justify-between" dir="ltr">
        {[{ key: "", hex: undefined }, ...NODE_COLORS].map((c, digit) => (
          <button
            key={c.key}
            type="button"
            role="menuitemradio"
            aria-checked={color === c.key}
            aria-label={t(`mindmap.menu.colors.${c.key || "none"}`)}
            title={t(`mindmap.menu.colors.${c.key || "none"}`)}
            onClick={() => onColor(c.key)}
            className="flex flex-col items-center gap-0.5 text-10 text-tertiary"
          >
            <span
              className={`size-5 rounded-full border transition-transform hover:scale-110 ${
                color === c.key ? "ring-2 ring-accent-strong" : "border-subtle"
              }`}
              style={{ backgroundColor: c.hex }}
            />
            {digit}
          </button>
        ))}
      </div>
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={item.run}
          className={`flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-start text-12 hover:bg-layer-1-hover ${
            index === activeIndex ? "bg-layer-1-hover text-primary" : "text-secondary"
          }`}
        >
          <span>{item.label}</span>
          <kbd className="rounded border border-subtle bg-layer-1 px-1.5 text-10 text-tertiary">
            <bdi dir="ltr">{item.keys}</bdi>
          </kbd>
        </button>
      ))}
      <p className="px-1 pt-1 text-10 text-tertiary">{t("mindmap.menu.slash_hint")}</p>
    </div>,
    document.body
  );
}
