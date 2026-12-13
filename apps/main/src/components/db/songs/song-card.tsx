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

interface SongCardProps {
  song: UniqueSong;
  index: number;
  isSelected: boolean;
  onSelect: (song: UniqueSong) => void;
  /** Skip the entrance animation on first mount (set by the list). */
  disableInitialAnimation?: boolean;
}

export function SongCard({ song, index, isSelected, onSelect, disableInitialAnimation }: SongCardProps) {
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
      initial={disableInitialAnimation || reducedMotion ? false : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.4,
        delay: Math.min(index * 0.015, 0.25),
        ease: [0.4, 0, 0.2, 1]
      }}
      layoutId={`song-card-${song.slug}${singleDiff ? `-${singleDiff.difficulty}` : ''}`}
    >
      <Link
        href={href}
        prefetch={false}
        onClick={handleClick}
        aria-current={isSelected ? "page" : undefined}
        className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      >
        <div className={cn(
          "relative aspect-square overflow-hidden rounded-[12%] bg-muted shadow-sm ring-2 ring-offset-2 ring-offset-background group-hover:shadow-md",
          ring,
          isSelected && "outline-2 outline-offset-[6px] outline-primary"
        )}>
          <CoverImage
            coverUrl={song.cover}
            alt=""
            fill
            className="object-cover"
            loading="lazy"
            sizes="(min-width: 1280px) 195px, (min-width: 1024px) 19vw, (min-width: 768px) 24vw, (min-width: 520px) 32vw, 48vw"
          />
        </div>
        <div className="mt-2.5 flex items-center gap-1.5">
          <h2 className="truncate text-sm font-semibold tracking-tight group-hover:text-primary sm:text-base" title={song.songName}>
            {song.songName}
          </h2>
          <ChartTypeBadge typeCode={typeCode} className="shrink-0" />
        </div>
        <p className="truncate text-xs text-muted-foreground sm:text-sm" title={song.artist}>{song.artist}</p>
        <SongLevels charts={song.difficulties} className="mt-2 [&>span]:flex-1" />
      </Link>
    </motion.div>
  );
}
