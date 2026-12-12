"use client";

import type { RecentPlay } from "@/lib/trpc-types";
import { formatGameScore, getGameDifficulty, getGameStatusLabels, getGrade } from "@/lib/games/presentation";
import { ratingChange } from "./play-sessions";
import { hasPlaylog } from "@/lib/games/recent-details";
import { useGame } from "@/components/providers/game-provider";
import { cn } from "@/lib/utils";
import { ChevronDown, CloudOff } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId } from "react";
import { Expand } from "@/components/animate-ui/primitives/effects/expand";
import { CoverImage } from "@/components/cover-image";
import { ChartMeta } from "@/components/games/chart-meta";
import { RecentPlaylog } from "@/components/games/registry";
import { ExpandedSongDetails } from "@/components/player/expanded-song-details";

interface RecentPlayRowProps {
  play: RecentPlay;
  onToggleExpand: (id: string) => void;
  isExpanded: boolean;
}

export function RecentPlayRow({ play, onToggleExpand, isExpanded }: RecentPlayRowProps) {
  const game = useGame().id;
  const t = useTranslations("recentPlays");
  const format = useFormatter();
  const panelId = useId();
  const { details } = play;
  const isFetched = hasPlaylog(details);
  const playDate = new Date(play.playedAt);
  const difficulty = getGameDifficulty(game, play.difficultyCode);
  const statusLabels = getGameStatusLabels(game, play);
  const gain = ratingChange(play);
  const track = String(play.track).padStart(2, "0");
  const hint = t(isExpanded ? "clickToCollapse" : "clickToExpand");

  const id = play.recentSongId.toString();

  return (
    <div>
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? panelId : undefined}
        onClick={() => onToggleExpand(id)}
        className="group flex w-full cursor-pointer items-center gap-2 rounded-lg py-3 pl-1.5 pr-1 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-primary active:bg-primary/10 aria-expanded:bg-primary/10 @sm:gap-4 @sm:pr-2"
      >
        <span className="hidden font-mono text-xs text-muted-foreground @sm:block">{track}</span>
        <CoverImage coverUrl={play.cover} alt="" className={cn("mr-0.5 size-10 shrink-0 rounded-[22%] @[20rem]:size-11 object-cover ring-2 ring-offset-2 ring-offset-background @sm:size-14", difficulty.classes.ring)} width={56} height={56} loading="lazy" />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm leading-snug font-semibold tracking-tight [overflow-wrap:anywhere] group-hover:text-primary @4xl:text-base" title={play.songName}>
            {play.songName}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-muted-foreground">
            <ChartMeta chart={play} artist={play.artist} />
            {!isFetched && (
              <span className="shrink-0" title={t("notFetched")}>
                <CloudOff className="size-3.5" />
                <span className="sr-only">{t("notFetched")}</span>
              </span>
            )}
          </span>
        </span>
        <span className="flex w-[4.75rem] shrink-0 flex-col items-end text-right @[20rem]:w-[5.5rem] @sm:w-40">
          <time dateTime={playDate.toISOString()} className="text-[11px] tabular-nums text-muted-foreground">
            <span className="mr-1 @sm:hidden">#{track}</span>
            {format.dateTime(playDate, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
          </time>
          <span className="text-[13px] font-bold tracking-tight tabular-nums @[20rem]:text-sm @sm:text-base">{formatGameScore(game, play.scoreValue)}</span>
          <span className="flex flex-wrap items-center justify-end gap-x-1 text-[11px] font-medium text-muted-foreground @sm:text-xs">
            <span className="font-bold text-primary">{getGrade(game, play.scoreValue)}</span>
            {statusLabels.map(label => <span key={label}>{label}</span>)}
            {!!gain && <span className={cn("font-bold tabular-nums", gain > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
              {gain > 0 ? "↑" : "↓"} {format.number(Math.abs(gain))}
            </span>}
          </span>
        </span>
        <span className="sr-only">{hint}</span>
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground/[.07] text-foreground/80 group-hover:bg-primary/15 group-hover:text-primary group-aria-expanded:bg-primary/15 group-aria-expanded:text-primary @sm:size-7">
          <ChevronDown className="size-4 motion-safe:transition-transform group-aria-expanded:rotate-180" />
        </span>
      </button>
      <Expand id={panelId} open={isExpanded}>
        <div className="py-4">
          <h4 className="font-semibold [overflow-wrap:anywhere]">
            <span className="mr-2 font-mono text-primary">{track}</span>
            {play.songName}
          </h4>
          <p className="mb-4 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {[play.artist, play.genre].filter(Boolean).join(" · ")}
          </p>
          {isFetched ? <RecentPlaylog details={details} play={play} /> : <PlaylogNotFetched />}
          <ExpandedSongDetails publicId={play.songId} />
        </div>
      </Expand>
    </div>
  );
}

function PlaylogNotFetched() {
  const t = useTranslations('recentPlays');
  return (
    <div className="px-4 rounded-md bg-muted/50 text-center">
      <div className="h-6" />
      <CloudOff className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">
        {t('detailsNotFetched')}
      </p>
      <div className="h-6" />
    </div>
  );
}
