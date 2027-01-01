/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
// plane imports
import { useTranslation } from "@plane/i18n";
import { renderFormattedDate } from "@plane/utils";
// components
import { RichMessage } from "@/components/issues/rich-message";
// hooks
import { useUserProfile } from "@/hooks/store/user";

type TSpan = [string, string] | null;

const span = (value: string | null | undefined): TSpan => (value ? (value.split(" → ") as [string, string]) : null);

/** What a `cycle_dates` activity says: the API stores each span as "start → end", or "" for none. */
export function cycleDatesMessage(oldValue: string | null | undefined, newValue: string | null | undefined) {
  const old = span(oldValue);
  const next = span(newValue);
  return { key: !next ? "removed" : old ? "changed" : "set", old, next };
}

type Props = { cycle: ReactNode; oldValue: string | null | undefined; newValue: string | null | undefined };

export function CycleDatesMessage({ cycle, oldValue, newValue }: Props) {
  const { t } = useTranslation();
  const { calendarSystem } = useUserProfile();
  const { key, old, next } = cycleDatesMessage(oldValue, newValue);
  const format = (value: string) => renderFormattedDate(value, undefined, calendarSystem) ?? value;
  const range = (value: TSpan) =>
    value ? (
      <span className="font-medium text-primary">
        {t("ui.issues.activity.cycle_dates_range", { start: format(value[0]), end: format(value[1]) })}
      </span>
    ) : null;

  return (
    <RichMessage
      i18nKey={`ui.issues.activity.cycle_dates_${key}`}
      values={{
        cycle: <span className="font-medium text-primary">{cycle}</span>,
        old: range(old),
        value: range(next),
      }}
    />
  );
}
