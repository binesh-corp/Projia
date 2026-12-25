/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { useTranslation } from "@plane/i18n";
// hooks
import { useUser } from "@/hooks/store/user";
import { usePushNotifications } from "@/hooks/use-push-notifications";
// lib
import { canInstall, install, subscribeToInstall } from "@/lib/pwa/install";
import { getMobilePlatform, isInstalledApp } from "@/lib/pwa/platform";
import { syncPush } from "@/lib/pwa/push";
import { isSnoozed, snooze, type TSnoozable } from "@/lib/pwa/snooze";

type TCardProps = {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void; isBusy?: boolean };
  onLater: () => void;
};

function Card(props: TCardProps) {
  const { title, description, action, onLater } = props;
  const { t } = useTranslation();

  return (
    <section
      aria-label={title}
      className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md flex-col gap-3 rounded-lg border border-subtle bg-surface-1 p-4 shadow-raised-200"
    >
      <div className="flex items-center gap-3">
        <img src="/icons/apple-touch-icon.png" alt="" className="size-10 shrink-0 rounded-md" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-body-sm-medium text-primary">{title}</h2>
          <p className="text-caption-md-regular text-secondary">{description}</p>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="lg" stretch="auto" label={t("pwa.later")} onClick={onLater} />
        {action && (
          <Button
            variant="primary"
            size="lg"
            stretch="auto"
            label={action.label}
            onClick={action.onClick}
            disabled={action.isBusy}
          />
        )}
      </div>
    </section>
  );
}

/** On a phone: asks to install Projia, and once it is installed, to turn notifications on. */
export const MobileAppCard = observer(function MobileAppCard() {
  const { t } = useTranslation();
  const { data: user } = useUser();
  const [closed, setClosed] = useState<TSnoozable[]>([]);
  const hasInstallOffer = useSyncExternalStore(subscribeToInstall, canInstall, () => false);
  const push = usePushNotifications(user?.id);

  useEffect(() => {
    if (user?.id) syncPush(user.id).catch(() => undefined);
  }, [user?.id]);

  const platform = getMobilePlatform();
  if (!platform || !user) return null;

  const close = (card: TSnoozable) => {
    snooze(card);
    setClosed((cards) => [...cards, card]);
  };
  const isAway = (card: TSnoozable) => closed.includes(card) || isSnoozed(card);

  if (!isInstalledApp()) {
    // Android browsers make the offer themselves, and only when Projia is not installed yet.
    if (isAway("install") || (platform === "android" && !hasInstallOffer)) return null;
    const handleInstall = async () => {
      const accepted = await install().catch(() => false);
      if (!accepted) close("install");
    };
    return (
      <Card
        title={t("pwa.install_title")}
        description={t(platform === "ios" ? "pwa.install_ios_steps" : "pwa.install_description")}
        action={platform === "android" ? { label: t("pwa.install"), onClick: () => void handleInstall() } : undefined}
        onLater={() => close("install")}
      />
    );
  }

  if (push.status !== "ready" || push.isOn !== false || isAway("push")) return null;
  return (
    <Card
      title={t("pwa.push_card_title")}
      description={t("pwa.push_description")}
      action={{ label: t("pwa.push_turn_on"), onClick: () => void push.change(true), isBusy: push.isBusy }}
      onLater={() => close("push")}
    />
  );
});
