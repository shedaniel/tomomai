"use client";

import { useTranslations } from "next-intl";
import { useGame } from "@/components/providers/game-provider";
import { CoverImage } from "@/components/cover-image";
import { ChartMeta } from "@/components/games/chart-meta";
import { formatGameScore, formatGameRating, getGameDifficulty, getGameStatusLabels } from "@/lib/games/presentation";
import type { PercentileEntry } from "@/lib/games/maimai/percentile/types";
import { cn } from "@/lib/utils";
import { useSongDetail } from "@/components/db/songs/song-detail-provider";
import { ScoreComparison } from "./score-comparison";
import type { DisplayScore } from "./types";

export function SongGridCard({ song, percentile }: {
  song: DisplayScore & { rating?: number };
  percentile?: PercentileEntry;
}) {
  const t = useTranslations();
  const game = useGame().id;
  const difficulty = getGameDifficulty(game, song.difficultyCode);
  const statuses = getGameStatusLabels(game, song);
  const { openSongDetail } = useSongDetail();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => openSongDetail({ publicId: song.songId })}
        className="group/jacket @container block w-full min-w-0 cursor-pointer rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-[6px] focus-visible:outline-primary"
      >
        <span className={cn("relative block aspect-square overflow-hidden rounded-[10%] bg-muted shadow-sm ring-2 ring-offset-2 ring-offset-background group-hover/jacket:shadow-md", difficulty.classes.ring)}>
          <CoverImage
            coverUrl={song.cover}
            alt=""
            fill
            className="object-cover"
            loading="lazy"
            sizes="(min-width: 1200px) 220px, (min-width: 768px) 22vw, (min-width: 480px) 33vw, 50vw"
          />
          {statuses.length > 0 && (
            <span className="absolute top-2 right-2 max-w-[calc(100%-3rem)] rounded-md bg-black/80 px-1.5 py-0.5 text-right text-[10px] leading-tight font-bold text-white">
              {statuses.join(" · ")}
            </span>
          )}
          <ChartMeta
            chart={song}
            className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/55 to-transparent px-[6%] pt-7 pb-[5%] text-white"
          />
        </span>
        <span className="mt-2 block truncate text-sm font-semibold tracking-tight" title={song.songName}>
          {song.songName}
        </span>
        <span className="flex flex-wrap items-baseline justify-between gap-x-1 font-mono text-xs leading-5 tracking-tight @[10rem]:text-sm">
          <span>{formatGameScore(game, song.scoreValue)}</span>
          {song.rating != null && (
            <span className="font-bold text-primary @[10rem]:text-base">
              <span className="sr-only">{t("common.rating")} </span>
              {formatGameRating(game, song.rating)}
            </span>
          )}
        </span>
      </button>
      {percentile && <ScoreComparison song={song} percentile={percentile} className="absolute top-1 left-1 bg-background/95" />}
    </div>
  );
}
