/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
// components
import { PageHead } from "@/components/core/page-title";
import { MyWorkRoot } from "@/components/my-work/root";

export default function MyWorkItemsPage() {
  const { t } = useTranslation();

  return (
    <>
      <PageHead title={t("home.tabs.my_work")} />
      <div className="relative h-full w-full overflow-hidden">
        <MyWorkRoot />
      </div>
    </>
  );
}
