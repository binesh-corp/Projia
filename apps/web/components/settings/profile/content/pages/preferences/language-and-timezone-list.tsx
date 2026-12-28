/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
// components
import { LanguageSwitcher } from "@/components/appearance";
import { TimezoneSelect } from "@/components/global/timezone-select";
import { CalendarSystemPreference } from "@/components/profile/calendar-system-preference";
import { StartOfWeekPreference } from "@/components/profile/start-of-week-preference";
import { TextDirectionPreference } from "@/components/profile/text-direction-preference";
import { SettingsControlItem } from "@/components/settings/control-item";
// hooks
import { useUser } from "@/hooks/store/user";

export const ProfileSettingsLanguageAndTimezonePreferencesList = observer(
  function ProfileSettingsLanguageAndTimezonePreferencesList() {
    // store hooks
    const { data: user, updateCurrentUser } = useUser();
    // translation
    const { t } = useTranslation();

    const handleTimezoneChange = async (value: string) => {
      try {
        await updateCurrentUser({ user_timezone: value });
        setToast({
          title: t("toast.success"),
          message: t("ui.project.timezone.updated"),
          type: "success",
        });
      } catch (_error) {
        setToast({
          title: t("toast.error"),
          message: t("ui.project.timezone.update_failed"),
          type: "error",
        });
      }
    };

    return (
      <div className="flex flex-col gap-y-1">
        <SettingsControlItem
          title={t("timezone")}
          description={t("timezone_setting")}
          control={
            <TimezoneSelect
              value={user?.user_timezone || "Asia/Kolkata"}
              onChange={handleTimezoneChange}
              label={t("timezone")}
              size="md"
              width="fit"
              className="max-w-64"
            />
          }
        />
        <LanguageSwitcher
          option={{
            title: t("language"),
            description: t("language_setting"),
          }}
        />
        <CalendarSystemPreference
          option={{
            title: t("calendar"),
            description: t("calendar_setting"),
          }}
        />
        <TextDirectionPreference
          option={{
            title: t("content_direction"),
            description: t("content_direction_setting"),
          }}
        />
        <StartOfWeekPreference
          option={{
            title: t("ui.project.preferences.week_start.title"),
            description: t("ui.project.preferences.week_start.description"),
          }}
        />
      </div>
    );
  }
);
