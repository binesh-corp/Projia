/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { MindmapList } from "@/components/mindmap/list";
import type { Route } from "./+types/page";

export default function ProjectMindmapsPage({ params }: Route.ComponentProps) {
  return <MindmapList workspaceSlug={params.workspaceSlug} projectId={params.projectId} />;
}
