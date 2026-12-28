/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent, PointerEvent } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { MODULE_STATUS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TMindmapNode } from "@plane/types";
import { useModule } from "@/hooks/store/use-module";
import { colorHex } from "./colors";
import type { TKeyAction } from "./keyboard";
import { nodeKeyAction } from "./keyboard";
import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { menuKeyCommand } from "./menu-keys";
import type { TMenuCommand } from "./menu-keys";
import { ModulePicker } from "./module-picker";
import { NodeMenu } from "./node-menu";
import type { TMenuItem } from "./node-menu";
import { applyModulePick, filterModules, findModuleTrigger } from "./module-trigger";
import { progressPercent } from "./progress";

const AFFORDANCE =
  "absolute z-10 flex size-6 items-center justify-center rounded-full border border-subtle bg-surface-1 text-14 leading-none text-secondary shadow-raised-100 transition-all duration-150 hover:scale-110 hover:border-accent-strong hover:text-accent-primary opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100";

type TTrigger = { start: number; query: string };

type Props = {
  node: TMindmapNode;
  position: { x: number; y: number };
  workspaceSlug: string;
  projectId: string;
  isRoot: boolean;
  onEdit: (nodeId: string, data: { text?: string; module_id?: string | null; color?: string }) => Promise<void>;
  direction: "ltr" | "rtl";
  /** A key that works on the tree rather than on the text. */
  onKeyAction: (nodeId: string, action: TKeyAction) => void;
  /** Reports the rendered height, which grows with the text. */
  onResize: (nodeId: string, height: number) => void;
  /** Delete was asked for and waits for a second press. */
  deletePending: boolean;
  onConnectStart: (nodeId: string, event: PointerEvent<HTMLElement>) => void;
  /** When true the text input takes focus (a node that was just created). */
  shouldFocus?: boolean;
  /** Called once the input has been focused so the parent can clear its request. */
  onFocused?: () => void;
};

