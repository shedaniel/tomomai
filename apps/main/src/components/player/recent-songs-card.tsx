"use client";

import type { RecentPlay } from "@/lib/trpc-types";
import { useGame } from "@/components/providers/game-provider";
import { trpc } from "@/lib/trpc-client";
import type { Region } from "@/lib/games/ids";
import { AlertCircle, Clock, Loader2 } from "lucide-react";
import { Button } from "@tomomai/ui";
import { useTranslations } from "next-intl";
import { RecentSongsCardSkeleton } from "./recent-songs-card.skeleton";
import { SessionSection, type PlayFilter } from "./play-session";
import { groupPlaySessions, ratingChange } from "./play-sessions";
import { getGameDifficulty } from "@/lib/games/presentation";
import { cn } from "@/lib/utils";
import { useCallback, useState, useEffect, useMemo, useRef } from "react";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";

interface RecentSongsCardProps {
  region: Region;
  beforeDate?: Date;
  snapshotId?: string;
  /** Opens the export tab on a credit, keyed by its first track's unix time. */
  onOpenCredit?: (at: number) => void;
}

export function RecentSongsCard({ region, beforeDate, snapshotId, onOpenCredit }: RecentSongsCardProps) {
  const game = useGame().id;
  const errorsT = useTranslations("dataContent");
  const t = useTranslations("recentPlays");
  const [filter, setFilter] = useState<PlayFilter>("all");
  const [allPlays, setAllPlays] = useState<RecentPlay[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const limit = 25;

  // Track which offsets have been processed to prevent duplicates
  const processedOffsetsRef = useRef<Set<number>>(new Set());

  const { data: ownData, isLoading: ownLoading, isFetching: ownFetching, error: ownError } = trpc.user.getRecentSongs.useQuery(
    { game, region, limit, offset, beforeDate },
    { enabled: !snapshotId }
  );
  const { data: publicData, isLoading: publicLoading, isFetching: publicFetching, error: publicError } = trpc.user.getPublicRecentSongs.useQuery(
    { game, snapshotId: snapshotId!, limit, offset, beforeDate },
    { enabled: !!snapshotId }
  );
  const data = snapshotId ? publicData : ownData;
  const isLoading = snapshotId ? publicLoading : ownLoading;
  const isFetching = snapshotId ? publicFetching : ownFetching;
  const error = snapshotId ? publicError : ownError;

  // Reset pagination state when region or beforeDate changes.
  // Depend on the time value rather than the Date reference — callers commonly
  // pass a fresh Date instance per render, which would otherwise wipe state
  // after the data effect has populated allPlays.
  const beforeDateKey = beforeDate?.getTime();
  useEffect(() => {
    setOffset(0);
    setAllPlays([]);
    setHasMore(false);
    setExpandedIds(new Set());
    setFilter("all");
    processedOffsetsRef.current = new Set();
  }, [game, region, beforeDateKey, snapshotId]);

  // Update allPlays when new data arrives
  // Use isFetching (not isLoading) to prevent processing stale data during query transitions
  // isFetching is true whenever a query is in flight, even if there's cached data
  useEffect(() => {
    if (data && !isFetching && !processedOffsetsRef.current.has(offset)) {
      processedOffsetsRef.current.add(offset);
      if (offset === 0) {
        setAllPlays(data.recentPlays);
      } else {
        setAllPlays(prev => [...prev, ...data.recentPlays]);
      }
      setHasMore(data.hasMore);
    }
  }, [data, offset, isFetching]);

  const loadMore = useCallback(() => {
    if (data?.hasMore && !isFetching) setOffset(offset + limit);
  }, [data?.hasMore, isFetching, offset]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  }, []);

  const sessions = useMemo(() => groupPlaySessions(allPlays, hasMore), [allPlays, hasMore]);
  const difficulties = useMemo(() => Array.from(new Set(allPlays.map(play => play.difficultyCode)))
    .sort((a, b) => b - a), [allPlays]);
  const filters: { value: PlayFilter; label: string }[] = [
    { value: "all", label: t("allPlays") },
    ...(allPlays.some(play => (ratingChange(play) ?? 0) > 0) ? [{ value: "gains" as const, label: t("ratingGains") }] : []),
    ...difficulties.map(code => ({ value: code, label: getGameDifficulty(game, code).label })),
  ];
  const sentinelRef = useInfiniteScroll(loadMore, filter === "all" && hasMore && !!data?.hasMore && !isFetching);

  if (isLoading && offset === 0) return <RecentSongsCardSkeleton />;

  return (
    <div className="@container space-y-5">
      <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
        <Clock className="size-5 text-primary" />
        {t("title")}
      </h2>
      {error ? (
        <div role="alert" className="flex items-center justify-center gap-2 py-12 text-muted-foreground">
          <AlertCircle className="size-5" />
          {errorsT("loadError")}
        </div>
      ) : sessions.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">{t("noPlays")}</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto scrollbar-none" role="group" aria-label={t("title")}>
            {filters.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
                className={cn("min-h-8 shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary @sm:text-sm",
                  filter === value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
                )}>
                {label}
              </button>
            ))}
          </div>
          <div className="min-w-0 space-y-8">
            {sessions.map(session => (
              <SessionSection key={String(session.credits[0].tracks.at(-1)!.recentSongId)}
                session={session} filter={filter} expandedIds={expandedIds}
                onToggleExpand={toggleExpand} onOpenCredit={onOpenCredit} />
            ))}
          </div>
          {hasMore && (
            <div ref={sentinelRef} className="flex justify-center py-4">
              {filter === "all" || isFetching ? (
                <Loader2 className="size-6 motion-safe:animate-spin text-muted-foreground" />
              ) : (
                <Button variant="outline" onClick={loadMore}>{t("loadMore")}</Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
