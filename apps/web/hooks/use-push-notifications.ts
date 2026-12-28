/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useState } from "react";
import useSWR from "swr";
// plane imports
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
// lib
import { getMobilePlatform, isInstalledApp } from "@/lib/pwa/platform";
import { isPushOn, isPushSupported, turnPushOff, turnPushOn } from "@/lib/pwa/push";
// services
import { PushService } from "@/services/push.service";

const pushService = new PushService();

/**
 * hidden: the server or the plan has no push. needs_install: an iPhone or iPad in a browser tab,
 * where Apple does not deliver push. blocked: the person refused, which only the browser can undo.
 */
export type TPushStatus = "hidden" | "needs_install" | "unsupported" | "blocked" | "ready";

const readStatus = (enabled: boolean): TPushStatus => {
  if (!enabled) return "hidden";
  if (getMobilePlatform() === "ios" && !isInstalledApp()) return "needs_install";
  if (!isPushSupported()) return "unsupported";
  return Notification.permission === "denied" ? "blocked" : "ready";
};

/** Push on this device, for the signed-in person. */
export const usePushNotifications = (userId: string | undefined) => {
  const { t } = useTranslation();
  const [isBusy, setIsBusy] = useState(false);
  const { data: config } = useSWR(userId ? "PUSH_CONFIG" : null, () => pushService.config(), {
    revalidateOnFocus: false,
  });
  const { data: isOn, mutate } = useSWR(userId ? ["PUSH_IS_ON", userId] : null, () => isPushOn(userId as string));

  const change = useCallback(
    async (turnOn: boolean) => {
      if (!userId || !config) return;
      setIsBusy(true);
      try {
        if (!turnOn) await turnPushOff();
        else if ((await turnPushOn(config.public_key, userId)) !== "granted") return;
        setToast({ type: "success", title: t("success"), message: t(turnOn ? "pwa.push_is_on" : "pwa.push_is_off") });
      } catch {
        setToast({ type: "error", title: t("error"), message: t("pwa.push_failed") });
      } finally {
        await mutate();
        setIsBusy(false);
      }
    },
    [config, mutate, t, userId]
  );

  return { status: readStatus(config?.enabled ?? false), isOn, isBusy, change };
};
