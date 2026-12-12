"use client";

import { ChartColumn } from "lucide-react";
import { useTranslations } from "next-intl";
import { ResponsiveDialog, ResponsiveDialogContent, ResponsiveDialogTitle, ResponsiveDialogTrigger } from "@tomomai/ui";
import { PercentileDistribution } from "@/components/games/maimai/percentile-distribution";
import type { PercentileEntry } from "@/lib/games/maimai/percentile/types";
import { cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc-client";

type ComparisonSong = { songId: string; songName: string; scoreValue?: number };

function LoadComparison({ song, userRating }: { song: ComparisonSong; userRating: number }) {
  const t = useTranslations();
  const { data, isPending } = trpc.maimai.getChartPercentiles.useQuery({
    songs: [{ publicSongId: song.songId, achievement: song.scoreValue ?? 0 }],
    userRating,
  }, { staleTime: 5 * 60 * 1000 });
  const entry = data?.percentiles[song.songId];
  if (!entry) {
    return <p role="status" className="py-6 text-center text-sm text-muted-foreground">{t(isPending ? "common.loading" : "scoreComparison.unavailable")}</p>;
  }
  return <PercentileDistribution data={{ ...entry, userAchievement: song.scoreValue ?? null }} withSeparator={false} />;
}

type ScoreComparisonProps = { song: ComparisonSong; className?: string } & (
  | { percentile: PercentileEntry; userRating?: never }
  | { percentile?: never; userRating: number }
);

export function ScoreComparison({ song, percentile, userRating, className }: ScoreComparisonProps) {
  const t = useTranslations("scoreComparison");

  return (
    <ResponsiveDialog>
      <ResponsiveDialogTrigger asChild>
        <button
          type="button"
          title={t("title")}
          aria-label={`${t("title")} · ${song.songName}`}
          className={cn("grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary", className)}
        >
          <ChartColumn aria-hidden className="size-4" />
        </button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogTitle>{song.songName}</ResponsiveDialogTitle>
        {percentile ? (
          <PercentileDistribution data={{ ...percentile, userAchievement: song.scoreValue ?? null }} withSeparator={false} />
        ) : (
          <LoadComparison song={song} userRating={userRating} />
        )}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
