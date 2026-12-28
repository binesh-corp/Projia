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
import type { TKeyAction } from "./keyboard";
import { nodeKeyAction } from "./keyboard";
import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { ModulePicker } from "./module-picker";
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
  onEdit: (nodeId: string, data: { text?: string; module_id?: string | null }) => Promise<void>;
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
  const [menuOpen, setMenuOpen] = useState(false);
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
  const percent = progressPercent(node.module_id ? moduleStore.progressMap[node.module_id] : undefined);

  const commitText = () => {
    if (draft !== node.text) onEdit(node.id, { text: draft }).catch(() => {});
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const caretPos = e.target.selectionStart ?? e.target.value.length;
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

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const composing = e.nativeEvent.isComposing;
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

  const menuItems: { key: string; label: string; run: () => void; show: boolean }[] = [
    { key: "child", label: t("mindmap.add_child"), run: () => onKeyAction(node.id, "child"), show: true },
    { key: "sibling", label: t("mindmap.add_sibling"), run: () => onKeyAction(node.id, "sibling"), show: !isRoot },
    {
      key: "unbind",
      label: t("mindmap.unbind"),
      run: () => onEdit(node.id, { module_id: null }).catch(() => {}),
      show: Boolean(node.module_id) || node.module_unavailable,
    },
    { key: "delete", label: t("mindmap.delete"), run: () => onKeyAction(node.id, "delete"), show: true },
  ];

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
      style={{ left: position.x, top: position.y, width: NODE_WIDTH, minHeight: NODE_HEIGHT }}
      onPointerDown={(e) => e.stopPropagation()}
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
        onClick={() => setMenuOpen((o) => !o)}
        className="absolute end-1 top-1 rounded px-1 text-12 text-tertiary opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-layer-1-hover pointer-coarse:opacity-100"
      >
        ⋯
      </button>
      {menuOpen && (
        <div className="absolute end-1 top-6 z-20 min-w-32 rounded-md border border-subtle bg-surface-1 p-1 shadow-raised-200">
          {menuItems
            .filter((item) => item.show)
            .map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  item.run();
                }}
                className="block w-full rounded-sm px-2 py-1 text-start text-12 text-secondary hover:bg-layer-1-hover"
              >
                {item.label}
              </button>
            ))}
        </div>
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
