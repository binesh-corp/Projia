/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import { observer } from "mobx-react";
import { PROJECT_CREATED_AT_FILTER_OPTIONS } from "@plane/constants";
// helpers
import { renderFormattedDate } from "@plane/utils";
import { useUserProfile } from "@/hooks/store/user";
import { RemovableChip } from "@/components/common/removable-chip";
// constants

type Props = {
  editable: boolean | undefined;
  handleRemove: (val: string) => void;
  values: string[];
};

export const AppliedDateFilters = observer(function AppliedDateFilters(props: Props) {
  const { editable, handleRemove, values } = props;
  // hooks
  const { calendarSystem } = useUserProfile();
  const { t } = useTranslation();

  const getDateLabel = (value: string): string => {
    let dateLabel = "";

    const dateDetails = PROJECT_CREATED_AT_FILTER_OPTIONS.find((d) => d.value === value);

    if (dateDetails) dateLabel = t(`ui.project.date_filters.${dateDetails.name.toLowerCase().replaceAll(" ", "_")}`);
    else {
      const dateParts = value.split(";");

      if (dateParts.length === 2) {
        const [date, time] = dateParts;

        dateLabel = t(`ui.project.date_filters.${time}`, {
          date: renderFormattedDate(date, undefined, calendarSystem),
        });
      }
    }

    return dateLabel;
  };

  return (
    <>
      {values.map((date) => {
        const dateLabel = getDateLabel(date);

        return (
          <RemovableChip
            key={date}
            variant="soft"
            label={dateLabel}
            ariaLabel={dateLabel}
            onRemove={editable ? () => handleRemove(date) : undefined}
          />
        );
      })}
    </>
  );
});
