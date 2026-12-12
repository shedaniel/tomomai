"use client";

import { useGame, usePresentation } from "@/components/providers/game-provider";
import { useSongDetail } from "@/components/db/songs/song-detail-provider";
import { ScoreComparison } from "./songs/score-comparison";
import { supportsGameFeature } from "@/lib/games/frontend";
import type { GameSnapshotData } from "@/lib/games/player-view";
import { formatGameScore, formatGameScoreDelta, formatGameRating, getGameDifficulty, getGameRankingBuckets } from "@/lib/games/presentation";
import { rateScores, sortByRating } from "@/lib/games/ranking";
import { formatRecommendationTarget, type RecommendationData, type UnplayedRecommendationData } from "@/lib/games/recommendations";
import type { Region } from "@/lib/games/ids";
import { cn } from "@/lib/utils";
import { Award, Calendar, Disc3, Filter, Hash, Heart, Layers, Target, Users, TrendingUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ChartMeta } from "@/components/games/chart-meta";
import { CoverImage } from "@/components/cover-image";
import { createContext, memo, useContext, useState, useCallback, useMemo } from "react";
import { Select, SelectContent, SelectTrigger, SelectItem, SelectValue } from "@tomomai/ui/select-friendly";
import type { Flags } from "@/lib/flags";
import { Button } from "@tomomai/ui";
import { motion, AnimatePresence } from "motion/react";
import { FilterPanel, GenericFilter, getFilterKey } from "@/components/filter-panel";
import { createRecommendationFilterCategories, createRecommendationFilterLabel, applyRecommendationFilters } from "./recommendation-filters";
import { useBestBucketLabels } from "./recommendation-buckets";
import { RecommendationCardSkeleton } from "./recommendation-card.skeleton";
import { getTransition } from "@/lib/animation-constants";
import { trpc } from "@/lib/trpc-client";
import { Tabs, TabsList, TabsTrigger } from "@/components/animate-ui/components/radix/tabs";

const MAX_ROWS = 200;

export type RecommendationSource = { kind: "own" } | { kind: "public"; username: string };

type RecommendationTab = "improve" | "tryNew";

const ComparisonRatingContext = createContext<number | null>(null);

