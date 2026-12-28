/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
// plane imports
import { ChevronRightOutline } from "@makeplane/propel/icons";
import { cn } from "@plane/utils";

const indent = (depth: number) => ({ paddingInlineStart: `${depth * 1.5 + 0.75}rem` });

/**
 * A node and everything under it, joined to its parent by a branch line. The branches of one parent
 * must be siblings in one element: the last of them ends the line at its own row.
 */
export function TreeBranch({ depth, children }: { depth: number; children: ReactNode }) {
  if (depth === 0) return <div>{children}</div>;
  // under the middle of the parent's toggle
  const style = { insetInlineStart: `${(depth - 1) * 1.5 + 1.375}rem` };
  return (
    <div className="relative">
      <span
        aria-hidden
        data-branch-line
        className="absolute top-0 bottom-0 border-s border-strong [:last-child>&]:bottom-auto [:last-child>&]:h-5"
        style={style}
      />
      <span aria-hidden data-branch-line className="absolute top-5 w-3.5 border-t border-strong" style={style} />
      {children}
    </div>
  );
}

type Props = {
  depth: number;
  isOpen: boolean;
  /** Absent when there is nothing to open. */
  onToggle?: () => void;
  toggleLabel: string;
  className?: string;
  children: ReactNode;
};

export function TreeRow({ depth, isOpen, onToggle, toggleLabel, className, children }: Props) {
  return (
    <div
      className={cn("flex min-h-10 items-center gap-2 border-b border-subtle pr-3 text-body-xs-regular", className)}
      style={indent(depth)}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-label={toggleLabel}
          className="grid size-5 shrink-0 place-items-center rounded-sm text-tertiary hover:bg-surface-2"
        >
          <ChevronRightOutline className={cn("size-3.5 transition-transform", { "rotate-90": isOpen })} />
        </button>
      ) : (
        <span className="size-5 shrink-0" />
      )}
      {children}
    </div>
  );
}

export function TreeNote({ depth, children }: { depth: number; children: ReactNode }) {
  return (
    <p
      className="flex min-h-8 items-center border-b border-subtle text-body-xs-regular text-tertiary"
      style={indent(depth + 1)}
    >
      {children}
    </p>
  );
}