/** One mindmap node: editable text, optional live module info, a menu and a connector handle. */
export const NodeCard = observer(function NodeCard(props: Props) {
  const { node, position, workspaceSlug, projectId, isRoot, onEdit, onKeyAction, onResize, direction } = props;
  const { t, currentLocale } = useTranslation();
  const moduleStore = useModule();
  const [draft, setDraft] = useState(node.text);
  const [trigger, setTrigger] = useState<TTrigger | null>(null);
  const [caret, setCaret] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  /** Open menu, in viewport coordinates. */
  const [menu, setMenu] = useState<{ x: number; y: number; index: number } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => setDraft(node.text), [node.text]);

  // the text field is as tall as its text
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  }, [draft]);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || typeof ResizeObserver === "undefined") return;
    const observer_ = new ResizeObserver(() => onResize(node.id, card.offsetHeight));
    observer_.observe(card);
    return () => observer_.disconnect();
  }, [node.id, onResize]);

  const { shouldFocus, onFocused } = props;
  const onFocusedRef = useRef(onFocused);
  onFocusedRef.current = onFocused;
  useEffect(() => {
    if (!shouldFocus) return;
    const input = inputRef.current;
    if (input) {
      // the canvas pans by itself; the browser must not scroll the hidden overflow
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    }
    onFocusedRef.current?.();
  }, [shouldFocus]);

  const matches = trigger
    ? filterModules(
        (moduleStore.getProjectModuleDetails(projectId) ?? []).map((m) => ({ id: m.id, name: m.name })),
        trigger.query
      )
    : [];

  const boundModule = node.module_id ? moduleStore.getModuleById(node.module_id) : null;
  const statusMeta = boundModule?.status ? MODULE_STATUS.find((s) => s.value === boundModule.status) : undefined;
  const tint = colorHex(node.color);
  const percent = progressPercent(node.module_id ? moduleStore.progressMap[node.module_id] : undefined);

  const commitText = () => {
    if (draft !== node.text) onEdit(node.id, { text: draft }).catch(() => {});
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const caretPos = e.target.selectionStart ?? e.target.value.length;
    // "/" is read from the input, not the key, so that on-screen keyboards open the menu too.
    // The first one opens it and is not written; a second one closes it and stays.
    if ((e.nativeEvent as InputEvent).data === "/") {
      if (!menu) {
        const input = e.target;
        openMenu();
        requestAnimationFrame(() => input.setSelectionRange(caretPos - 1, caretPos - 1));
        return;
      }
      setMenu(null);
    }
    setDraft(e.target.value);
    setCaret(caretPos);
    setTrigger(findModuleTrigger(e.target.value, caretPos));
    setActiveIndex(0);
  };

  const pick = (moduleId: string) => {
    if (!trigger) return;
    const text = applyModulePick(draft, trigger, caret);
    setTrigger(null);
    setDraft(text);
    onEdit(node.id, { text, module_id: moduleId }).catch(() => {});
  };

  const openMenu = (point?: { x: number; y: number }) => {
    const rect = cardRef.current?.getBoundingClientRect();
    setTrigger(null);
    setMenu({ ...(point ?? { x: rect?.left ?? 0, y: (rect?.bottom ?? 0) + 6 }), index: 0 });
    inputRef.current?.focus({ preventScroll: true });
  };

  // the menu goes with a press elsewhere, and does not follow a moving canvas
  const menuOpen = menu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest("[data-node-menu]"))) setMenu(null);
    };
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("wheel", dismiss, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("wheel", dismiss, true);
    };
  }, [menuOpen]);

  const setColor = (color: string) => {
    setMenu(null);
    if (color !== (node.color ?? "")) onEdit(node.id, { color }).catch(() => {});
  };

  const runAction = (action: TKeyAction) => {
    setMenu(null);
    onKeyAction(node.id, action);
  };

  const unbind = () => {
    setMenu(null);
    onEdit(node.id, { module_id: null }).catch(() => {});
  };

  const bound = Boolean(node.module_id) || node.module_unavailable;
  const menuItems: TMenuItem[] = [
    { id: "child", label: t("mindmap.add_child"), keys: "C", run: () => runAction("child") },
    ...(isRoot
      ? []
      : [
          { id: "sibling", label: t("mindmap.add_sibling"), keys: "S", run: () => runAction("sibling") },
          { id: "up", label: t("mindmap.menu.move_up"), keys: "U", run: () => runAction("moveUp") },
          { id: "down", label: t("mindmap.menu.move_down"), keys: "D", run: () => runAction("moveDown") },
        ]),
    ...(bound ? [{ id: "unbind", label: t("mindmap.unbind"), keys: "M", run: unbind }] : []),
    { id: "delete", label: t("mindmap.delete"), keys: "X", run: () => runAction("delete") },
  ];

  /** Writes a real "/" where the caret is: the second slash. */
  const writeSlash = () => {
    const input = inputRef.current;
    if (!input) return;
    const at = input.selectionStart + 1;
    setDraft(input.value.slice(0, input.selectionStart) + "/" + input.value.slice(input.selectionEnd));
    requestAnimationFrame(() => input.setSelectionRange(at, at));
  };

  const runMenuCommand = (command: TMenuCommand) => {
    if (!menu) return;
    switch (command.type) {
      case "slash":
        setMenu(null);
        writeSlash();
        break;
      case "close":
        setMenu(null);
        break;
      case "step":
        setMenu({ ...menu, index: (menu.index + command.step + menuItems.length) % menuItems.length });
        break;
      case "run":
        menuItems[menu.index]?.run();
        break;
      case "color":
        setColor(command.color);
        break;
      case "unbind":
        if (bound) unbind();
        break;
      case "action":
        // the root has no siblings to add or move among
        if (!isRoot || command.action === "child" || command.action === "delete") runAction(command.action);
        break;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const composing = e.nativeEvent.isComposing;
    if (menu) {
      const command = menuKeyCommand(e);
      // browser and clipboard shortcuts pass; every other key belongs to the menu and writes nothing
      if (e.metaKey || e.ctrlKey) {
        setMenu(null);
        return;
      }
      e.preventDefault();
      if (command) runMenuCommand(command);
      return;
    }
    if (trigger && matches.length > 0 && !composing) {
      if (!e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((i) => (i + step + matches.length) % matches.length);
        return;
      }
      if (!e.shiftKey && (e.key === "Enter" || e.key === "Tab")) {
        e.preventDefault();
        pick(matches[Math.min(activeIndex, matches.length - 1)].id);
        return;
      }
    }
    if (e.key === "Escape") {
      if (trigger) setTrigger(null);
      else e.currentTarget.blur();
      return;
    }
    const input = e.currentTarget;
    const style = getComputedStyle(input);
    const action = nodeKeyAction(
      {
        key: e.key,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        isComposing: composing,
      },
      {
        value: input.value,
        caretStart: input.selectionStart,
        caretEnd: input.selectionEnd,
        textRtl: style.direction === "rtl",
        direction,
        isRoot,
        singleLine: input.scrollHeight < 2 * (parseFloat(style.lineHeight) || 20),
      }
    );
    if (!action) return;
    e.preventDefault();
    onKeyAction(node.id, action);
  };

  return (
    <div
      ref={cardRef}
      data-node-id={node.id}
      className={`group absolute flex flex-col justify-center rounded-xl border bg-surface-1 px-3 py-2 shadow-raised-100 transition-[left,top,box-shadow,border-color] duration-200 ease-out focus-within:z-10 focus-within:shadow-raised-200 ${
        props.deletePending
          ? "border-danger-strong ring-2 ring-danger-strong"
          : isRoot
            ? "border-2 border-accent-strong focus-within:ring-2 focus-within:ring-accent-strong"
            : "border-subtle focus-within:border-accent-strong focus-within:ring-2 focus-within:ring-accent-strong hover:border-strong"
      }`}
      style={{
        left: position.x,
        top: position.y,
        width: NODE_WIDTH,
        minHeight: NODE_HEIGHT,
        ...(tint && !props.deletePending
          ? {
              borderColor: tint,
              backgroundColor: `color-mix(in srgb, ${tint} 14%, var(--background-color-surface-1))`,
            }
          : undefined),
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <textarea
        ref={inputRef}
        rows={1}
        dir="auto"
        aria-label={t("mindmap.node_text")}
        value={draft}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setTrigger(null);
          setMenu(null);
          commitText();
        }}
        className={`w-full resize-none overflow-hidden bg-transparent pe-4 text-13 font-medium text-primary outline-none select-text ${isRoot ? "text-center" : ""}`}
      />
      {node.module_unavailable ? (
        <p className="truncate text-11 text-tertiary">{t("mindmap.module_unavailable")}</p>
      ) : (
        node.module_id && (
          <div className="mt-1">
            <Link
              href={`/${workspaceSlug}/projects/${projectId}/modules/${node.module_id}`}
              className="block truncate text-11 text-accent-primary"
            >
              {boundModule?.name}
            </Link>
            <div className="mt-0.5 flex items-center gap-1">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-layer-1">
                <div className="h-full bg-accent-primary" style={{ width: `${percent}%` }} />
              </div>
              <span className="text-10 text-tertiary">{percent}%</span>
              {statusMeta && (
                <span className="text-10" style={{ color: statusMeta.color }}>
                  {t(statusMeta.i18n_label)}
                </span>
              )}
            </div>
          </div>
        )
      )}
      {trigger && (
        <div data-no-wheel>
          <ModulePicker modules={matches} activeIndex={activeIndex} onPick={pick} />
        </div>
      )}
      {/* The canvas is always dir="ltr"; children grow to the left in rtl locales, so the child button follows them. */}
      <button
        type="button"
        aria-label={t("mindmap.add_child")}
        title={t("mindmap.add_child")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onKeyAction(node.id, "child")}
        className={`${AFFORDANCE} top-1/2 -translate-y-1/2 ${currentLocale === "fa" ? "-left-3" : "-right-3"}`}
      >
        +
      </button>
      {!isRoot && (
        <button
          type="button"
          aria-label={t("mindmap.add_sibling")}
          title={t("mindmap.add_sibling")}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onKeyAction(node.id, "sibling")}
          className={`${AFFORDANCE} -bottom-3 left-1/2 -translate-x-1/2`}
        >
          ↓
        </button>
      )}
      <button
        type="button"
        aria-label={t("mindmap.title")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (menu ? setMenu(null) : openMenu())}
        className="absolute end-1 top-1 rounded px-1 text-12 text-tertiary opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-layer-1-hover pointer-coarse:opacity-100"
      >
        ⋯
      </button>
      {menu && (
        <NodeMenu at={menu} color={node.color ?? ""} items={menuItems} activeIndex={menu.index} onColor={setColor} />
      )}
      <div
        role="presentation"
        onPointerDown={(e) => {
          e.stopPropagation();
          props.onConnectStart(node.id, e);
        }}
        className="absolute start-1/2 -top-2 z-10 size-4 -translate-x-1/2 cursor-crosshair rounded-full border-2 border-accent-strong bg-surface-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-accent-primary pointer-coarse:opacity-100"
      />
    </div>
  );
});
