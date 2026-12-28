/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";

export type TRefItem = {
  id: string;
  title: string;
  /** Section heading, shown above the first item of each run. */
  group: string;
  hint?: string;
  icon?: ReactNode;
  selected?: boolean;
  pick: () => void;
};

type Props = { items: TRefItem[]; activeIndex: number; emptyText: string };

/** Dropdown under a node while a reference is being written. */
export function RefPicker({ items, activeIndex, emptyText }: Props) {
  return (
    <div
      role="listbox"
      className="absolute start-0 top-full z-20 mt-1 max-h-56 w-full min-w-60 overflow-y-auto rounded-md border border-subtle bg-surface-1 p-1 shadow-raised-200"
    >
      {items.length === 0 ? (
        <p className="px-2 py-1 text-11 text-tertiary">{emptyText}</p>
      ) : (
        items.map((item, index) => (
          <div key={item.id}>
            {item.group !== items[index - 1]?.group && <p className="px-2 pt-1 text-10 text-tertiary">{item.group}</p>}
            <button
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              // keep focus (and the caret) in the text input
              onMouseDown={(e) => e.preventDefault()}
              onClick={item.pick}
              className={`flex w-full items-center gap-2 rounded-sm px-2 py-1 text-start text-12 ${
                index === activeIndex ? "bg-layer-1-hover text-primary" : "text-secondary"
              }`}
            >
              {item.icon}
              {item.hint && (
                <bdi dir="ltr" className="shrink-0 text-10 text-tertiary">
                  {item.hint}
                </bdi>
              )}
              <span className="flex-1 truncate">{item.title}</span>
              {item.selected && <span aria-hidden>✓</span>}
            </button>
          </div>
        ))
      )}
    </div>
  );
}
