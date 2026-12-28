/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import { useState } from "react";
import { Button } from "@makeplane/propel/components/button";
import { Collapsible } from "@makeplane/propel/components/collapsible";

type Props = {
  openDeleteModal: () => void;
};

export function WebhookDeleteSection(props: Props) {
  const { openDeleteModal } = props;
  const { t } = useTranslation();
  // states
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="w-full border-t border-subtle">
      <Collapsible
        open={isOpen}
        onOpenChange={setIsOpen}
        trigger={<span className="text-body-md-regular tracking-tight">{t("ui.project.webhook.danger_zone")}</span>}
      >
        <div className="flex flex-col gap-8">
          <span className="text-body-xs-regular tracking-tight">{t("ui.project.webhook.delete_warning")}</span>
          <div>
            <Button
              variant="danger"
              size="md"
              stretch="auto"
              label={t("ui.project.webhook.delete_title")}
              onClick={openDeleteModal}
            />
          </div>
        </div>
      </Collapsible>
    </div>
  );
}
