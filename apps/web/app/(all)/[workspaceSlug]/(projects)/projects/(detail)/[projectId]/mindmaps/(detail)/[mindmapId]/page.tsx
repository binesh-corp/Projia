/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { MindmapView } from "@/components/mindmap/view";
import type { Route } from "./+types/page";

export default function ProjectMindmapDetailPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId, mindmapId } = params;
  return <MindmapView workspaceSlug={workspaceSlug} projectId={projectId} mindmapId={mindmapId} />;
}
