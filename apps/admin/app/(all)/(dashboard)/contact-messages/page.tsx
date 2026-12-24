/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import useSWR from "swr";
import { INSTANCE_CONTACT_MESSAGES, InstanceService } from "@plane/services";
import type { TContactMessage } from "@plane/types";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Pagination } from "@makeplane/propel/components/pagination";
import type { TAdminMessageKey } from "@/i18n/admin-messages";

import { BillingEmptyState, BillingRTLFrame, BillingSection } from "../billing/components/billing-layout";
import { useBillingFormat } from "../billing/use-billing-format";
import { getErrorMessage, pageToCursor } from "../billing/utils";

const instanceService = new InstanceService();
const PER_PAGE = 20;

type TFilter = "new" | "handled" | "all";

const FILTERS: { value: TFilter; labelKey: TAdminMessageKey }[] = [
  { value: "new", labelKey: "contact.filter.new" },
  { value: "handled", labelKey: "contact.filter.handled" },
  { value: "all", labelKey: "contact.filter.all" },
];

type TRowProps = {
  row: TContactMessage;
  busy: boolean;
  onHandled: (isHandled: boolean) => void;
  onDelete: () => void;
};

function MessageRow({ row, busy, onHandled, onDelete }: TRowProps) {
  const { t, formatDateTime } = useBillingFormat();
  const [confirming, setConfirming] = useState(false);

  return (
    <li className="rounded-custom flex flex-col gap-2 border border-subtle p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <bdi className="text-body-sm-semibold text-primary">{row.name}</bdi>
        <Badge
          size="xs"
          variant={row.is_handled ? "neutral" : "info"}
          label={t(row.is_handled ? "contact.filter.handled" : "contact.filter.new")}
        />
        <span className="text-11 text-tertiary">{formatDateTime(row.created_at)}</span>
        {row.language && <span className="text-11 text-tertiary uppercase">{row.language}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-13">
        <a className="text-accent-primary hover:underline" href={`tel:${row.phone}`} dir="ltr">
          {row.phone}
        </a>
        {row.email && (
          <a className="break-all text-accent-primary hover:underline" href={`mailto:${row.email}`} dir="ltr">
            {row.email}
          </a>
        )}
      </div>
      {row.message && (
        <p className="text-13 break-words whitespace-pre-wrap text-secondary" dir="auto">
          {row.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          stretch="auto"
          disabled={busy}
          label={t(row.is_handled ? "contact.reopen" : "contact.mark_handled")}
          onClick={() => onHandled(!row.is_handled)}
        />
        <Button
          variant="danger-outline"
          size="sm"
          stretch="auto"
          disabled={busy}
          label={t(confirming ? "contact.delete_confirm" : "contact.delete")}
          onClick={() => (confirming ? onDelete() : setConfirming(true))}
        />
      </div>
    </li>
  );
}

export default function ContactMessagesPage() {
  const { t, formatNumber, paginationLabels } = useBillingFormat();
  const [filter, setFilter] = useState<TFilter>("new");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const params = {
    cursor: pageToCursor(page, PER_PAGE),
    per_page: PER_PAGE,
    is_handled: filter === "all" ? undefined : filter === "handled",
  };
  const { data, error, isLoading, mutate } = useSWR(INSTANCE_CONTACT_MESSAGES(params), () =>
    instanceService.contactMessages(params)
  );
  const rows = data?.results ?? [];

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusyId(id);
    setActionError(null);
    try {
      await action();
      // the last row of a page took the page with it
      if (rows.length === 1 && page > 1 && filter !== "all") setPage(page - 1);
      else await mutate();
    } catch (err) {
      setActionError(getErrorMessage(err, t("contact.save_failed")));
    } finally {
      setBusyId(null);
    }
  };

  const list = () => {
    if (isLoading) return <BillingEmptyState message={t("contact.loading")} />;
    if (error) return <BillingEmptyState message={getErrorMessage(error, t("contact.load_failed"))} />;
    if (rows.length === 0)
      return <BillingEmptyState message={t(filter === "new" ? "contact.empty_new" : "contact.empty")} />;
    return (
      <BillingSection title={t("contact.count", { total: formatNumber(data?.total_results) })}>
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <MessageRow
              key={row.id}
              row={row}
              busy={busyId === row.id}
              onHandled={(isHandled) =>
                run(row.id, () => instanceService.updateContactMessage(row.id, { is_handled: isHandled }))
              }
              onDelete={() => run(row.id, () => instanceService.deleteContactMessage(row.id))}
            />
          ))}
        </ul>
        <Pagination
          page={page}
          pageCount={Math.max(1, data?.total_pages ?? 1)}
          onPageChange={setPage}
          labels={paginationLabels}
        />
      </BillingSection>
    );
  };

  return (
    <BillingRTLFrame title={t("contact.title")} description={t("contact.description")}>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("contact.filter.aria")}>
        {FILTERS.map((option) => (
          <Button
            key={option.value}
            variant={filter === option.value ? "primary" : "secondary"}
            size="sm"
            stretch="auto"
            aria-pressed={filter === option.value}
            label={t(option.labelKey)}
            onClick={() => {
              setFilter(option.value);
              setPage(1);
            }}
          />
        ))}
      </div>
      {actionError && (
        <p role="alert" className="text-13 text-danger-primary">
          {actionError}
        </p>
      )}
      {list()}
    </BillingRTLFrame>
  );
}
