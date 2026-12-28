/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Switch } from "@makeplane/propel/components/switch";
import { useTranslation } from "@plane/i18n";
// components
import { SettingsControlItem } from "@/components/settings/control-item";
// hooks
import { useUser } from "@/hooks/store/user";
import { usePushNotifications } from "@/hooks/use-push-notifications";

const DESCRIPTIONS = {
  ready: "pwa.push_description",
  needs_install: "pwa.push_needs_install",
  unsupported: "pwa.push_unsupported",
  blocked: "pwa.push_blocked",
};

/** The push switch of this device. */
export const PushNotificationsSettings = observer(function PushNotificationsSettings() {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const { status, isOn, isBusy, change } = usePushNotifications(user?.id);

  if (status === "hidden") return null;

  return (
    <SettingsControlItem
      title={t("pwa.push_title")}
      description={t(DESCRIPTIONS[status])}
      control={
        <Switch
          size="sm"
          checked={status === "ready" && isOn === true}
          disabled={status !== "ready" || isBusy || isOn === undefined}
          onCheckedChange={(turnOn) => void change(turnOn)}
          aria-label={t("pwa.push_title")}
        />
      }
    />
  );
});
