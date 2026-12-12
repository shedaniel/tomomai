"use client";

import { Download } from "lucide-react";
import { Skeleton } from "@tomomai/ui";
import { useTranslations } from "next-intl";

export function ExportImageCardSkeleton() {
  const t = useTranslations();
  return (
    <div className="w-full mx-auto space-y-6">
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
        <Download className="size-5 text-primary" />
        {t("dataContent.tabs.exportImage")}
      </h2>
      <Skeleton className="mx-auto h-10 w-full max-w-xl rounded-full" />
      <Skeleton className="w-full aspect-[3/4] max-w-md mx-auto rounded-lg" />
    </div>
  );
}
