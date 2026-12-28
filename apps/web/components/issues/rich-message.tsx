/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Fragment } from "react";
import type { ReactNode } from "react";
// plane imports
import { useTranslation } from "@plane/i18n";

const MARK = "\u0000";

/**
 * A translated sentence whose `{name}` placeholders are filled with elements, so each language
 * can put them where its own word order needs them.
 */
export function RichMessage({ i18nKey, values }: { i18nKey: string; values: Record<string, ReactNode> }) {
  const { t } = useTranslation();
  const marks = Object.fromEntries(Object.keys(values).map((name) => [name, `${MARK}${name}${MARK}`]));
  const parts = t(i18nKey, marks).split(MARK);

  return (
    <>
      {parts.map((part, index) =>
        // every odd part is a placeholder name; the parts never reorder for a given sentence
        // oxlint-disable-next-line react/no-array-index-key
        index % 2 ? <Fragment key={index}>{values[part]}</Fragment> : part
      )}
    </>
  );
}
