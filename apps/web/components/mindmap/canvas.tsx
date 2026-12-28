/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { observer } from "mobx-react";
import type { TMindmapTaskPreview } from "@plane/types";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import { useModule } from "@/hooks/store/use-module";
import { MindmapService } from "@/services/mindmap.service";
import { handleFrameMouseDown } from "./frame-mouse";
import { focusAfterDelete, firstChildId, parentId, reorderSiblings, subtreeSize, verticalNeighbor } from "./keyboard";
import { colorHex } from "./colors";
import { CreateTasksDialog } from "./create-tasks-dialog";
import { MindmapFilterBar } from "./filter-bar";
import { EMPTY_FILTER, matchesFilter } from "./filters";
import type { TKeyAction } from "./keyboard";
import { NODE_HEIGHT, NODE_WIDTH, layoutTree, linkPath, viewOrigin } from "./layout";
import { LinkEdge, LinkLabelEditor } from "./link-edge";
import { NodeCard } from "./node-card";
import { routeLink } from "./link-route";
import { useMindmap } from "./use-mindmap";
import { MindmapToolbar } from "./toolbar";
import { fitView, panToShow, zoomAt } from "./viewport";
import type { TView } from "./viewport";
import { wheelScale } from "./zoom";

type Props = { workspaceSlug: string; projectId: string | null; mindmapId: string };
type TDrag = { sourceId: string; x: number; y: number };

const IDLE = () => {};
const GRID = 24;
const CONFIRM_MS = 3000;
const FILTER_BAR_ROOM = 40;
const noSelect = (ev: Event) => ev.preventDefault();
const mindmapService = new MindmapService();

/**
 * Runs `onMove` for every pointer move until the pointer is released, cancelled or the window loses focus,
 * then removes every listener and calls `onEnd` (null when cancelled), so a drag cannot get stuck.
 */
function trackPointer(
  onMove: (ev: globalThis.PointerEvent) => void,
  onEnd: (ev: globalThis.PointerEvent | null) => void
) {
  window.getSelection()?.removeAllRanges();
  const finish = (ev: globalThis.PointerEvent | null) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
    window.removeEventListener("selectstart", noSelect);
    onEnd(ev);
  };
  const up = (ev: globalThis.PointerEvent) => finish(ev);
  const cancel = () => finish(null);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  window.addEventListener("selectstart", noSelect);
}

