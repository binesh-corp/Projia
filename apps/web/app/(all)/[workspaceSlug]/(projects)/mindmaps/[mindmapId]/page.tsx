/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { MindmapView } from "@/components/mindmap/view";
import type { Route } from "./+types/page";

export default function WorkspaceMindmapPage({ params }: Route.ComponentProps) {
  return <MindmapView workspaceSlug={params.workspaceSlug} projectId={null} mindmapId={params.mindmapId} />;
}
