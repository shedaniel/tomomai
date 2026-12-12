"use client";

import { Clock } from "lucide-react";
import { Skeleton } from "@tomomai/ui";
import { useTranslations } from "next-intl";

export function RecentSongsCardSkeleton() {
  const t = useTranslations("recentPlays");
  return (
    <div className="@container space-y-5" aria-busy="true">
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
        <Clock className="size-5 text-primary" />
        {t("title")}
      </h2>
      <div className="flex gap-2 overflow-hidden" aria-hidden>
        {[0, 1, 2, 3].map(index => <Skeleton key={index} className="h-8 w-24 shrink-0 rounded-full" />)}
      </div>
      <div className="space-y-1.5" aria-hidden>
        <Skeleton className="h-6 w-52" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="space-y-3" aria-hidden>
        {[0, 1].map(credit => (
          <div key={credit} className="rounded-lg bg-muted/35 p-3">
            <Skeleton className="mb-3 h-4 w-36" />
            {[0, 1, 2].map(track => (
              <div key={track} className="flex items-center gap-3 py-2">
                <Skeleton className="size-11 shrink-0 rounded-md @sm:size-14" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-5 w-20" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
