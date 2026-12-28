/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { dateOptionKey } from "@/components/cycles/dropdowns/filters/date-options";
import { useTranslation } from "@plane/i18n";
import { observer } from "mobx-react";
// icons
import { DATE_AFTER_FILTER_OPTIONS } from "@plane/constants";
import { renderFormattedDate } from "@plane/utils";
import { useUserProfile } from "@/hooks/store/user";
import { RemovableChip } from "@/components/common/removable-chip";
// helpers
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

    const dateDetails = DATE_AFTER_FILTER_OPTIONS.find((d) => d.value === value);

    if (dateDetails) dateLabel = t(dateOptionKey(dateDetails.value));
    else {
      const dateParts = value.split(";");

      if (dateParts.length === 2) {
        const [date, time] = dateParts;

        dateLabel = t(`ui.planning.date_options.${time}`, {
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