function RecommendationRow({ recommendation: rec }: { recommendation: RecommendationData | UnplayedRecommendationData }) {
  const t = useTranslations();
  const format = useFormatter();
  const game = useGame().id;
  const { openSongDetail } = useSongDetail();
  const userRating = useContext(ComparisonRatingContext);
  const { song, category, target, targetRating, ratingGain } = rec;
  const difficulty = getGameDifficulty(game, song.difficultyCode);
  const played = "isInBest" in rec;
  const [newBucket, oldBucket] = getGameRankingBuckets(game);
  const bucket = category === "new" ? newBucket : oldBucket;
  const peerReach = played && !rec.hasPotential ? null : rec.peerReach;
  const typicalScore = !played && rec.peerMedianScore != null
    ? formatGameScore(game, rec.peerMedianScore, { precision: "compact" })
    : null;

  return (
    <div className="flex items-center">
      <button
        type="button"
        onClick={() => openSongDetail({ publicId: song.songId })}
        className="group grid min-w-0 flex-1 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl px-2 py-3 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary @2xl:grid-cols-[auto_minmax(0,1fr)_auto] @2xl:gap-x-4"
      >
        <CoverImage
          coverUrl={song.cover}
          alt=""
          className={cn("size-11 rounded-md object-cover ring-2 ring-offset-2 ring-offset-background @2xl:size-12", difficulty.classes.ring)}
          width={48}
          height={48}
          loading="lazy"
        />
        <span className="min-w-0">
          <span className="block truncate font-semibold tracking-tight group-hover:text-primary" title={song.songName}>{song.songName}</span>
          <ChartMeta chart={song} artist={song.artist} className="mt-0.5" />
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-muted-foreground">
            <span className={category === "new" ? "text-primary" : undefined}>{t(category === "new" ? "recommendations.newBadge" : "recommendations.oldBadge")}</span>
            {played && rec.isInBest && <span className="rounded-full bg-primary/10 px-1.5 text-primary">{t("dataContent.rankingBucket.short", { size: bucket.size })}</span>}
            {!played && rec.stretch && <span className="font-semibold text-amber-800 dark:text-amber-300">{t("recommendations.stretchBadge")}</span>}
            {peerReach != null && <span>{t("recommendations.peerAchieved", { percent: format.number(peerReach, { style: "percent", maximumFractionDigits: 0 }) })}</span>}
            {typicalScore && (
              <span className="inline-flex items-center gap-1" title={t("recommendations.peerTypical", { score: typicalScore })}>
                <Users className="size-3" />
                <span className="sr-only">{t("recommendations.peerTypical", { score: typicalScore })}</span>
                <span aria-hidden>{typicalScore}</span>
              </span>
            )}
          </span>
        </span>
        <span className="col-span-full flex flex-wrap items-center justify-between gap-1 text-xs tabular-nums @2xl:col-span-1 @2xl:gap-5">
          <span className="space-y-0.5 @2xl:text-right">
            <span className="block font-semibold @sm:text-sm">
              {played ? (
                <span className="font-normal text-muted-foreground">
                  {formatGameScore(game, rec.song.scoreValue, { precision: "compact" })} →{" "}
                </span>
              ) : <span className="mr-2 font-normal text-muted-foreground">{t("recommendations.target")}</span>}
              {formatRecommendationTarget(game, target)}
            </span>
            <span className="block text-muted-foreground">
              {t("common.rating")} {formatGameRating(game, played ? rec.song.rating : rec.replacedRating)} → {formatGameRating(game, targetRating)}
            </span>
          </span>
          <span className="text-right @2xl:min-w-20">
            <span className="flex items-center justify-end gap-1 text-base font-bold text-primary">
              <TrendingUp className="size-4" />
              <span className="sr-only">{t("common.rating")} </span>+{formatGameRating(game, ratingGain)}
            </span>
            {played && target.kind === "score" && (
              <span className="block text-muted-foreground">+{formatGameScoreDelta(game, rec.song.scoreValue, target.scoreValue)}</span>
            )}
          </span>
        </span>
      </button>
      {userRating != null && <ScoreComparison song={song} userRating={userRating} />}
    </div>
  );
}

const RecommendationList = memo(function RecommendationList({ items }: {
  items: (RecommendationData | UnplayedRecommendationData)[];
}) {
  const t = useTranslations();
  if (items.length === 0) {
    return <p role="status" className="py-8 text-center text-sm text-muted-foreground">{t("db.songs.noSongsFound")}</p>;
  }
  return (
    <motion.ol
      className="@container divide-y divide-border/70"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={getTransition({ duration: 0.2 })}
    >
      {items.map(rec => (
        <li key={`${rec.song.songId}-${rec.song.difficultyCode}`}>
          <RecommendationRow recommendation={rec} />
        </li>
      ))}
    </motion.ol>
  );
});

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="text-center py-8">
      <Heart className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
      <h3 className="text-lg font-medium mb-2">{title}</h3>
      <p className="text-muted-foreground">{description}</p>
    </div>
  );
}

