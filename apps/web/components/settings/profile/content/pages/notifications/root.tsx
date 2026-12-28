/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
// components
import { ProfileSettingsHeading } from "@/components/settings/profile/heading";
import { EmailSettingsLoader } from "@/components/ui/loader/settings/email";
// services
import { UserService } from "@/services/user.service";
// local imports
import { AINotificationSettings } from "./ai-notification-settings";
import { NotificationsProfileSettingsForm } from "./email-notification-form";
import { NotificationChannelsSettings } from "./notification-channels-settings";
import { PushNotificationsSettings } from "./push-notifications-settings";

const userService = new UserService();

export const NotificationsProfileSettings = observer(function NotificationsProfileSettings() {
  const { t } = useTranslation();
  // fetching user email notification settings
  const { data, isLoading } = useSWR("CURRENT_USER_EMAIL_NOTIFICATION_SETTINGS", () =>
    userService.currentUserEmailNotificationSettings()
  );

  if (!data || isLoading) {
    return <EmailSettingsLoader />;
  }

  return (
    <div className="size-full">
      <div className="mb-7 border-b border-subtle pb-7 empty:hidden">
        <AINotificationSettings />
      </div>
      <ProfileSettingsHeading
        title={t("account_settings.notifications.heading")}
        description={t("account_settings.notifications.description")}
      />
      <div className="mt-7">
        <NotificationsProfileSettingsForm data={data} />
        <div className="mt-7">
          <PushNotificationsSettings />
        </div>
        <div className="mt-7">
          <NotificationChannelsSettings />
        </div>
      </div>
    </div>
  );
});
