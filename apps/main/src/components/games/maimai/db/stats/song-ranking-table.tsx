"use client";

import { useTranslations } from "next-intl";
import { difficultyToCode } from "@/lib/games/maimai/codes";
import type { Difficulty } from "@/lib/games/maimai/types";
import { getGameDifficulty } from "@/lib/games/presentation";
import { cn } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { ExpandableList } from "./expandable-list";

interface SongRankingTableProps {
  data: {
    songName: string;
    type: "std" | "dx";
    difficulty: Difficulty;
    cover: string;
    artist: string;
    percentage: number;
    averageAchievement: number;
  }[];
  collapsedCount?: number;
}

export function SongRankingTable({ data, collapsedCount = 5 }: SongRankingTableProps) {
  const t = useTranslations("db.stats");
  const dataContent = useTranslations("dataContent");

  return (
    <div className="@container min-w-0">
      <div className="border-b">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 py-2 text-xs font-medium text-muted-foreground @md:gap-4">
          <div className="w-8 text-center">{t("table.rank")}</div>
          <div>{t("table.song")}</div>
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
            key={`${item.songName}-${item.type}-${item.difficulty}`}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-3 @md:gap-4"
          >
            <div className="w-8 text-center font-mono text-xs text-muted-foreground">
              {String(index + 1).padStart(2, "0")}
            </div>

            <div className="flex min-w-0 items-center gap-3">
              <CoverImage
                coverUrl={item.cover}
                alt=""
                width={40}
                height={40}
                loading="lazy"
                className={cn(
                  "size-10 shrink-0 rounded-md object-cover ring-2 ring-offset-2 ring-offset-background",
                  getGameDifficulty("maimai", difficultyToCode(item.difficulty)).classes.ring,
                )}
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold" title={item.songName}>{item.songName}</div>
                <div className="truncate text-xs text-muted-foreground">
                  <span className="sr-only">{item.difficulty} </span>
                  {item.type.toUpperCase()} · {item.artist}
                </div>
              </div>
            </div>

            <div className="text-right text-sm font-bold tabular-nums text-primary">
              <div>{(item.percentage * 100).toFixed(2)}%</div>
              <div className="text-[11px] font-normal text-muted-foreground">
                {dataContent("statistics.average")} {(item.averageAchievement / 10000).toFixed(4)}%
              </div>
            </div>
          </div>
        )}
      />
    </div>
  );
}