/** Pannable, zoomable mindmap: SVG edges under absolutely positioned node cards. */
export const MindmapCanvas = observer(function MindmapCanvas({ workspaceSlug, projectId, mindmapId }: Props) {
  const { t, currentLocale } = useTranslation();
  const moduleStore = useModule();
  const {
    mindmap,
    addNode,
    editNode,
    removeNode,
    reorderNodes,
    addLink,
    editLink,
    removeLink,
    fillFromModules,
    createTasks,
  } = useMindmap(workspaceSlug, projectId, mindmapId);
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [taskPreview, setTaskPreview] = useState<TMindmapTaskPreview | null>(null);
  const [view, setView] = useState<TView>({ x: 40, y: 40, scale: 1 });
  const mindmapLoaded = Boolean(mindmap);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [drag, setDrag] = useState<TDrag | null>(null);
  const [panning, setPanning] = useState(false);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const clearFocus = useCallback(() => setFocusNodeId(null), []);
  /** Glide to the next view (buttons, keyboard) instead of jumping (drag, wheel). */
  const [animate, setAnimate] = useState(false);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [revealNodeId, setRevealNodeId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const deletedRef = useRef(new Set<string>());
  const spaceRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    if (!projectId) return;
    moduleStore.fetchModules(workspaceSlug, projectId).catch(IDLE);
    moduleStore.fetchHierarchyProgress(workspaceSlug, projectId).catch(IDLE);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the store object is stable; refetch only per project
  }, [workspaceSlug, projectId]);

  const direction = currentLocale === "fa" ? "rtl" : "ltr";
  const positions = useMemo(
    () => layoutTree(mindmap?.nodes ?? [], direction, heights),
    [mindmap?.nodes, direction, heights]
  );
  const heightOf = useCallback((id: string) => heights[id] ?? NODE_HEIGHT, [heights]);
  const rectOf = useCallback(
    (id: string) => ({ ...positions[id], width: NODE_WIDTH, height: heightOf(id) }),
    [positions, heightOf]
  );
  const handleResize = useCallback((id: string, height: number) => {
    setHeights((current) => (current[id] === height ? current : { ...current, [id]: height }));
  }, []);
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  const hasNodes = (mindmap?.nodes.length ?? 0) > 0;

  // Bring the tree into view on load, when the map or the text direction changes, and when the first node appears
  // (in rtl the tree grows to the left of the root, so a fixed origin would hide every child).
  const fittedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${mindmapId}:${direction}:${hasNodes}`;
    const frame = frameRef.current;
    if (!mindmapLoaded || !frame || fittedKeyRef.current === key) return;
    fittedKeyRef.current = key;
    const origin = viewOrigin(positionsRef.current, direction, frame.clientWidth);
    // leave room for the filters at the top
    setView({ x: origin.x, y: origin.y + FILTER_BAR_ROOM, scale: 1 });
  }, [mindmapId, direction, hasNodes, mindmapLoaded]);

  // Dashed links route around the node frames. Depends only on the layout and the links, so pan and zoom never recompute it.
  const routes = useMemo(() => {
    const rects = Object.keys(positions).map(rectOf);
    const result = new Map<string, ReturnType<typeof routeLink>>();
    for (const l of mindmap?.links ?? []) {
      if (!positions[l.source_id] || !positions[l.target_id]) continue;
      result.set(l.id, routeLink(rectOf(l.source_id), rectOf(l.target_id), rects));
    }
    return result;
  }, [mindmap?.links, positions, rectOf]);

  // Wheel pans, ctrl/cmd + wheel (and trackpad pinch) zooms at the pointer. A callback ref attaches the
  // (non-passive) listener whenever the frame mounts, which is after the data has loaded.
  const frameCleanupRef = useRef<(() => void) | null>(null);
  const setFrame = useCallback((frame: HTMLDivElement | null) => {
    frameCleanupRef.current?.();
    frameCleanupRef.current = null;
    frameRef.current = frame;
    if (!frame) return;
    const onWheel = (e: WheelEvent) => {
      // an open list inside the canvas scrolls itself
      if (e.target instanceof Element && e.target.closest("[data-no-wheel]")) return;
      e.preventDefault();
      setAnimate(false);
      const unit = e.deltaMode === 1 ? 16 : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        const rect = frame.getBoundingClientRect();
        const point = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        setView((v) => zoomAt(v, point, wheelScale(v.scale, dy)));
      } else if (e.shiftKey && dx === 0) setView((v) => ({ ...v, x: v.x - dy }));
      else setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }));
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    frameCleanupRef.current = () => frame.removeEventListener("wheel", onWheel);
  }, []);

  const frameSize = useCallback(
    () => ({ width: frameRef.current?.clientWidth ?? 0, height: frameRef.current?.clientHeight ?? 0 }),
    []
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const { width, height } = frameSize();
      setAnimate(true);
      setView((v) => zoomAt(v, { x: width / 2, y: height / 2 }, v.scale * factor));
    },
    [frameSize]
  );

  const resetZoom = useCallback(() => zoomBy(1 / viewRef.current.scale), [zoomBy]);

  const fit = useCallback(() => {
    setAnimate(true);
    setView(fitView(Object.keys(positionsRef.current).map(rectOf), frameSize()));
  }, [frameSize, rectOf]);

  // pan to the node the keyboard just went to, once it has a place
  useEffect(() => {
    if (!revealNodeId || !positions[revealNodeId]) return;
    const next = panToShow(viewRef.current, rectOf(revealNodeId), frameSize());
    setRevealNodeId(null);
    if (next === viewRef.current) return;
    setAnimate(true);
    setView(next);
  }, [revealNodeId, positions, rectOf, frameSize]);

  const goTo = useCallback((id: string | null) => {
    if (!id) return;
    setFocusNodeId(id);
    setRevealNodeId(id);
  }, []);

  useEffect(() => {
    if (!pendingDeleteId) return;
    const timer = setTimeout(() => setPendingDeleteId(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [pendingDeleteId]);

  /** A new task node below `from`; next to it when `from` is a task itself. */
  const createTaskRef = useRef<(from: string | null) => void>(IDLE);
  createTaskRef.current = (from) => {
    if (!projectId) return;
    const node = mindmap?.nodes.find((n) => n.id === from);
    const parent = node?.is_task && node.parent_id ? node.parent_id : (node?.id ?? null);
    addNode(parent, "", true)
      .then((created) => goTo(created.id))
      .catch(IDLE);
  };

  // canvas-wide keys: zoom, holding space to drag, and reaching the map when nothing is focused
  const rootIdRef = useRef<string | undefined>(undefined);
  rootIdRef.current = mindmap?.nodes.find((n) => n.parent_id === null)?.id;
  useEffect(() => {
    const typing = () => document.activeElement?.matches("input, textarea, [contenteditable=true]") ?? false;
    const idle = () => document.activeElement === null || document.activeElement === document.body;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "=" || e.key === "+") zoomBy(1.2);
        else if (e.key === "-") zoomBy(1 / 1.2);
        else if (e.key === "0") resetZoom();
        else return;
        e.preventDefault();
        return;
      }
      if (typing()) return;
      if (e.code === "Space" && idle()) {
        e.preventDefault();
        spaceRef.current = true;
        setSpaceHeld(true);
        return;
      }
      if (e.shiftKey && e.code === "KeyT" && idle()) {
        e.preventDefault();
        createTaskRef.current(rootIdRef.current ?? null);
        return;
      }
      if (e.shiftKey && e.code === "Digit1") {
        e.preventDefault();
        fit();
      } else if (idle() && (e.key === "Enter" || e.key.startsWith("Arrow")) && rootIdRef.current) {
        e.preventDefault();
        goTo(rootIdRef.current);
      }
    };
    const release = () => {
      spaceRef.current = false;
      setSpaceHeld(false);
    };
    const onKeyUp = (e: KeyboardEvent) => e.code === "Space" && release();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", release);
    };
  }, [zoomBy, resetZoom, fit, goTo]);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - (rect?.left ?? 0) - v.x) / v.scale, y: (clientY - (rect?.top ?? 0) - v.y) / v.scale };
  };

  const startPan = (e: PointerEvent<HTMLDivElement>) => {
    const start = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
    setAnimate(false);
    setPanning(true);
    trackPointer(
      (ev) => setView((v) => ({ ...v, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y })),
      () => setPanning(false)
    );
  };

  const handleBackgroundPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setSelectedLinkId(null);
    startPan(e);
  };

  // middle button or space + drag pans from anywhere, nodes included
  const handlePanCapture = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 1 && !(e.button === 0 && spaceRef.current)) return;
    e.preventDefault();
    e.stopPropagation();
    startPan(e);
  };

  const handleConnectStart = (sourceId: string, e: PointerEvent<HTMLElement>) => {
    const startPoint = toWorld(e.clientX, e.clientY);
    setDrag({ sourceId, ...startPoint });
    trackPointer(
      (ev) => setDrag({ sourceId, ...toWorld(ev.clientX, ev.clientY) }),
      (ev) => {
        setDrag(null);
        if (!ev) return;
        const targetId = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-node-id]")
          ?.dataset.nodeId;
        if (targetId && targetId !== sourceId) {
          addLink(sourceId, targetId)
            .then((link) => setSelectedLinkId(link.id))
            .catch(IDLE);
        }
      }
    );
  };

  const handleFill = () => {
    fillFromModules()
      .then((count) => {
        if (count === 0) return setToast({ type: "info", title: t("mindmap.filled_none") });
        setToast({ type: "success", title: t("mindmap.filled", { count }) });
        // the new nodes may be off screen
        return requestAnimationFrame(() => requestAnimationFrame(() => fitRef.current()));
      })
      .catch(IDLE);
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const openCreateTasks = () => {
    if (!projectId) return;
    mindmapService
      .previewTasks(workspaceSlug, projectId, mindmapId)
      .then((preview) => {
        if (preview.pending === 0) return setToast({ type: "info", title: t("mindmap.tasks.none_pending") });
        return setTaskPreview(preview);
      })
      .catch(() => setToast({ type: "error", title: t("common.something_went_wrong_please_try_again") }));
  };

  const handleCreateTasks = async (addToActiveCycle: boolean) => {
    try {
      const { created, skipped } = await createTasks(addToActiveCycle);
      setToast({
        type: "success",
        title: t("mindmap.tasks.created", { count: created }),
        message: skipped ? t("mindmap.tasks.skipped", { count: skipped }) : undefined,
      });
      setTaskPreview(null);
    } catch {
      // the hook already told the user
    }
  };

  /** Creates a node under `parent` (null = root) and moves to it. */
  const createNode = (parent: string | null) => {
    addNode(parent, "")
      .then((node) => goTo(node.id))
      .catch(IDLE);
  };

  const deleteNode = (id: string) => {
    const nodes = mindmap?.nodes ?? [];
    // a subtree goes only on a second press; there is no undo
    const children = subtreeSize(nodes, id);
    if (children > 0 && pendingDeleteId !== id) {
      setPendingDeleteId(id);
      setToast({ type: "warning", title: t("mindmap.confirm_delete", { count: children }) });
      return;
    }
    setPendingDeleteId(null);
    const next = focusAfterDelete(nodes, id);
    // the node loses focus on the way out; its text must not be saved after the delete
    deletedRef.current.add(id);
    goTo(next);
    removeNode(id).catch(() => deletedRef.current.delete(id));
  };

  const handleEdit: typeof editNode = (id, data) =>
    deletedRef.current.has(id) ? Promise.resolve() : editNode(id, data);

  const handleKeyAction = (id: string, action: TKeyAction) => {
    const nodes = mindmap?.nodes ?? [];
    if (action !== "delete") setPendingDeleteId(null);
    switch (action) {
      case "child":
        createNode(id);
        break;
      case "sibling": {
        const parent = parentId(nodes, id);
        createNode(parent ?? id);
        break;
      }
      case "parent":
        goTo(parentId(nodes, id));
        break;
      case "firstChild":
        goTo(firstChildId(nodes, id));
        break;
      case "up":
      case "down":
        goTo(verticalNeighbor(positions, id, action === "up" ? -1 : 1));
        break;
      case "moveUp":
      case "moveDown": {
        const updates = reorderSiblings(nodes, id, action === "moveUp" ? -1 : 1);
        if (updates.length === 0) break;
        reorderNodes(updates).catch(IDLE);
        setRevealNodeId(id);
        break;
      }
      case "delete":
        deleteNode(id);
        break;
      case "task":
        createTaskRef.current(id);
        break;
    }
  };

  if (!mindmap) return null;
  const people = [...new Set(mindmap.nodes.flatMap((n) => n.assignee_ids))];
  const pendingTasks = mindmap.nodes.filter((n) => n.is_task && !n.issue).length;
  const selectedLink = mindmap.links.find((l) => l.id === selectedLinkId);
  const rootId = mindmap.nodes.find((n) => n.parent_id === null)?.id;
  const dragFrom = drag ? positions[drag.sourceId] : undefined;
  // a stable order: moving DOM nodes around would drop the focus
  const orderedNodes = [...mindmap.nodes].sort((a, b) => (a.id < b.id ? -1 : 1)); // oxlint-disable-line no-array-sort
  const glide = animate ? "transition-transform duration-300 ease-out motion-reduce:transition-none" : "";
  const grid = GRID * view.scale;

  return (
    <div className="relative size-full overflow-hidden bg-surface-2" dir="ltr">
      <MindmapToolbar
        scale={view.scale}
        direction={currentLocale === "fa" ? "rtl" : "ltr"}
        onZoomIn={() => zoomBy(1.2)}
        onZoomOut={() => zoomBy(1 / 1.2)}
        onReset={resetZoom}
        onFit={fit}
        onFill={projectId ? handleFill : undefined}
        pendingTasks={pendingTasks}
        onCreateTasks={projectId ? openCreateTasks : undefined}
      />
      {hasNodes && (
        <MindmapFilterBar
          filter={filter}
          people={people}
          direction={currentLocale === "fa" ? "rtl" : "ltr"}
          onChange={setFilter}
        />
      )}
      {taskPreview && (
        <CreateTasksDialog preview={taskPreview} onClose={() => setTaskPreview(null)} onCreate={handleCreateTasks} />
      )}
      <div
        role="presentation"
        ref={setFrame}
        className={`size-full touch-none overflow-hidden select-none ${panning ? "cursor-grabbing [&_*]:cursor-grabbing" : spaceHeld ? "cursor-grab [&_*]:cursor-grab" : "cursor-grab"} ${drag || panning ? "[&_*]:select-none" : ""}`}
        style={{
          backgroundImage: "radial-gradient(circle, var(--border-color-subtle) 1px, transparent 1px)",
          backgroundSize: `${grid}px ${grid}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onMouseDown={handleFrameMouseDown}
        onPointerDownCapture={handlePanCapture}
        onPointerDown={handleBackgroundPointerDown}
        onDoubleClick={(e) => e.target === e.currentTarget && fit()}
        // focusing a half-hidden node must not scroll the frame; the view does the moving
        onScroll={(e) => {
          e.currentTarget.scrollTo(0, 0);
        }}
      >
        {mindmap.nodes.length === 0 && (
          <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-13 text-tertiary">{t("mindmap.empty_nodes")}</p>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => createNode(null)}
              className="rounded-lg bg-accent-primary px-4 py-2 text-13 font-medium text-on-color shadow-raised-200 transition-transform hover:scale-105"
            >
              {t("mindmap.add_root")}
            </button>
          </div>
        )}
        <div
          className={`relative ${glide}`}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}
        >
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width={1} height={1}>
            {mindmap.nodes.map((n) => {
              const from = n.parent_id ? positions[n.parent_id] : undefined;
              const to = positions[n.id];
              if (!from || !to || !n.parent_id) return null;
              const d = linkPath(from, to, heightOf(n.parent_id), heightOf(n.id));
              return (
                <path
                  key={n.id}
                  d={d}
                  // lines glide with their nodes where the browser can animate `d`
                  // a coloured node colours the line that leads to it
                  style={{ d: `path("${d}")`, transition: "d 200ms ease-out", color: colorHex(n.color) }}
                  fill="none"
                  stroke="currentColor"
                  className="text-placeholder"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              );
            })}
            <g className="pointer-events-auto">
              {mindmap.links.map((l) => {
                const route = routes.get(l.id);
                return route ? (
                  <LinkEdge
                    key={l.id}
                    link={l}
                    route={route}
                    selected={l.id === selectedLinkId}
                    onSelect={setSelectedLinkId}
                  />
                ) : null;
              })}
            </g>
            {drag && dragFrom && (
              <line
                x1={dragFrom.x + NODE_WIDTH / 2}
                y1={dragFrom.y}
                x2={drag.x}
                y2={drag.y}
                stroke="currentColor"
                className="text-accent-primary"
                strokeDasharray="4 4"
              />
            )}
          </svg>
          {orderedNodes.map((n) =>
            positions[n.id] ? (
              <NodeCard
                key={n.id}
                node={n}
                position={positions[n.id]}
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                direction={direction}
                isRoot={n.id === rootId}
                onEdit={handleEdit}
                shouldFocus={n.id === focusNodeId}
                onFocused={clearFocus}
                onKeyAction={handleKeyAction}
                onResize={handleResize}
                deletePending={n.id === pendingDeleteId}
                dimmed={!matchesFilter(n, filter)}
                onConnectStart={handleConnectStart}
              />
            ) : null
          )}
          {selectedLink && routes.get(selectedLink.id) && (
            <LinkLabelEditor
              link={selectedLink}
              at={routes.get(selectedLink.id)!.midpoint}
              onCommit={(label) => editLink(selectedLink.id, label).catch(IDLE)}
              onDelete={() => {
                setSelectedLinkId(null);
                removeLink(selectedLink.id).catch(IDLE);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
});
