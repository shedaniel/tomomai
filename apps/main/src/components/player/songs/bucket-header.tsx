"use client";

import { useTranslations } from "next-intl";
import { useGame, usePresentation } from "@/components/providers/game-provider";
import { formatGameRating } from "@/lib/games/presentation";

export function BucketHeader({ title, count, ratings }: {
  title: string;
  count?: string;
  ratings?: readonly number[];
}) {
  const t = useTranslations();
  const game = useGame().id;
  const { aggregation } = usePresentation().ratingRules;
  const sum = ratings?.reduce((total, rating) => total + rating, 0) ?? 0;

  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
      <h3 className="flex items-baseline gap-2 text-lg font-bold tracking-tight">
        {title}
        {count && <span className="font-mono text-xs font-medium text-muted-foreground">{count}</span>}
      </h3>
      {ratings && (
        <dl className="flex gap-4 text-xs text-muted-foreground">
          {aggregation === "sum" && (
            <div className="flex items-baseline gap-1.5">
              <dt>{t("dataContent.statistics.sum")}</dt>
              <dd className="font-mono text-sm font-semibold text-primary">{formatGameRating(game, sum, { grouped: true })}</dd>
            </div>
          )}
          <div className="flex items-baseline gap-1.5">
            <dt>{t("dataContent.statistics.average")}</dt>
            <dd className="font-mono text-sm font-semibold text-foreground">{formatGameRating(game, ratings.length > 0 ? sum / ratings.length : 0, { average: true })}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
