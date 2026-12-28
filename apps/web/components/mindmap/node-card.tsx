/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent, PointerEvent } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import useSWR from "swr";
import { Avatar } from "@makeplane/propel/components/avatar";
import { ModuleOutline, WorkItemsOutline } from "@makeplane/propel/icons";
import { MODULE_STATUS } from "@plane/constants";
import { EUserPermissions } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { ISearchIssueResponse, TMindmapNode } from "@plane/types";
import { getFileURL } from "@plane/utils";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { useMember } from "@/hooks/store/use-member";
import { useModule } from "@/hooks/store/use-module";
import { useProject } from "@/hooks/store/use-project";
import { ProjectService } from "@/services/project/project.service";
import { colorHex } from "./colors";
import type { TKeyAction } from "./keyboard";
import { nodeKeyAction } from "./keyboard";
import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { menuKeyCommand } from "./menu-keys";
import type { TMenuCommand } from "./menu-keys";
import { NodeMenu } from "./node-menu";
import type { TMenuItem } from "./node-menu";
import { applyModulePick, filterModules, findRefTrigger } from "./module-trigger";
import { progressColor, progressPercent } from "./progress";
import { RefPicker } from "./ref-picker";
import type { TRefItem } from "./ref-picker";

const AFFORDANCE =
  "absolute z-10 flex size-6 items-center justify-center rounded-full border border-subtle bg-surface-1 text-14 leading-none text-secondary shadow-raised-100 transition-all duration-150 hover:scale-110 hover:border-accent-strong hover:text-accent-primary opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 focus-visible:opacity-100";

type TTrigger = NonNullable<ReturnType<typeof findRefTrigger>>;

const projectService = new ProjectService();
/** A second Shift+T within this time writes the letter instead of creating a task node. */
const DOUBLE_PRESS_MS = 300;
const MAX_PEOPLE = 8;

