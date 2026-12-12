"use client";

import { useTranslations } from "next-intl";
import { ExpandableList } from "./expandable-list";

interface TitleRankingTableProps {
  data: { title: string; percentage: number }[];
  collapsedCount?: number;
}

export function TitleRankingTable({ data, collapsedCount = 5 }: TitleRankingTableProps) {
  const t = useTranslations("db.stats");
  const dataContent = useTranslations("dataContent");

  return (
    <div className="@container min-w-0">
      <div className="border-b">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 py-2 text-xs font-medium text-muted-foreground @md:gap-4">
          <div className="w-8 text-center">{t("table.rank")}</div>
          <div>{t("table.title")}</div>
          <div className="text-right">{t("table.percentage")}</div>
        </div>
      </div>
      <ExpandableList
        items={data}
        collapsedCount={collapsedCount}
        emptyState={
          <div className="p-8 text-center text-muted-foreground">
            {dataContent("noDataAvailable")}
          </div>
        }
        renderItem={(item, index) => (
          <div
            key={item.title}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-3 @md:gap-4"
          >
            <div className="w-8 text-center font-mono text-xs text-muted-foreground">
              {String(index + 1).padStart(2, "0")}
            </div>
            <div className="truncate text-sm font-semibold">{item.title}</div>
            <div className="text-right text-sm font-bold tabular-nums text-primary">
              {(item.percentage * 100).toFixed(2)}%
            </div>
          </div>
        )}
      />
    </div>
  );
}
