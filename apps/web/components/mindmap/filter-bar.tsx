/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Avatar } from "@makeplane/propel/components/avatar";
import { useTranslation } from "@plane/i18n";
import { getFileURL } from "@plane/utils";
import { useMember } from "@/hooks/store/use-member";
import { NODE_FILTERS } from "./filters";
import type { TNodeFilter } from "./filters";

type Props = {
  filter: TNodeFilter;
  /** People who appear on at least one node. */
  people: string[];
  direction: "ltr" | "rtl";
  onChange: (filter: TNodeFilter) => void;
};

/** Floating filters at the top of the canvas. */
export const MindmapFilterBar = observer(function MindmapFilterBar({ filter, people, direction, onChange }: Props) {
  const { t } = useTranslation();
  const { getUserDetails } = useMember();
  const togglePerson = (id: string) =>
    onChange({
      ...filter,
      people: filter.people.includes(id) ? filter.people.filter((p) => p !== id) : [...filter.people, id],
    });

  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3" dir={direction}>
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-subtle bg-surface-1 p-1 shadow-raised-100">
        {NODE_FILTERS.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={filter.kind === kind}
            onClick={() => onChange({ ...filter, kind })}
            className={`rounded-lg px-2 py-1 text-12 transition-colors ${
              filter.kind === kind ? "bg-accent-primary text-on-color" : "text-secondary hover:bg-layer-1-hover"
            }`}
          >
            {t(`mindmap.filter.${kind}`)}
          </button>
        ))}
        {people.length > 0 && <span className="mx-1 h-5 w-px bg-layer-1" />}
        {people.map((id) => {
          const user = getUserDetails(id);
          if (!user) return null;
          const active = filter.people.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              aria-label={user.display_name}
              title={user.display_name}
              onClick={() => togglePerson(id)}
              className={`rounded-full p-0.5 ${active ? "ring-2 ring-accent-strong" : "opacity-70 hover:opacity-100"}`}
            >
              <Avatar alt={user.display_name} src={getFileURL(user.avatar_url ?? "")} />
            </button>
          );
        })}
      </div>
    </div>
  );
});
