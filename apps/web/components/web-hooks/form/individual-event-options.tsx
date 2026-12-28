/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import type { Control } from "react-hook-form";
import { Controller } from "react-hook-form";
import { CheckboxField } from "@makeplane/propel/components/checkbox-field";
import type { IWebhook } from "@plane/types";

export const INDIVIDUAL_WEBHOOK_OPTIONS: {
  key: keyof IWebhook;
  label: string;
  description: string;
}[] = [
  {
    key: "project",
    label: "ui.project.webhook.events.project",
    description: "ui.project.webhook.events.project_description",
  },
  {
    key: "cycle",
    label: "ui.project.webhook.events.cycle",
    description: "ui.project.webhook.events.cycle_description",
  },
  {
    key: "issue",
    label: "ui.project.webhook.events.issue",
    description: "ui.project.webhook.events.issue_description",
  },
  {
    key: "module",
    label: "ui.project.webhook.events.module",
    description: "ui.project.webhook.events.module_description",
  },
  {
    key: "issue_comment",
    label: "ui.project.webhook.events.issue_comment",
    description: "ui.project.webhook.events.issue_comment_description",
  },
];

type Props = {
  control: Control<IWebhook, any>;
};

export function WebhookIndividualEventOptions({ control }: Props) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-8 px-6 lg:grid-cols-2">
      {INDIVIDUAL_WEBHOOK_OPTIONS.map((option) => (
        <Controller
          key={option.key}
          control={control}
          name={option.key}
          render={({ field: { onChange, value } }) => (
            <CheckboxField
              name={option.key}
              label={t(option.label)}
              size="lg"
              description={t(option.description)}
              stretch="full"
              checked={value === true}
              onCheckedChange={onChange}
            />
          )}
        />
      ))}
    </div>
  );
}