function dedupeByChart<T extends { song: { songId: string; difficultyCode: number } }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = `${item.song.songId}-${item.song.difficultyCode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type FilterCategory = "all" | "new" | "old" | "best";

function filterRecommendations<T extends RecommendationData | UnplayedRecommendationData>(
  list: T[],
  useAdvancedFilters: boolean,
  advancedFilters: GenericFilter[],
  filterCategory: FilterCategory,
): T[] {
  if (useAdvancedFilters) return applyRecommendationFilters(list, advancedFilters);
  return list.filter(rec => {
    switch (filterCategory) {
      case "new":
        return rec.category === "new";
      case "old":
        return rec.category === "old";
      case "best":
        return "isInBest" in rec ? rec.isInBest : true;
      default:
        return true;
    }
  });
}

function useRecommendations(selectedSnapshotData: GameSnapshotData, region: Region, source: RecommendationSource, usePeers: boolean) {
  const game = useGame().id;
  const options = { staleTime: 5 * 60 * 1000, retry: false } as const;
  const own = trpc.user.getRecommendations.useQuery(
    { game, region, snapshotId: selectedSnapshotData.snapshot.publicId, usePeers },
    { ...options, enabled: source.kind === "own" },
  );
  const publicQuery = trpc.user.getPublicRecommendations.useQuery(
    { game, region, username: source.kind === "public" ? source.username : "", usePeers },
    { ...options, enabled: source.kind === "public" },
  );
  return source.kind === "own" ? own : publicQuery;
}

export function RecommendationCard({ selectedSnapshotData, flags, region, source }: {
  selectedSnapshotData: GameSnapshotData;
  flags: Flags;
  region: Region;
  source: RecommendationSource;
}) {
  const t = useTranslations();
  const frontendGame = useGame();
  const game = frontendGame.id;
  const { scoreLabel } = usePresentation();
  const bestBuckets = useBestBucketLabels();
  const [tab, setTab] = useState<RecommendationTab>("improve");
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<RecommendationTab>>(() => new Set(["improve"]));
  const [filterCategory, setFilterCategory] = useState<FilterCategory>("all");
  const [advancedFilters, setAdvancedFilters] = useState<GenericFilter[]>([]);
  const [showFilterPanel, setShowFilterPanel] = useState(false);

  const { songs, snapshot } = selectedSnapshotData;
  const usePeers = !!flags.scorePercentile && supportsGameFeature(frontendGame, "percentiles", region);
  const { data, isPending, isError } = useRecommendations(selectedSnapshotData, region, source, usePeers);

  const songsById = useMemo(
    () => new Map(sortByRating(rateScores(game, songs, snapshot.gameVersion)).map(song => [song.songId, song])),
    [game, songs, snapshot.gameVersion],
  );

  const improve = useMemo<RecommendationData[]>(() => (data?.improve ?? []).flatMap(({ songId, ...rec }) => {
    const song = songsById.get(songId);
    return song ? [{ ...rec, song }] : [];
  }), [data?.improve, songsById]);
  const tryNew = data?.tryNew ?? null;
  const activeTab: RecommendationTab = tab === "tryNew" && tryNew ? "tryNew" : "improve";
  // Unplayed charts can't be in the best buckets, so that option falls back to all there and returns on Improve
  const tryNewFilter: FilterCategory = filterCategory === "best" ? "all" : filterCategory;
  const activeFilter = activeTab === "tryNew" ? tryNewFilter : filterCategory;
  const activeList = useMemo<(RecommendationData | UnplayedRecommendationData)[]>(
    () => activeTab === "tryNew" ? tryNew ?? [] : improve,
    [activeTab, tryNew, improve],
  );

  const filterCategories = useMemo(() => {
    return createRecommendationFilterCategories(
      activeList,
      {
        difficulty: t('recommendations.filterCategories.difficulty'),
        level: t('recommendations.filterCategories.level'),
        type: t('recommendations.filterCategories.type'),
        targetRating: t('recommendations.filterCategories.targetRating'),
        achievement: t(`recommendations.filterCategories.${scoreLabel}`),
        version: t('recommendations.filterCategories.version'),
        new: t('recommendations.filters.new'),
        old: t('recommendations.filters.old'),
      },
      {
        difficulty: Layers,
        level: Hash,
        type: Disc3,
        target: Target,
        achievement: Award,
        version: Calendar,
      },
      game
    );
  }, [activeList, t, game, scoreLabel]);

  const getFilterLabel = useCallback((filter: GenericFilter) => {
    return createRecommendationFilterLabel(filter, {
      new: t('recommendations.filters.new'),
      old: t('recommendations.filters.old'),
    }, game);
  }, [t, game]);

  const applyFilters = useCallback((filters: GenericFilter[]) => {
    return applyRecommendationFilters(activeList, filters);
  }, [activeList]);

  const handleAddFilter = useCallback((filter: GenericFilter) => {
    setAdvancedFilters(prev => [...prev, filter]);
  }, []);

  const handleRemoveFilter = useCallback((filter: GenericFilter) => {
    setAdvancedFilters(prev => prev.filter(f => getFilterKey(f) !== getFilterKey(filter)));
  }, []);

  const filteredImprove = useMemo(
    () => dedupeByChart(filterRecommendations(improve, flags.recommendationFilters, advancedFilters, filterCategory)).slice(0, MAX_ROWS),
    [improve, flags.recommendationFilters, advancedFilters, filterCategory],
  );
  const filteredTryNew = useMemo(
    () => filterRecommendations(tryNew ?? [], flags.recommendationFilters, advancedFilters, tryNewFilter).slice(0, MAX_ROWS),
    [tryNew, flags.recommendationFilters, advancedFilters, tryNewFilter],
  );

  if (isPending) return <RecommendationCardSkeleton />;

  if (isError) {
    return (
      <div className="space-y-6">
        <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <Heart className="size-5 shrink-0 text-primary" />
          {t('dataContent.tabs.recommendations')}
        </h2>
        <div className="text-center py-8 text-muted-foreground">
          {t('recommendations.loadError')}
        </div>
      </div>
    );
  }

  const visibleCount = activeTab === "tryNew" ? filteredTryNew.length : filteredImprove.length;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Heart className="size-5 shrink-0 text-primary" />
            {t('dataContent.tabs.recommendations')} <span className="text-sm font-medium tabular-nums text-muted-foreground">{visibleCount}</span>
          </h2>
          <div className="flex items-center gap-2">
            {flags.recommendationFilters && (
              <Button
                variant="outline"
                size="sm"
                aria-expanded={showFilterPanel}
                onClick={() => setShowFilterPanel(!showFilterPanel)}
                className={cn(
                  "gap-2",
                  showFilterPanel && "bg-accent"
                )}
              >
                <Filter className="h-4 w-4" />
                {t('recommendations.filterButton')}
              </Button>
            )}
            {!flags.recommendationFilters && (
              <Select value={activeFilter} onValueChange={(value) => setFilterCategory(value as FilterCategory)}>
                <SelectTrigger aria-label={t("recommendations.filterButton")} className="w-40 h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {t('recommendations.filters.all')}
                  </SelectItem>
                  {activeTab === "improve" && (
                    <SelectItem value="best">
                      {t('recommendations.filters.best', bestBuckets)}
                    </SelectItem>
                  )}
                  <SelectItem value="new">
                    {t('recommendations.filters.new')}
                  </SelectItem>
                  <SelectItem value="old">
                    {t('recommendations.filters.old')}
                  </SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
        <div className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
          {activeTab === "tryNew" ? t('recommendations.tryNewDescription') : t('recommendations.description', bestBuckets)}
        </div>

        {tryNew && (
          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              setTab(value as RecommendationTab);
              setVisitedTabs(prev => new Set(prev).add(value as RecommendationTab));
            }}
            className="pt-4"
          >
            <TabsList className="grid h-auto min-h-10 w-full grid-cols-2 sm:w-fit">
              <TabsTrigger className="whitespace-normal px-3 text-xs sm:text-sm" value="improve">{t('recommendations.tabs.improve')}</TabsTrigger>
              <TabsTrigger className="whitespace-normal px-3 text-xs sm:text-sm" value="tryNew">{t('recommendations.tabs.tryNew')}</TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        {flags.recommendationFilters && (
          <AnimatePresence>
            {showFilterPanel && (
              <FilterPanel
                filters={advancedFilters}
                onAddFilter={handleAddFilter}
                onRemoveFilter={handleRemoveFilter}
                categories={filterCategories}
                applyFilters={applyFilters}
                getFilterLabel={getFilterLabel}
                className="pt-4"
              />
            )}
          </AnimatePresence>
        )}
      </div>
      <ComparisonRatingContext.Provider value={usePeers && snapshot.rating > 0 ? snapshot.rating : null}>
        {/* Visited lists stay mounted so switching tabs doesn't remount hundreds of rows */}
        <div hidden={activeTab !== "improve"}>
          {improve.length === 0 ? (
            <EmptyState title={t('recommendations.noRecommendations')} description={t('recommendations.allOptimal')} />
          ) : (
            <RecommendationList items={filteredImprove} />
          )}
        </div>
        {tryNew && visitedTabs.has("tryNew") && (
          <div hidden={activeTab !== "tryNew"}>
            {tryNew.length === 0 ? (
              <EmptyState title={t('recommendations.noUnplayed')} description={t('recommendations.noUnplayedDescription')} />
            ) : (
              <RecommendationList items={filteredTryNew} />
            )}
          </div>
        )}
      </ComparisonRatingContext.Provider>
    </div>
  );
}
