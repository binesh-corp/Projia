/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";
import { AISkillService } from "@plane/services";
import type { TAIProfile } from "@plane/types";

const service = new AISkillService();
export const AI_PROFILE_FIELD =
  "w-full rounded-md border border-subtle bg-surface-1 px-2 py-1.5 text-body-sm-regular text-primary outline-none focus:border-accent-strong";

/** A member's own settings for one workspace. Nothing comes back when the plan has no AI. */
export function useAIProfile(workspaceSlug: string | undefined) {
  return useSWR<TAIProfile>(
    workspaceSlug ? ["AI_PROFILE", workspaceSlug] : null,
    () => service.profile(workspaceSlug as string),
    { shouldRetryOnError: false }
  );
}

export function useProfileSave(workspaceSlug: string, onSaved: (data: TAIProfile) => void) {
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const save = async (changes: Partial<TAIProfile>) => {
    setState("busy");
    try {
      onSaved(await service.saveProfile(workspaceSlug, changes));
      setState("saved");
    } catch {
      setState("failed");
    }
  };
  return { state, save, touch: () => setState("idle") };
}

export function SaveRow({ state, changed }: { state: "idle" | "busy" | "saved" | "failed"; changed: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <Button
        type="submit"
        variant="primary"
        stretch="auto"
        size="sm"
        label={t("assistant.skills.save")}
        disabled={state === "busy" || !changed}
      />
      {state === "saved" && (
        <span className="text-body-xs-regular text-tertiary">{t("assistant.instructions.saved")}</span>
      )}
      {state === "failed" && (
        <span className="text-body-xs-regular text-danger-primary">{t("assistant.skills.failed")}</span>
      )}
    </div>
  );
}

type TFormProps = { workspaceSlug: string; data: TAIProfile; onSaved: (data: TAIProfile) => void };

function AboutForm({ workspaceSlug, data, onSaved }: TFormProps) {
  const { t } = useTranslation();
  const [about, setAbout] = useState(data.about);
  const { state, save, touch } = useProfileSave(workspaceSlug, onSaved);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save({ about });
      }}
      onChange={touch}
    >
      <textarea
        dir="auto"
        rows={4}
        maxLength={2000}
        value={about}
        placeholder={t("assistant.profile.about_example")}
        aria-label={t("assistant.profile.about")}
        className={AI_PROFILE_FIELD}
        onChange={(event) => setAbout(event.target.value)}
      />
      <SaveRow state={state} changed={about.trim() !== data.about} />
    </form>
  );
}

/** What a member tells the AI about themselves. */
export function AIMyProfile({ workspaceSlug }: { workspaceSlug: string }) {
  const { t } = useTranslation();
  const { data, error, mutate } = useAIProfile(workspaceSlug);

  if (error || !data?.about_available) return null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-subtle p-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-body-md-semibold text-primary">{t("assistant.profile.title")}</h3>
        <p className="text-body-xs-regular text-secondary">{t("assistant.profile.description")}</p>
      </div>
      <AboutForm
        key={workspaceSlug}
        workspaceSlug={workspaceSlug}
        data={data}
        onSaved={(next) => void mutate(next, { revalidate: false })}
      />
    </section>
  );
}
