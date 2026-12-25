/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// On its own, so the entry file does not pull the API client in with it.
export const registerServiceWorker = () => navigator.serviceWorker.register("/sw.js");
