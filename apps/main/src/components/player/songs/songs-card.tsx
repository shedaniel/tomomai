"use client";

import { Expand } from "@/components/animate-ui/primitives/effects/expand";
import { useGame } from "@/components/providers/game-provider";
import { supportsGameFeature } from "@/lib/games/frontend";
import { getPlayerRankings, type GameSnapshotData } from "@/lib/games/player-view";
import { getGameRankingBuckets } from "@/lib/games/presentation";
import { ChartColumn, ChevronDown, LayoutGrid, LayoutList, Search, Table2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { Input } from "@tomomai/ui";
import { motion, AnimatePresence } from "motion/react";
import { getTransition } from "@/lib/animation-constants";
import { trpc } from "@/lib/trpc-client";
import type { Flags } from "@/lib/flags";
import type { PercentileMap } from "@/lib/games/maimai/percentile/types";
import { SongGridSection, SongSection } from "./bucket-section";
import { RatingDistributionChart } from "./rating-distribution-chart";
import { scoreSearchFields } from "./score-query";
import { catalogByParentId, useSearch } from "@/lib/search/song-search";
import type { RatedScore } from "./types";

type Rankings = {
  newBest: RatedScore[];
  oldBest: RatedScore[];
  newRemaining: RatedScore[];
  oldRemaining: RatedScore[];
};

const DISPLAY_MODES = [
  { id: "grid", Icon: LayoutGrid },
  { id: "list", Icon: LayoutList },
  { id: "compact", Icon: Table2 },
] as const;

function useRankingBuckets() {
  const game = useGame().id;
  const t = useTranslations("dataContent.rankingBucket");
  return getGameRankingBuckets(game).map(bucket => ({ ...bucket, title: t(bucket.key, { size: bucket.size }) }));
}

function SongsList({ newBest, oldBest, newRemaining, oldRemaining, displayMode, percentileMap }: Rankings & {
  displayMode: "list" | "compact";
  percentileMap?: PercentileMap;
}) {
  const t = useTranslations();
  const buckets = useRankingBuckets();
  const groups = [
    { title: buckets[0].title, songs: newBest, size: buckets[0].size },
    { title: buckets[1].title, songs: oldBest, size: buckets[1].size },
    { title: t("dataContent.newSongs"), songs: newRemaining },
    { title: t("dataContent.oldSongs"), songs: oldRemaining },
  ];
  return (
    <div className="min-w-0 space-y-6">
      {groups.map(({ title, songs, size }) => (
        <SongSection
          key={title}
          title={title}
          songs={songs}
          count={size ? `${songs.length}/${size}` : String(songs.length)}
          ranked={!!size}
          displayMode={displayMode}
          percentileMap={percentileMap}
        />
      ))}
    </div>
  );
}

function SongsGrid({ newBest, oldBest, newRemaining, oldRemaining, percentileMap, onShowList }: Rankings & {
  percentileMap?: PercentileMap;
  onShowList: () => void;
}) {
  const t = useTranslations();
  const buckets = useRankingBuckets();
  return (
    <div className="space-y-6">
      <SongGridSection
        title={buckets[0].title}
        songs={newBest}
        count={`${newBest.length}/${buckets[0].size}`}
        percentileMap={percentileMap}
      />
      <SongGridSection
        title={buckets[1].title}
        songs={oldBest}
        count={`${oldBest.length}/${buckets[1].size}`}
        percentileMap={percentileMap}
      />
      {(newRemaining.length > 0 || oldRemaining.length > 0) && (
        <button
          type="button"
          onClick={onShowList}
          className="mx-auto flex items-center justify-center gap-2 py-3 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <LayoutList className="size-4 shrink-0" aria-hidden />
          {t("dataContent.switchToListForAllSongs")}
        </button>
      )}
    </div>
  );
}

function SongsHeader({ count, newBest, oldBest }: Pick<Rankings, "newBest" | "oldBest"> & { count: number }) {
  const game = useGame();
  const t = useTranslations();
  const buckets = useRankingBuckets();
  const [showDistribution, setShowDistribution] = useState(false);
  // Mounting both Recharts trees during expansion can block the opening frames.
  const [chartsReady, setChartsReady] = useState(false);
  const hasDistribution = supportsGameFeature(game, "rating-distribution") && newBest.length + oldBest.length > 0;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-xl font-bold tracking-tight @md:text-2xl">
          {t("dataContent.songs", { count })}
        </h2>
        {hasDistribution && (
          <button
            type="button"
            aria-expanded={showDistribution}
            onClick={() => {
              setChartsReady(false);
              setShowDistribution(open => !open);
            }}
            className="group flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-primary @md:text-sm"
          >
            <ChartColumn className="size-4 text-primary" aria-hidden />
            {t("db.stats.ratingDistribution")}
            <ChevronDown className="size-4 motion-safe:transition-transform motion-safe:duration-200 group-aria-expanded:rotate-180" aria-hidden />
          </button>
        )}
      </div>
      <Expand open={hasDistribution && showDistribution} onExpanded={() => setChartsReady(true)}>
        <div className="grid gap-4 pt-5 @xl:grid-cols-2">
          <RatingDistributionChart ready={chartsReady} scores={newBest} title={buckets[0].title} />
          <RatingDistributionChart ready={chartsReady} scores={oldBest} title={buckets[1].title} />
        </div>
      </Expand>
    </div>
  );
}

