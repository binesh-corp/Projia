/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChatWorkerService } from "@plane/services";

export const CHAT_WORKERS_KEY = "INSTANCE_CHAT_WORKERS";

export const chatWorkerService = new ChatWorkerService();
