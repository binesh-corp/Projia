/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import React from "react";
import { Command } from "cmdk";
// plane imports
import { ECalendarSystem } from "@plane/types";
// local imports
import { PowerKModalCommandItem } from "../../modal/command-item";

const CALENDAR_SYSTEM_OPTIONS = [
  { value: ECalendarSystem.PERSIAN, label: "calendar_persian" },
  { value: ECalendarSystem.HIJRI, label: "ui.content.common.calendar_hijri" },
  { value: ECalendarSystem.GREGORIAN, label: "calendar_gregorian" },
];

type Props = {
  onSelect: (calendarSystem: ECalendarSystem) => void;
};

export function PowerKPreferencesCalendarSystemMenu(props: Props) {
  const { onSelect } = props;
  const { t } = useTranslation();

  return (
    <Command.Group>
      {CALENDAR_SYSTEM_OPTIONS.map((option) => (
        <PowerKModalCommandItem key={option.value} onSelect={() => onSelect(option.value)} label={t(option.label)} />
      ))}
    </Command.Group>
  );
}
