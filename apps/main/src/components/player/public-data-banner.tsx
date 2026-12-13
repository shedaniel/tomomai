"use client";

import { useGame } from "@/components/providers/game-provider";
import { formatGameRating } from "@/lib/games/presentation";
import { RegionSwitcherClient } from "@/components/region-switcher";
import { Badge } from "@tomomai/ui";
import { getVersion } from "@/lib/games/versions";
import type { Region } from "@/lib/games/ids";
import { useFormatter, useTranslations } from "next-intl";

interface PublicDataBannerProps {
  region: Region;
  snapshotData: {
    fetchedAt: Date;
    displayName: string;
    rating: number;
    gameVersion: number;
  } | null;
  profileUsername: string;
}

export function PublicDataBanner({
  region,
  snapshotData,
  profileUsername,
}: PublicDataBannerProps) {
  const t = useTranslations();
  const game = useGame().id;

  const format = useFormatter();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="max-w-full break-words text-lg font-bold tracking-tight">{snapshotData?.displayName ?? profileUsername}</h1>
          {snapshotData && (
            <>
              <span className="font-semibold text-primary tabular-nums">
                {formatGameRating(game, snapshotData.rating)} {t("common.rating")}
              </span>
              <Badge variant="secondary" className="rounded-full font-medium">
                {getVersion(game, snapshotData.gameVersion)?.shortName ?? snapshotData.gameVersion}
              </Badge>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="break-all">@{profileUsername}</span>
          {snapshotData ? (
            <time dateTime={snapshotData.fetchedAt.toISOString()}>
              {t("dataBanner.dataSnapshot")} {format.dateTime(snapshotData.fetchedAt, { dateStyle: "medium", timeStyle: "short" })}
            </time>
          ) : <span>{t("dataBanner.noDataAvailable")}</span>}
        </div>
      </div>
      <div className="shrink-0">
        <RegionSwitcherClient value={region} username={profileUsername} />
      </div>
    </div>
  );
}
