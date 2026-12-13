"use client";

import { motion, useReducedMotion } from "motion/react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { CoverImage } from "@/components/cover-image";
import { SongLevels, useJacketRing } from "./song-levels";
import { ChartTypeBadge } from "@/components/games/chart-type-badge";
import { UniqueSong } from "./types";
import { useGame } from "@/components/providers/game-provider";
import { codeOf } from "@/lib/games/codes";

interface SongRowProps {
  song: UniqueSong;
  index: number;
  isSelected: boolean;
  onSelect: (song: UniqueSong) => void;
  /** Skip the entrance animation on first mount (set by the list). */
  disableInitialAnimation?: boolean;
}

export function SongRow({ song, index, isSelected, onSelect, disableInitialAnimation }: SongRowProps) {
  const game = useGame().id;
  const href = `/db/songs/${encodeURIComponent(song.slug)}`;
  const reducedMotion = useReducedMotion();
  const singleDiff = song.difficulties.length === 1 ? song.difficulties[0] : null;
  const typeCode = codeOf(game, "chartType", song.type);
  const ring = useJacketRing(typeCode, singleDiff);

  const handleClick = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    onSelect(song);
  };

  return (
    <motion.div
      className="min-w-0"
      initial={disableInitialAnimation || reducedMotion ? false : { opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index * 0.008, 0.15),
        ease: [0.4, 0, 0.2, 1]
      }}
      layoutId={`song-row-${song.slug}${singleDiff ? `-${singleDiff.difficulty}` : ''}`}
    >
      <Link
        href={href}
        prefetch={false}
        onClick={handleClick}
        aria-current={isSelected ? "page" : undefined}
        className={cn(
          "group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-primary lg:gap-4",
          isSelected && "bg-primary/10 hover:bg-primary/10"
        )}
      >
        <span aria-hidden className="hidden w-8 shrink-0 text-center font-mono text-xs text-muted-foreground lg:block">{String(index + 1).padStart(2, "0")}</span>
        <CoverImage
          coverUrl={song.cover}
          alt=""
          className={cn("size-14 shrink-0 rounded-md object-cover ring-2 ring-offset-2 ring-offset-background", ring)}
          width={64}
          height={64}
          loading="lazy"
        />
        <div className="grid min-w-0 flex-1 items-center gap-y-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-semibold tracking-tight group-hover:text-primary" title={song.songName}>{song.songName}</h2>
              <ChartTypeBadge typeCode={typeCode} variant="label" />
            </div>
            <p className="truncate text-sm text-muted-foreground" title={song.artist}>{song.artist}</p>
          </div>
          <SongLevels charts={song.difficulties} className="gap-2 xl:gap-3 lg:text-sm [&>span]:min-w-6 xl:[&>span]:min-w-9" />
        </div>
      </Link>
    </motion.div>
  );
}