type Props = {
  node: TMindmapNode;
  position: { x: number; y: number };
  workspaceSlug: string;
  projectId: string | null;
  isRoot: boolean;
  onEdit: (
    nodeId: string,
    data: {
      text?: string;
      module_id?: string | null;
      color?: string;
      is_task?: boolean;
      issue_id?: string | null;
      assignee_ids?: string[];
    }
  ) => Promise<void>;
  /** Filtered out: shown faded, so the tree keeps its shape. */
  dimmed: boolean;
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

  const boundModule = node.module_id ? moduleStore.getModuleById(node.module_id) : null;
  const statusMeta = boundModule?.status ? MODULE_STATUS.find((s) => s.value === boundModule.status) : undefined;
  const tint = colorHex(node.color);
  const percent = progressPercent(node.module_id ? moduleStore.progressMap[node.module_id] : undefined);

  const {
    getUserDetails,
    project: { getProjectMemberIds },
    workspace: { getWorkspaceMemberIds, getWorkspaceMemberDetails },
  } = useMember();
  const { getProjectById } = useProject();
  const identifier = getProjectById(projectId)?.identifier ?? "";

  const itemQuery = projectId && trigger?.char === "!" ? trigger.query : null;
  const { data: issues } = useSWR<ISearchIssueResponse[]>(
    itemQuery === null ? null : ["mindmap-work-items", workspaceSlug, projectId, itemQuery],
    () =>
      projectService.projectIssuesSearch(workspaceSlug, projectId!, { search: itemQuery!, workspace_search: false }),
    { keepPreviousData: true }
  );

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
    // work items and modules live in a project, so a workspace map only has people
    const found = findRefTrigger(e.target.value, caretPos);
    setTrigger(found && (projectId || found.char === "@") ? found : null);
    setActiveIndex(0);
  };

  /** Who `@` offers: the project's members, or on a workspace map the workspace's admins and members. */
  const assignableIds = () =>
    projectId
      ? (getProjectMemberIds(projectId, false) ?? [])
      : getWorkspaceMemberIds(workspaceSlug).filter((id) => {
          const member = getWorkspaceMemberDetails(id);
          return member && member.is_active !== false && member.role >= EUserPermissions.MEMBER;
        });

  /** Drops what was typed for the reference, then saves it together with the change it stands for. */
  const pick = (change: Parameters<Props["onEdit"]>[1], fallbackText = "") => {
    if (!trigger) return;
    const text = applyModulePick(draft, trigger, caret) || fallbackText;
    setTrigger(null);
    setDraft(text);
    onEdit(node.id, { text, ...change }).catch(() => {});
  };

  const togglePerson = (userId: string) => {
    const assigned = node.assignee_ids;
    pick({
      assignee_ids: assigned.includes(userId) ? assigned.filter((id) => id !== userId) : [...assigned, userId],
    });
  };

  const refItems = (): TRefItem[] => {
    if (!trigger) return [];
    if (trigger.char === "@") {
      const people = assignableIds().flatMap((id) => {
        const user = getUserDetails(id);
        return user ? [{ id, name: user.display_name, avatar: user.avatar_url }] : [];
      });
      return filterModules(people, trigger.query)
        .slice(0, MAX_PEOPLE)
        .map((person) => ({
          id: person.id,
          title: person.name,
          group: t("mindmap.refs.people"),
          icon: <Avatar alt={person.name} src={getFileURL(person.avatar ?? "")} />,
          selected: node.assignee_ids.includes(person.id),
          pick: () => togglePerson(person.id),
        }));
    }
    if (!projectId) return [];
    const modules = filterModules(
      (moduleStore.getProjectModuleDetails(projectId) ?? []).map((m) => ({ id: m.id, name: m.name })),
      trigger.query
    );
    return [
      ...(issues ?? []).map((issue) => ({
        id: issue.id,
        title: issue.name,
        hint: `${issue.project__identifier}-${issue.sequence_id}`,
        group: t("mindmap.refs.work_items"),
        icon: <WorkItemsOutline className="size-3.5 shrink-0" />,
        pick: () => pick({ issue_id: issue.id }, issue.name),
      })),
      ...modules.map((module) => ({
        id: module.id,
        title: module.name,
        group: t("mindmap.refs.modules"),
        icon: <ModuleOutline className="size-3.5 shrink-0" />,
        pick: () => pick({ module_id: module.id }),
      })),
    ];
  };
  const matches = refItems();

  /** Writes `char` where the caret is, as if typed. */
  const writeAtCaret = (char: string) => {
    const input = inputRef.current;
    if (!input) return null;
    const before = input.value.slice(0, input.selectionStart);
    const after = input.value.slice(input.selectionEnd);
    const at = before.length + char.length;
    setDraft(before + char + after);
    requestAnimationFrame(() => input.setSelectionRange(at, at));
    return { value: before + char + after, at };
  };

  /** Starts a reference from the menu: types its character and opens the list. */
  const startReference = (char: "!" | "@") => {
    setMenu(null);
    const input = inputRef.current;
    if (!input) return;
    const spaced = input.selectionStart > 0 && !/\s/.test(input.value[input.selectionStart - 1]) ? ` ${char}` : char;
    const written = writeAtCaret(spaced);
    if (!written) return;
    setCaret(written.at);
    setTrigger(findRefTrigger(written.value, written.at));
    setActiveIndex(0);
  };

  const taskTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (taskTimer.current) clearTimeout(taskTimer.current);
    },
    []
  );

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
  const linked = Boolean(node.issue) || node.issue_unavailable;

  const toggleTask = () => {
    setMenu(null);
    onEdit(node.id, { is_task: !node.is_task }).catch(() => {});
  };

  const unlinkIssue = () => {
    setMenu(null);
    onEdit(node.id, { issue_id: null }).catch(() => {});
  };
  const menuItems: TMenuItem[] = [
    { id: "child", label: t("mindmap.add_child"), keys: "C", run: () => runAction("child") },
    ...(isRoot
      ? []
      : [
          { id: "sibling", label: t("mindmap.add_sibling"), keys: "S", run: () => runAction("sibling") },
          { id: "up", label: t("mindmap.menu.move_up"), keys: "U", run: () => runAction("moveUp") },
          { id: "down", label: t("mindmap.menu.move_down"), keys: "D", run: () => runAction("moveDown") },
        ]),
    ...(projectId
      ? [
          {
            id: "task",
            label: t(node.is_task ? "mindmap.tasks.to_note" : "mindmap.tasks.to_task"),
            keys: "T",
            run: toggleTask,
          },
          linked
            ? { id: "link", label: t("mindmap.refs.unlink"), keys: "L", run: unlinkIssue }
            : { id: "link", label: t("mindmap.refs.link"), keys: "L", run: () => startReference("!") },
        ]
      : []),
    { id: "assign", label: t("mindmap.refs.assign"), keys: "A", run: () => startReference("@") },
    ...(bound ? [{ id: "unbind", label: t("mindmap.unbind"), keys: "M", run: unbind }] : []),
    { id: "delete", label: t("mindmap.delete"), keys: "X", run: () => runAction("delete") },
  ];

  const runMenuCommand = (command: TMenuCommand) => {
    if (!menu) return;
    switch (command.type) {
      case "slash":
        setMenu(null);
        writeAtCaret("/");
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
      case "item":
        menuItems.find((item) => item.id === command.id)?.run();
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
        matches[Math.min(activeIndex, matches.length - 1)].pick();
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
        code: e.code,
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
    if (action !== "task") {
      onKeyAction(node.id, action);
      return;
    }
    if (e.repeat) return;
    if (taskTimer.current) {
      // pressed twice: the letter was meant
      clearTimeout(taskTimer.current);
      taskTimer.current = null;
      writeAtCaret(e.key);
      return;
    }
    taskTimer.current = setTimeout(() => {
      taskTimer.current = null;
      onKeyAction(node.id, "task");
    }, DOUBLE_PRESS_MS);
  };

  return (
    <div
      ref={cardRef}
      data-node-id={node.id}
      data-task={node.is_task || undefined}
      className={`group absolute flex flex-col justify-center border bg-surface-1 px-3 py-2 shadow-raised-100 transition-[left,top,box-shadow,border-color,opacity] duration-200 ease-out focus-within:z-10 focus-within:shadow-raised-200 ${
        node.is_task ? `rounded-sm ${node.issue ? "border-2" : "border-2 border-dashed"}` : "rounded-xl"
      } ${props.dimmed ? "opacity-25 focus-within:opacity-100" : ""} ${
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
      <div className="flex items-start gap-1.5">
        {node.is_task && (
          <span
            aria-label={t("mindmap.tasks.node")}
            title={t("mindmap.tasks.node")}
            role="img"
            className="mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-[3px] border border-strong text-10 text-secondary"
          >
            {node.issue ? "✓" : ""}
          </span>
        )}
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
      </div>
      {node.issue ? (
        <Link
          href={`/${workspaceSlug}/browse/${identifier}-${node.issue.sequence_id}/`}
          className="mt-1 flex items-center gap-1 text-11 text-accent-primary"
        >
          <span
            className="size-2 shrink-0 rounded-full bg-layer-3"
            style={node.issue.state_color ? { backgroundColor: node.issue.state_color } : undefined}
          />
          <bdi dir="ltr" className="shrink-0">{`${identifier}-${node.issue.sequence_id}`}</bdi>
          {node.issue.name !== node.text && <span className="truncate text-tertiary">{node.issue.name}</span>}
        </Link>
      ) : (
        node.issue_unavailable && <p className="truncate text-11 text-tertiary">{t("mindmap.refs.unavailable")}</p>
      )}
      {node.assignee_ids.length > 0 && (
        <div className="mt-1 flex justify-end">
          <ButtonAvatars userIds={node.assignee_ids} showTooltip={false} max={4} />
        </div>
      )}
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
              <span
                aria-hidden
                className="size-3.5 shrink-0 rounded-full border border-subtle"
                style={{
                  background: `conic-gradient(${progressColor(percent)} ${percent}%, var(--background-color-layer-1) 0)`,
                }}
              />
              <span className="text-10 font-medium" style={{ color: progressColor(percent) }}>
                {percent}%
              </span>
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
          <RefPicker
            items={matches}
            activeIndex={activeIndex}
            emptyText={t(trigger.char === "@" ? "mindmap.refs.no_people" : "mindmap.refs.nothing")}
          />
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
