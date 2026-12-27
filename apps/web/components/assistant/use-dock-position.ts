/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { clampPosition, isDrag, keyStep, readPosition, savePosition } from "./dock-position";
import type { TPosition } from "./dock-position";

const viewportSize = () => ({ width: window.innerWidth, height: window.innerHeight });

type TDrag = { pointerId: number; start: TPosition; origin: TPosition; latest: TPosition | null };

/** Moves the floating button by pointer or arrow keys and remembers where it was put. */
export function useDockPosition(onActivate: () => void) {
  // null until the user moves the button: it then stays in its default corner
  const [position, setPosition] = useState<TPosition | null>(() => readPosition(viewportSize()));
  const drag = useRef<TDrag | null>(null);
  // set by a drag, so the click the browser fires after it does not open the assistant
  const dragged = useRef(false);

  const place = (next: TPosition) => {
    setPosition(next);
    savePosition(next);
  };

  useEffect(() => {
    const onResize = () =>
      setPosition((current) => {
        if (!current) return current;
        const next = clampPosition(current, viewportSize());
        savePosition(next);
        return next;
      });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = drag.current;
    if (active?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (active.latest) savePosition(active.latest);
  };

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !event.isPrimary) return;
      dragged.current = false;
      const { left, top } = event.currentTarget.getBoundingClientRect();
      drag.current = {
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        origin: { x: left, y: top },
        latest: null,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const active = drag.current;
      if (active?.pointerId !== event.pointerId) return;
      const pointer = { x: event.clientX, y: event.clientY };
      if (!dragged.current && !isDrag(active.start, pointer)) return;
      dragged.current = true;
      active.latest = clampPosition(
        { x: active.origin.x + pointer.x - active.start.x, y: active.origin.y + pointer.y - active.start.y },
        viewportSize()
      );
      setPosition(active.latest);
    },
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      // detail is 0 for Enter and Space, which always open
      if (dragged.current && event.detail !== 0) return;
      onActivate();
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      const step = keyStep(event.key, event.shiftKey);
      if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const { left, top } = event.currentTarget.getBoundingClientRect();
      const from = position ?? { x: left, y: top };
      place(clampPosition({ x: from.x + step.x, y: from.y + step.y }, viewportSize()));
    },
  };

  return { position, viewport: viewportSize, handlers };
}
