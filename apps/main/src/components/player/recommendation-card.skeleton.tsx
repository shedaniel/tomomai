"use client";

import { Heart } from "lucide-react";
import { Skeleton } from "@tomomai/ui";
import { useTranslations } from "next-intl";
import { useBestBucketLabels } from "./recommendation-buckets";

export function RecommendationCardSkeleton() {
  const t = useTranslations();
  const bestBuckets = useBestBucketLabels();
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Heart className="size-5 text-primary" />
            {t("dataContent.tabs.recommendations")}
          </h2>
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="mt-2 text-sm text-muted-foreground">
          {t("recommendations.description", bestBuckets)}
        </div>
        <div className="pt-4">
          <div className="grid h-10 w-full sm:max-w-xs grid-cols-2 items-center rounded-full bg-muted p-[3px] text-xs font-medium text-muted-foreground">
            <div className="flex h-full items-center justify-center rounded-full bg-background shadow-sm dark:bg-input/30">
              {t("recommendations.tabs.improve")}
            </div>
            <div className="flex items-center justify-center">
              {t("recommendations.tabs.tryNew")}
            </div>
          </div>
        </div>
      </div>
      <div className="divide-y">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-2 py-3">
            <Skeleton className="size-11 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-14" />
            </div>
            <Skeleton className="h-5 w-12" />
          </div>
        ))}
      </div>
    </div>
  );
}
