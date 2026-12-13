"use client";

import { Fragment, useCallback, useState } from "react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useGame, usePresentation } from "@/components/providers/game-provider";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { STAGGER, getTransition } from "@/lib/animation-constants";
import { formatGameScore, formatGameRating, formatGameLevel, getGameDifficulty, getGameStatusLabels } from "@/lib/games/presentation";
import type { PercentileMap } from "@/lib/games/maimai/percentile/types";
import { cn } from "@/lib/utils";
import { BucketHeader } from "./bucket-header";
import { SongGridCard } from "./score-grid-card";
import { SongRow } from "./score-row";
import type { RatedScore } from "./types";

// Component for rendering compact song section as a single grid
function CompactSongSection({ title, songs, count, ranked, visibleCount, onLoadMore }: {
  title: string;
  songs: RatedScore[];
  count?: string;
  ranked?: boolean;
  visibleCount: number;
  onLoadMore: () => void;
}) {
  const t = useTranslations();
  const game = useGame().id;
  const { statusColumns, scoreLabel } = usePresentation();
  const hasMore = visibleCount < songs.length;
  const loadMore = useCallback(() => {
    if (hasMore) onLoadMore();
  }, [hasMore, onLoadMore]);

  const sentinelRef = useInfiniteScroll(loadMore, hasMore);
  const visibleSongs = songs.slice(0, visibleCount);

  if (songs.length === 0) return null;

  return (
    <div>
      <BucketHeader title={title} count={count} ratings={ranked ? songs.map(song => song.rating) : undefined} />
      <div className="grid overflow-x-auto pt-2 text-xs tabular-nums" style={{ gridTemplateColumns: `4fr 2fr repeat(${3 + statusColumns.length}, min-content)` }}>
        {/* Headers */}
        <div className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 text-left whitespace-nowrap min-w-48">
          {t('dataContent.tableHeaders.song')}
        </div>
        <div className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 text-left whitespace-nowrap min-w-24">
          {t('dataContent.tableHeaders.artist')}
        </div>
        <div className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 text-center whitespace-nowrap">
          {t('dataContent.tableHeaders.level')}
        </div>
        <div className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 text-center whitespace-nowrap">
          {t(`dataContent.tableHeaders.${scoreLabel}`)}
        </div>
        {statusColumns.map(column => (
          <div key={column.labelKey} className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 min-w-10 text-center whitespace-nowrap">
            {t(`dataContent.tableHeaders.${column.labelKey}`)}
          </div>
        ))}
        <div className="font-semibold text-muted-foreground border-b border-border pb-1 px-2 text-center whitespace-nowrap">
          {t('dataContent.tableHeaders.rating')}
        </div>

        {/* Song Data */}
        {visibleSongs.map(song => (
          <Fragment key={`${song.songId}-${song.difficultyCode}`}>
            <div className="truncate font-medium py-1 px-2 border-b border-border/70">
              {song.songName}
            </div>
            <div className="truncate text-muted-foreground py-1 px-2 border-b border-border/70">
              {song.artist}
            </div>
            <div className={cn("text-center border-b grid items-center font-medium",
              getGameDifficulty(game, song.difficultyCode).classes.cell,
            )}>
              {formatGameLevel(game, song.levelPrecise, song.difficultyCode, song.level)}
            </div>
            <div className="text-right font-mono py-1 px-2 border-b border-border/70">
              {formatGameScore(game, song.scoreValue)}
            </div>
            {statusColumns.map(column => (
              <div key={column.labelKey} className="text-center text-muted-foreground py-1 px-2 border-b border-border/70">
                {getGameStatusLabels(game, Object.fromEntries(column.kinds.map(kind => [kind, song[kind]]))).join(" ")}
              </div>
            ))}
            <div className="text-right font-mono font-semibold text-primary py-1 px-2 border-b border-border/70">
              {formatGameRating(game, song.rating)}
            </div>
          </Fragment>
        ))}

        {/* Sentinel for infinite scroll - spans all columns */}
        {hasMore && (
          <div ref={sentinelRef} className="col-span-full h-4" />
        )}
      </div>
    </div>
  );
}

// Component for rendering song sections
export function SongSection({ title, songs, count, ranked, displayMode, percentileMap }: {
  title: string;
  songs: RatedScore[];
  count: string;
  ranked: boolean;
  displayMode: "list" | "compact";
  percentileMap?: PercentileMap;
}) {
  const [visibleCount, setVisibleCount] = useState(50);
  const onLoadMore = useCallback(() => setVisibleCount(count => count + 50), []);
  const hasMore = visibleCount < songs.length;
  const loadMore = useCallback(() => {
    if (hasMore) onLoadMore();
  }, [hasMore, onLoadMore]);

  const sentinelRef = useInfiniteScroll(loadMore, hasMore && displayMode === "list");
  const visibleSongs = songs.slice(0, visibleCount);

  if (songs.length === 0) return null;

  if (displayMode === "compact") {
    return <CompactSongSection title={title} songs={songs} count={count} ranked={ranked} visibleCount={visibleCount} onLoadMore={onLoadMore} />;
  }

  return (
    <div>
      <BucketHeader title={title} count={count} ratings={ranked ? songs.map(song => song.rating) : undefined} />
      <div className="mt-2 space-y-0.5">
        {visibleSongs.map((song, index) => (
          <SongRow key={`${song.songId}-${song.difficultyCode}`} song={song} index={index} percentile={percentileMap?.[song.songId]} />
        ))}
        {hasMore && (
          <div ref={sentinelRef} className="h-4" />
        )}
      </div>
    </div>
  );
}

export function SongGridSection({ title, songs, count, percentileMap }: {
  title: string;
  songs: RatedScore[];
  count: string;
  percentileMap?: PercentileMap;
}) {
  if (songs.length === 0) return null;

  return (
    <div className="space-y-4">
      <BucketHeader title={title} count={count} ratings={songs.map(song => song.rating)} />
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 @md:grid-cols-3 @xl:grid-cols-4 @xl:gap-x-4 @3xl:grid-cols-5 @5xl:gap-x-5">
        {songs.map((song, index) => (
          <motion.div
            key={`${song.songId}-${song.difficultyCode}`}
            className="min-w-0"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={getTransition({
              delay: STAGGER.calculateDelay(index, 0.03, 0.15),
              duration: 0.3,
              ease: [0.4, 0, 0.2, 1],
            })}
          >
            <SongGridCard song={song} percentile={percentileMap?.[song.songId]} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}