export function SongsCard({ selectedSnapshotData, flags }: { selectedSnapshotData: GameSnapshotData; flags?: Flags }) {
  const t = useTranslations();
  const [displayMode, setDisplayMode] = useState<"list" | "grid" | "compact">("list");
  const [searchQuery, setSearchQuery] = useState("");

  const frontendGame = useGame();
  const game = frontendGame.id;
  const { songs, snapshot } = selectedSnapshotData;

  const rankings: Rankings = useMemo(() => {
    const { newScores, oldScores, newRemaining, oldRemaining } = getPlayerRankings(game, selectedSnapshotData);
    return { newBest: newScores, oldBest: oldScores, newRemaining, oldRemaining };
  }, [game, selectedSnapshotData]);
  const { newBest, oldBest } = rankings;

  const bestScores = useMemo(() => [...newBest, ...oldBest], [newBest, oldBest]);

  const { data: percentileData } = trpc.maimai.getChartPercentiles.useQuery(
    {
      songs: bestScores.map((s) => ({ publicSongId: s.songId, achievement: s.scoreValue })),
      userRating: snapshot.rating,
    },
    {
      enabled: supportsGameFeature(frontendGame, "percentiles") && !!(flags?.scorePercentile && bestScores.length > 0 && snapshot.rating > 0),
      staleTime: 1000 * 60 * 5,
    }
  );
  const percentileMap: PercentileMap = percentileData?.percentiles ?? {};

  // The catalog adds each song's readings and displayed levels; it loads once the player starts searching.
  const { data: catalogSongs } = trpc.user.getAllUniqueSongs.useQuery({ game }, {
    enabled: searchQuery.trim().length > 0,
    staleTime: 3600000,
    refetchOnWindowFocus: false,
  });
  const searchFields = useMemo(() => scoreSearchFields(game, catalogByParentId(catalogSongs)), [game, catalogSongs]);
  const allScores = useMemo(
    () => [...rankings.newBest, ...rankings.oldBest, ...rankings.newRemaining, ...rankings.oldRemaining],
    [rankings],
  );
  const searchHits = useSearch(allScores, searchFields, searchQuery);

  // Each bucket keeps its rating order; search only narrows it.
  const filteredRankings: Rankings = useMemo(() => {
    if (!searchHits) return rankings;
    const matched = new Set(searchHits.map(hit => hit.item));
    const filterSongs = (songList: RatedScore[]) => songList.filter(song => matched.has(song));
    return {
      newBest: filterSongs(rankings.newBest),
      oldBest: filterSongs(rankings.oldBest),
      newRemaining: filterSongs(rankings.newRemaining),
      oldRemaining: filterSongs(rankings.oldRemaining),
    };
  }, [searchHits, rankings]);

  const hasResults = Object.values(filteredRankings).some(group => group.length > 0);

  return (
    <div className="@container space-y-5">
      <SongsHeader count={songs.length} newBest={newBest} oldBest={oldBest} />
      <div className="flex items-center gap-2 @md:gap-4">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label={t("dataContent.searchPlaceholder")}
            placeholder={t("dataContent.searchPlaceholder")}
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            className="h-10 pl-9"
          />
        </div>
        <div className="flex shrink-0 rounded-full bg-muted p-1">
          {DISPLAY_MODES.map(({ id, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={displayMode === id}
              title={t(`dataContent.displayModes.${id}`)}
              onClick={() => setDisplayMode(id)}
              className="flex h-8 min-w-9 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground @2xl:px-3"
            >
              <Icon className="size-4" aria-hidden />
              <span className="sr-only @2xl:not-sr-only">{t(`dataContent.displayModes.${id}`)}</span>
            </button>
          ))}
        </div>
      </div>

      {!hasResults && (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">
          {t(searchQuery.trim() ? "db.songs.noSongsFound" : "db.songs.noSongsAvailable")}
        </p>
      )}
      <AnimatePresence mode="wait">
        <motion.div
          key={displayMode === "grid" ? "grid" : "list"}
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={getTransition({ duration: 0.2, ease: [0.4, 0, 0.2, 1] })}
        >
          {displayMode === "grid" ? (
            <SongsGrid {...filteredRankings} percentileMap={percentileMap} onShowList={() => setDisplayMode("list")} />
          ) : (
            <SongsList {...filteredRankings} displayMode={displayMode} percentileMap={percentileMap} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
