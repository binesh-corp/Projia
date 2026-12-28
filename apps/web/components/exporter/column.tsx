/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import { Avatar } from "@makeplane/propel/components/avatar";
import { Badge } from "@makeplane/propel/components/badge";
import { AnchorButton } from "@makeplane/propel/components/anchor-button";
import { Icon } from "@makeplane/propel/components/icon";
import { DownloadOutline } from "@makeplane/propel/icons";
import type { IExportData } from "@plane/types";
import { getDate, getFileURL, renderFormattedDate } from "@plane/utils";
import { useUserProfile } from "@/hooks/store/user";

type RowData = IExportData;
const checkExpiry = (inputDateString: string) => {
  const currentDate = new Date();
  const expiryDate = getDate(inputDateString);
  if (!expiryDate) return false;
  expiryDate.setDate(expiryDate.getDate() + 7);
  return expiryDate > currentDate;
};
export const useExportColumns = () => {
  // Called from an `observer` component, so reading the profile here re-renders the table when
  // the async profile load lands.
  const { calendarSystem } = useUserProfile();
  const { t } = useTranslation();
  const columns = [
    {
      key: "Exported By",
      content: t("ui.project.export.exported_by"),
      tdRender: (rowData: RowData) => {
        const { avatar_url, display_name, email } = rowData.initiated_by_detail;
        return (
          <div className="flex items-center gap-x-2">
            <Avatar
              size="2xs"
              src={avatar_url && avatar_url.trim() !== "" ? getFileURL(avatar_url) : undefined}
              alt={display_name || email}
              fallback={<span className="capitalize">{(email ?? display_name ?? "?")[0]}</span>}
            />
            <div>{display_name}</div>
          </div>
        );
      },
    },
    {
      key: "Exported On",
      content: t("ui.project.export.exported_on"),
      tdRender: (rowData: RowData) => <span>{renderFormattedDate(rowData.created_at, undefined, calendarSystem)}</span>,
    },

    {
      key: "Exported projects",
      content: t("ui.project.export.exported_projects"),
      tdRender: (rowData: RowData) => (
        <div className="text-body-xs-regular">
          {t("ui.project.export.project_count", { count: rowData.project.length })}
        </div>
      ),
    },
    {
      key: "Format",
      content: t("ui.project.export.format"),
      tdRender: (rowData: RowData) => (
        <span className="text-body-xs-regular">
          {rowData.provider === "csv"
            ? "CSV"
            : rowData.provider === "xlsx"
              ? "Excel"
              : rowData.provider === "json"
                ? "JSON"
                : ""}
        </span>
      ),
    },
    {
      key: "Status",
      content: t("ui.project.export.status_label"),
      tdRender: (rowData: RowData) => (
        <Badge
          size="sm"
          variant={
            rowData.status === "completed"
              ? "success"
              : rowData.status === "processing"
                ? "warning"
                : rowData.status === "failed"
                  ? "danger"
                  : rowData.status === "expired"
                    ? "orange"
                    : "neutral"
          }
          render={<span className="capitalize" />}
          label={t(`ui.project.export.status.${rowData.status}`)}
        />
      ),
    },
    {
      key: "Download",
      content: t("ui.project.export.download"),
      tdRender: (rowData: RowData) =>
        checkExpiry(rowData.created_at) ? (
          <>
            {rowData.status == "completed" ? (
              <div className="flex flex-col">
                <AnchorButton
                  variant="primary"
                  size="md"
                  target="_blank"
                  href={rowData?.url}
                  rel="noopener noreferrer"
                  icon={<Icon icon={DownloadOutline} />}
                  label={t("ui.project.export.download")}
                />
              </div>
            ) : (
              "-"
            )}
          </>
        ) : (
          <div className="text-caption-sm-regular text-danger-primary">Expired</div>
        ),
    },
  ];
  return columns;
};
