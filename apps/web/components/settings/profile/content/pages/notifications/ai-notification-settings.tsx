/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { useTranslation } from "@plane/i18n";
import type { TAIProfile } from "@plane/types";
import {
  AI_PROFILE_FIELD,
  SaveRow,
  useAIProfile,
  useProfileSave,
} from "@/components/settings/workspace/ai-usage/profile";
import { useWorkspace } from "@/hooks/store/use-workspace";

type TFormProps = { workspaceSlug: string; data: TAIProfile; onSaved: (data: TAIProfile) => void };

function NotificationModeForm({ workspaceSlug, data, onSaved }: TFormProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(data.notification_mode);
  const [instruction, setInstruction] = useState(data.notification_instruction);
  const { state, save, touch } = useProfileSave(workspaceSlug, onSaved);
  const text = (name: string) => t(`assistant.profile.${name}`);
  const changed = mode !== data.notification_mode || instruction.trim() !== data.notification_instruction;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save({ notification_mode: mode, notification_instruction: instruction });
      }}
      onChange={touch}
    >
      {(["ordinary", "ai"] as const).map((value) => (
        <label key={value} className="flex items-start gap-2 text-body-sm-regular text-primary">
          <input
            type="radio"
            name="notification_mode"
            className="mt-1"
            checked={mode === value}
            onChange={() => setMode(value)}
          />
          <span className="flex flex-col">
            <span>{text(value)}</span>
            <span className="text-body-xs-regular text-tertiary">{text(`${value}_hint`)}</span>
          </span>
        </label>
      ))}
      {mode === "ai" && (
        <textarea
          dir="auto"
          rows={3}
          maxLength={1000}
          value={instruction}
          placeholder={text("instruction_example")}
          aria-label={text("instruction")}
          className={AI_PROFILE_FIELD}
          onChange={(event) => setInstruction(event.target.value)}
        />
      )}
      <SaveRow state={state} changed={changed} />
    </form>
  );
}

/** Ordinary or AI-explained notifications. It is kept per workspace, and this window belongs to none. */
export const AINotificationSettings = observer(function AINotificationSettings() {
  const { t } = useTranslation();
  const { workspaceSlug: currentSlug } = useParams();
  const { workspaces } = useWorkspace();
  const all = Object.values(workspaces ?? {});
  const [chosen, setChosen] = useState<string>();
  const slug = chosen ?? currentSlug?.toString() ?? all[0]?.slug;
  const { data, error, mutate } = useAIProfile(slug);

  const available = !error && !!data?.notifications_available;
  // nothing to offer, and no other workspace to switch to
  if (!slug || (!available && all.length < 2)) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-md-medium text-primary">{t("assistant.profile.notifications")}</h3>
        {all.length > 1 && (
          <select
            className="rounded-md border border-subtle bg-surface-1 px-2 py-1 text-body-xs-regular text-primary"
            aria-label={t("assistant.profile.workspace")}
            value={slug}
            onChange={(event) => setChosen(event.target.value)}
          >
            {all.map((workspace) => (
              <option key={workspace.slug} value={workspace.slug}>
                {workspace.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {available && data ? (
        <NotificationModeForm
          key={slug}
          workspaceSlug={slug}
          data={data}
          onSaved={(next) => void mutate(next, { revalidate: false })}
        />
      ) : (
        (data || error) && (
          <p className="text-caption-md-regular text-secondary">{t("assistant.profile.unavailable")}</p>
        )
      )}
    </section>
  );
});
