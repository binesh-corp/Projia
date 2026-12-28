/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { translateDateOptions } from "@/components/cycles/dropdowns/filters/date-options";
import { useTranslation } from "@plane/i18n";
import { observer } from "mobx-react";
// plane imports
import { DATE_AFTER_FILTER_OPTIONS } from "@plane/constants";
// components
import { DateFilterSubmenu, isCustomDateFilterValue } from "@/components/common/filters/date-filter-submenu";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string | string[]) => void;
};

export const FilterStartDate = observer(function FilterStartDate(props: Props) {
  const { appliedFilters, handleUpdate } = props;
  const { t } = useTranslation();

  return (
    <DateFilterSubmenu
      label={t("start_date")}
      options={translateDateOptions(DATE_AFTER_FILTER_OPTIONS, t)}
      appliedFilters={appliedFilters}
      onToggleOption={handleUpdate}
      onSelectCustomRange={handleUpdate}
      // the store toggles each value it receives, so sending the custom values drops them
      onClearCustomRange={() => handleUpdate((appliedFilters ?? []).filter(isCustomDateFilterValue))}
    />
  );
});
