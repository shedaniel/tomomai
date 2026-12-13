"use client";

import { ReactNode, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Expand } from "@/components/animate-ui/primitives/effects/expand";
import { cn } from "@/lib/utils";

interface ExpandableListProps<T> {
  items: T[];
  collapsedCount: number;
  renderItem: (item: T, index: number) => ReactNode;
  emptyState?: ReactNode;
}

export function ExpandableList<T>({
  items,
  collapsedCount,
  renderItem,
  emptyState,
}: ExpandableListProps<T>) {
  const t = useTranslations("db.stats");
  const [expanded, setExpanded] = useState(false);
  const canExpand = items.length > collapsedCount;

  if (items.length === 0) return <>{emptyState}</>;

  return (
    <>
      <div className="divide-y divide-border/70">
        {items.slice(0, collapsedCount).map(renderItem)}
      </div>
      <Expand open={canExpand && expanded}>
        <div className="divide-y divide-border/70 border-t border-border/70">
          {items.slice(collapsedCount).map((item, i) => renderItem(item, collapsedCount + i))}
        </div>
      </Expand>
      {canExpand && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center justify-center gap-1.5 mt-2 w-full rounded-full p-2.5 text-sm font-semibold text-primary hover:bg-primary/10"
        >
          <span>
            {expanded
              ? t("showLess")
              : t("showAll", { count: items.length })}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200",
              expanded && "rotate-180"
            )}
          />
        </button>
      )}
    </>
  );
}
