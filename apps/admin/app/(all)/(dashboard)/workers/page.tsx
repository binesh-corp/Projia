/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@makeplane/propel/components/table";
import { ConfirmDialog } from "@plane/blocks/dialog";
import useSWR from "swr";

import { toChatWorkerRows, type TChatWorkerRow } from "@/lib/chat-workers";
import { BillingEmptyState, BillingRTLFrame } from "../billing/components/billing-layout";
import { useBillingFormat } from "../billing/use-billing-format";
import { getErrorMessage } from "../billing/utils";
import { AddWorkerDialog } from "./add-worker-dialog";
import { CHAT_WORKERS_KEY, chatWorkerService } from "./shared";

const COLUMNS = ["name", "address", "status", "online", "partitions", "last_heartbeat", "actions"] as const;

export default function ChatWorkersPage() {
  const { t, formatNumber, formatDateTime } = useBillingFormat();
  // polls often enough to follow the 15 second heartbeat window
  const { data, error, isLoading, mutate } = useSWR(CHAT_WORKERS_KEY, () => chatWorkerService.list(), {
    refreshInterval: 5000,
  });
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<TChatWorkerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await mutate();
    } catch (failure) {
      setMessage(getErrorMessage(failure, t("chat_workers.save_failed")));
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  const rows = toChatWorkerRows(data ?? []);

  return (
    <BillingRTLFrame
      title={t("chat_workers.title")}
      description={t("menu.chat_workers_hint")}
      actions={
        <Button
          variant="primary"
          stretch="auto"
          size="md"
          label={t("chat_workers.add")}
          onClick={() => setAdding(true)}
        />
      }
    >
      {message && <p className="text-body-xs-regular text-danger-primary">{message}</p>}
      {error && !data ? (
        <BillingEmptyState message={getErrorMessage(error, t("chat_workers.load_failed"))} />
      ) : isLoading ? (
        <BillingEmptyState message={t("chat_workers.loading")} />
      ) : !rows.length ? (
        <BillingEmptyState message={t("chat_workers.empty")} />
      ) : (
        <Table variant="table">
          <TableHeader>
            <TableRow>
              {COLUMNS.map((column) => (
                <TableHead key={column} label={t(`chat_workers.column.${column}`)} pinned="none" />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell pinned="none" padding="cell">
                  {row.name}
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  <bdi dir="ltr">{row.address}</bdi>
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  <Badge size="xs" variant={row.statusVariant} label={t(`chat_workers.status.${row.status}`)} />
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  <Badge
                    size="xs"
                    variant={row.online ? "success" : "warning"}
                    label={t(row.online ? "chat_workers.online" : "chat_workers.offline")}
                  />
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  {formatNumber(row.partitionCount)}
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  {formatDateTime(row.lastHeartbeatAt)}
                </TableCell>
                <TableCell pinned="none" padding="cell">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      stretch="auto"
                      size="sm"
                      label={t(row.nextStatus === "active" ? "chat_workers.enable" : "chat_workers.disable")}
                      disabled={busy}
                      onClick={() => run(() => chatWorkerService.setStatus(row.id, row.nextStatus))}
                    />
                    <Button
                      variant="danger-outline"
                      stretch="auto"
                      size="sm"
                      label={t("chat_workers.delete")}
                      disabled={busy}
                      onClick={() => setDeleting(row)}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <AddWorkerDialog isOpen={adding} onClose={() => setAdding(false)} onAdded={() => mutate()} />
      <ConfirmDialog
        isOpen={deleting !== null}
        handleClose={() => setDeleting(null)}
        handleSubmit={async () => {
          if (deleting) await run(() => chatWorkerService.remove(deleting.id));
        }}
        isSubmitting={busy}
        title={t("chat_workers.delete_title")}
        content={t("chat_workers.delete_body", { name: deleting?.name ?? "" })}
        primaryButtonText={{ default: t("chat_workers.delete_confirm"), loading: t("chat_workers.delete_confirm") }}
        secondaryButtonText={t("common.cancel")}
      />
    </BillingRTLFrame>
  );
}
