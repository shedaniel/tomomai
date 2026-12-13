"use client";

import { useTranslations } from "next-intl";
import { useSongDetail } from "@/components/db/songs/song-detail-provider";
import { useGame } from "@/components/providers/game-provider";
import { ChartMeta } from "@/components/games/chart-meta";
import { CoverImage } from "@/components/cover-image";
import { formatGameScore, formatGameRating, getGameDifficulty, getGameStatusLabels, getGrade } from "@/lib/games/presentation";
import type { PercentileEntry } from "@/lib/games/maimai/percentile/types";
import { cn } from "@/lib/utils";
import { ScoreComparison } from "./score-comparison";
import type { RatedScore } from "./types";

export function SongRow({ song, index, percentile }: {
  song: RatedScore;
  index: number;
  percentile?: PercentileEntry;
}) {
  const t = useTranslations();
  const game = useGame().id;
  const { openSongDetail } = useSongDetail();
  const difficulty = getGameDifficulty(game, song.difficultyCode);

  return (
    <div className="flex items-center">
      <button
        type="button"
        onClick={() => openSongDetail({ publicId: song.songId })}
        className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl px-2 py-2.5 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary @sm:gap-4"
      >
        <span aria-hidden className="hidden w-6 shrink-0 text-center font-mono text-xs text-muted-foreground @sm:block">
          {String(index + 1).padStart(2, "0")}
        </span>
        <CoverImage
          coverUrl={song.cover}
          alt=""
          className={cn("me-1 size-11 shrink-0 rounded-md object-cover ring-2 ring-offset-2 ring-offset-background @4xl:size-12", difficulty.classes.ring)}
          width={48}
          height={48}
          loading="lazy"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold tracking-tight group-hover:text-primary @4xl:text-base" title={song.songName}>{song.songName}</span>
          <ChartMeta chart={song} artist={song.artist} className="mt-0.5" />
        </span>
        <span className="max-w-24 shrink-0 text-right @sm:max-w-36 @2xl:w-32">
          <span className="block text-xs font-semibold tracking-tight tabular-nums @sm:text-sm @4xl:text-base">{formatGameScore(game, song.scoreValue)}</span>
          <span className="block text-[10px] font-medium text-muted-foreground @sm:text-xs">
            {[getGrade(game, song.scoreValue), ...getGameStatusLabels(game, song)].join(" · ")}
          </span>
        </span>
        <span className="min-w-[4ch] text-right font-bold tracking-tight text-primary tabular-nums @sm:min-w-[5ch] @sm:text-lg">
          <span className="sr-only">{t("common.rating")} </span>
          {formatGameRating(game, song.rating)}
        </span>
      </button>
      {percentile && <ScoreComparison song={song} percentile={percentile} />}
    </div>
  );
}
