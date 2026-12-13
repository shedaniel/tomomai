"use client";

import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogTrigger,
} from "@tomomai/ui";
import { useGame, usePresentation } from "@/components/providers/game-provider";
import { codeOf } from "@/lib/games/codes";
import { formatEstimated, formatGameScore, formatGameScoreDelta, formatGameRating, getGameDifficulty, getGameScoreGrade, getGameStatusBadges } from "@/lib/games/presentation";
import { formatRecommendationTarget } from "@/lib/games/recommendations";
import { nextRatingTarget, ratingBucketOf } from "@/lib/games/rating-standing";
import { GAME_UI } from "@/components/games/registry";
import { SongInsightsContext, scoreMonthAgo, useSongInsights, type SongInsights } from "./song-insights";
import { ConstantHistoryChart } from "./constant-history-chart";
import { RelatedSongs } from "./related-songs";
import { SongPhotos, SongRecentPlays } from "./song-activity";
import { isGameCnExclusive, supportsGameFeature } from "@/lib/games/frontend";
import { getGame } from "@/lib/games/registry";
import { getVersion } from "@/lib/games/versions";
import { trpc } from "@/lib/trpc-client";
import { useSession } from "@/lib/auth-client";
import type { Region } from "@/lib/games/ids";
import { cn, safeDecodeURIComponent } from "@/lib/utils";
import { Activity, Calendar, ChevronRight, Database, Globe, Link2, Loader2, Music, Pencil, PlayCircle, Share } from "lucide-react";

import { RecordSleeve } from "@/components/record-sleeve";
import { CoverImage } from "@/components/cover-image";
import { ChartLevel } from "@/components/games/chart-level";
import { ChartTypeBadge } from "@/components/games/chart-type-badge";
import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsContent, TabsContents, TabsList, TabsTrigger } from "@/components/animate-ui/components/radix/tabs";
import type { RatingStanding } from "@/lib/games/rating-standing";
import { ChartTypeKey, SongDetailChart, SongDetailHistoricalChart, SongDetails, SongExtendedIdentified, UserScore } from "./types";

import { Button } from "@tomomai/ui";
import { resolveBaseUrl } from "@/lib/base-url";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useCommandPaletteActions } from "@/components/command-palette/command-palette-provider";
import type { PaletteItem } from "@/components/command-palette/types";
import { toast } from "sonner";
import { SongChartDialogContent } from "./song-detail-dialog";


function isSongDetailChart(
  chart: SongDetailChart | SongDetailHistoricalChart,
): chart is SongDetailChart {
  return "level" in chart;
}

interface SongDetailContentProps {
  songName: string;
  artist?: string;
  slug: string;
  type: ChartTypeKey;
  parentIds?: string[];
  initialData?: SongDetails | null;
  /** Shown away from the database, so the song can be opened there. */
  showDatabaseLink?: boolean;
}

export function getChartsByDifficulty(regions: SongDetails['regions']): Map<string, SongExtendedIdentified[]> {
  const record = new Map<string, SongExtendedIdentified[]>();
  for (const region of (regions ?? [])) {
    const latestGameVersion = Math.max(...region.versions.map(v => v.gameVersion));
    const latestVersion = region.versions.find(v => v.gameVersion === latestGameVersion)!;
    for (const chart of latestVersion.charts) {
      if (!isSongDetailChart(chart)) continue;
      if (!record.has(chart.difficulty)) {
        record.set(chart.difficulty, []);
      }
      record.get(chart.difficulty)!.push({ ...chart, region: region.region, gameVersion: latestGameVersion });
    }
  }
  return record;
}

export function getChartScores(charts: SongExtendedIdentified[], userScores: SongDetails['userScores']): Record<Region, UserScore> {
  return charts.reduce((acc, chart) => {
    const score = userScores?.[chart.region]?.[chart.difficulty];
    if (score) {
      acc[chart.region] = score;
    }
    return acc;
  }, {} as Record<Region, UserScore>);
}

function SongBadges({ score }: { score: UserScore }) {
  const game = useGame();
  return getGameStatusBadges(game.id, score).map(badge => (
    <span key={badge.label} className={cn("rounded-[4px] px-1.5 text-[10px] font-bold uppercase text-white", badge.className)}>
      {badge.label}
    </span>
  ));
}

function ScoreGrid({
  charts,
  scores,
}: {
  charts: SongExtendedIdentified[];
  scores: Record<Region, UserScore>,
}) {
  const t = useTranslations();
  const game = useGame();
  const { scoreLabel } = usePresentation();
  const insights = useSongInsights();
  const { ChartBadge } = GAME_UI[game.id];

  return (
    <span className="col-span-full mx-1 divide-y divide-border/70 rounded-[12px] bg-primary/[.065] px-3">
      {Object.entries(scores).map(([region, score]) => {
        const chart = charts.find(c => c.region === region)!;
        const difficultyCode = codeOf(game.id, "difficulty", chart.difficulty);
        const rating = getGame(game.id).rating.chartRating({
          scoreValue: score.scoreValue,
          levelPrecise: chart.levelPrecise,
          difficultyCode,
          comboStatus: score.comboStatus,
        }, chart.gameVersion);

        const standing = insights?.standings[chart.region];
        const placement = standing?.charts[chart.difficulty];
        const next = standing ? nextRatingTarget(game.id, standing, {
          bucket: placement?.bucket ?? ratingBucketOf(game.id, chart.addedVersion, standing.gameVersion),
          index: placement?.index ?? null,
          levelPrecise: chart.levelPrecise,
          difficultyCode,
        }, score) : null;
        const monthAgo = scoreMonthAgo(insights?.history[chart.region]?.[chart.difficulty]);

        return (
          <span key={region} className="grid grid-cols-2 items-start gap-x-3 gap-y-1.5 py-2.5 @xl:grid-cols-3">
            <span className="col-span-full flex flex-wrap items-center gap-1.5 @xl:col-span-1 @xl:flex-col @xl:items-start">
              <span className="text-xs font-semibold">{t(`regions.${region}`)}</span>
              <SongBadges score={score} />
              {ChartBadge && insights && (
                <ChartBadge chart={chart} score={score} playerRating={standing?.playerRating ?? null} regionCharts={insights.regionCharts[chart.region] ?? []} />
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[11px] text-muted-foreground">{t(`db.songs.detail.${scoreLabel}`)}</span>
              <span className="font-semibold">{formatGameScore(game.id, score.scoreValue)}</span>
              {monthAgo && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {t("db.songs.detail.history.sinceMonth", { delta: formatGameScoreDelta(game.id, monthAgo.scoreValue, score.scoreValue) })}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-[11px] text-muted-foreground">{t("db.songs.detail.rating")}</span>
              <span className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="font-bold text-primary">
                  {formatEstimated(formatGameRating(game.id, rating), chart.levelPreciseEstimated)}
                </span>
                <span className="text-xs font-medium text-muted-foreground">
                  {getGameScoreGrade(game.id, score.scoreValue, chart.gameVersion, score.comboStatus)}
                </span>
              </span>
              {next && (
                <span className="text-[11px] text-muted-foreground">
                  {t("db.songs.detail.next", { target: formatRecommendationTarget(game.id, next.target), gain: formatGameRating(game.id, next.gain) })}
                </span>
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}

const noteTypes = [
  ["Tap", "tapCount"],
  ["Hold", "holdCount"],
  ["Slide", "slideCount"],
  ["Touch", "touchCount"],
  ["Break", "breakCount"],
] as const;

export function SongChartRow({ difficulty, charts, index, data, hasNoteCounts, hasTouch, standings }: {
  difficulty: string;
  charts: SongExtendedIdentified[];
  index: number;
  data: SongDetails;
  hasNoteCounts: boolean;
  hasTouch: boolean;
  standings?: Partial<Record<Region, RatingStanding>>;
}) {
  const t = useTranslations();
  const game = useGame();
  const latestChart: SongExtendedIdentified = charts.find(c => c.gameVersion === Math.max(...charts.map(c => c.gameVersion)))!;

  const difficultyPresentation = getGameDifficulty(game.id, codeOf(game.id, "difficulty", difficulty));
  const hasNoteData = latestChart.tapCount !== null;
  const totalNotes = hasNoteData
    ? (latestChart.tapCount ?? 0) + (latestChart.holdCount ?? 0) + (latestChart.slideCount ?? 0) + (latestChart.touchCount ?? 0) + (latestChart.breakCount ?? 0)
    : null;
  const chartScores = useMemo(() => getChartScores(charts, data.userScores), [charts, data.userScores]);

  return (
    <ResponsiveDialog key={difficulty}>
      <ResponsiveDialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group col-span-full grid cursor-pointer grid-cols-subgrid items-center gap-y-2 py-3 text-left text-sm tabular-nums hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
            index > 0 && "border-t"
          )}
        >
          <span className="flex min-w-0 items-center gap-2 pl-1 text-xs font-bold [overflow-wrap:anywhere] @xl:text-sm">
            <span className={cn("h-6 w-1 shrink-0 rounded-full", difficultyPresentation.classes.solidBg)} />
            {difficultyPresentation.label}
          </span>
          <span className="text-center font-semibold">
            <span className="sr-only">{t("db.common.level")} </span>
            <ChartLevel chart={latestChart} />
          </span>
          {hasNoteCounts && (
            <>
              <span className="text-center font-semibold">
                <span className="sr-only">{t("db.common.notes")} </span>
                {totalNotes ?? "—"}
              </span>
              <span className={cn(
                "grid text-center @max-xl:col-span-full @max-xl:row-start-2 @max-xl:mx-1 @max-xl:rounded-[12px] @max-xl:bg-muted/50 @max-xl:py-1.5 @max-xl:text-xs",
                !hasNoteData && "@max-xl:hidden",
                hasTouch ? "grid-cols-5" : "grid-cols-4"
              )}>
                {noteTypes.map(([label, field]) => (hasTouch || field !== "touchCount") && (
                  <span key={field}>
                    <span className="block text-[11px] text-muted-foreground @xl:sr-only">{label} </span>
                    {hasNoteData ? latestChart[field] ?? "—" : "—"}
                  </span>
                ))}
              </span>
            </>
          )}
          <ChevronRight className="size-4 justify-self-center text-muted-foreground group-hover:text-primary" aria-hidden="true" />
          {latestChart.noteDesigner && (
            <span className="col-span-full flex flex-wrap items-center gap-x-1.5 px-3 text-xs text-muted-foreground">
              <Pencil className="size-3" aria-hidden="true" />
              <span>{t("db.songs.detail.chartDesigner")}</span>
              <span className="font-medium text-foreground [overflow-wrap:anywhere]">{latestChart.noteDesigner}</span>
            </span>
          )}
          {Object.keys(chartScores).length > 0 && <ScoreGrid charts={charts} scores={chartScores} />}
        </button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent className="grid w-full gap-4 lg:max-w-fit">
        <SongChartDialogContent charts={charts} scores={chartScores} standings={standings} />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

function SongAvailability({ regions, userScores }: { regions: SongDetails["regions"]; userScores: SongDetails["userScores"] }) {
  const t = useTranslations();
  const [region, setRegion] = useState(() => regions.find(r => userScores?.[r.region])?.region ?? regions[0]?.region);
  if (regions.length === 0) return null;
  const single = regions.length === 1;

  return (
    <div className="space-y-3">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight">
        <Globe className="size-4 text-primary" />
        {t('db.songs.detail.availability')}
        {single && <span className="font-normal text-muted-foreground">· {t(`regions.${regions[0].region}`)}</span>}
      </h2>
      <Tabs className="@container" value={region} onValueChange={value => setRegion(value as Region)}>
        <TabsList className={cn("grid w-full", { 2: "grid-cols-2", 3: "grid-cols-3" }[regions.length], single && "hidden")}>
          {regions.map(r => (
            <TabsTrigger key={r.region} value={r.region} aria-label={t(`regions.${r.region}`)}>
              <span className="@md:hidden">{t(`regions.short.${r.region}`)}</span>
              <span className="hidden @md:inline">{t(`regions.${r.region}`)}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContents>
          {regions.map(r => (
            <TabsContent key={r.region} value={r.region} className="pt-2">
              <ConstantHistoryChart versions={r.versions} label={t('db.songs.detail.constants')} />
            </TabsContent>
          ))}
        </TabsContents>
      </Tabs>
    </div>
  );
}

export function SongDetailContent({ songName, artist, slug, type, parentIds, initialData, showDatabaseLink }: SongDetailContentProps) {
  const t = useTranslations();
  const game = useGame();
  const hasInitialData = !!initialData;
  const { data: session } = useSession();
  const viewerId = session?.user.id ?? null;
  const utils = trpc.useUtils();
  const previousViewerId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const previous = previousViewerId.current;
    previousViewerId.current = viewerId;
    if (previous === undefined || previous === null || previous === viewerId) return;
    void utils.user.getSongScores.reset();
    void utils.user.getSongRatingStanding.reset();
    void utils.user.getSongActivity.reset();
  }, [utils, viewerId]);
  const {
    data: fetchedData,
    isLoading,
    error,
  } = trpc.user.getSongDetails.useQuery(
    { game: game.id, songName, artist: artist ?? initialData?.artist, type, parentIds: parentIds ?? initialData?.parentIds },
    { enabled: !hasInitialData }
  );
  const { data: scoreData } = trpc.user.getSongScores.useQuery(
    { game: game.id, songName, artist: artist ?? initialData?.artist, type, parentIds: parentIds ?? initialData?.parentIds },
    { enabled: hasInitialData && viewerId !== null && supportsGameFeature(game, "scores") }
  );
  const { data: standingsData } = trpc.user.getSongRatingStanding.useQuery(
    { game: game.id, songName, artist: artist ?? initialData?.artist ?? fetchedData?.artist, type, parentIds: parentIds ?? initialData?.parentIds },
    { enabled: viewerId !== null && supportsGameFeature(game, "rating"), staleTime: 60000, retry: false },
  );
  // A disabled query still returns its cached data, so a signed-out viewer must not see the last viewer's.
  const standings = viewerId !== null ? standingsData : undefined;
  const { data: activityData } = trpc.user.getSongActivity.useQuery(
    { game: game.id, songName, artist: artist ?? initialData?.artist ?? fetchedData?.artist, type, parentIds: parentIds ?? initialData?.parentIds },
    { enabled: viewerId !== null && supportsGameFeature(game, "scores"), staleTime: 60000, retry: false },
  );
  const activity = viewerId !== null ? activityData : undefined;
  const data = useMemo(() => {
    if (!initialData) return fetchedData;
    return {
      ...initialData,
      userScores: scoreData?.viewerId === viewerId ? scoreData.userScores : undefined,
    };
  }, [fetchedData, initialData, scoreData, viewerId]);

  // Get the latest version's charts for display (prefer intl, then jp)
  const chartsByDifficulty: Map<string, SongExtendedIdentified[]> = useMemo(() => {
    return getChartsByDifficulty(data?.regions ?? []);
  }, [data?.regions]);

  const allCharts = useMemo(() => {
    return Array.from(chartsByDifficulty.values()).flat();
  }, [chartsByDifficulty]);
  const hasNoteCounts = supportsGameFeature(game, "note-counts") && allCharts.some(chart => chart.tapCount !== null);
  const hasTouch = allCharts.some(chart => chart.touchCount !== null);

  const insights = useMemo((): SongInsights => {
    const regionCharts: SongInsights["regionCharts"] = {};
    for (const chart of allCharts) {
      (regionCharts[chart.region] ??= []).push({ chart, score: data?.userScores?.[chart.region]?.[chart.difficulty] });
    }
    return { standings: standings ?? {}, history: activity?.history ?? {}, regionCharts };
  }, [allCharts, data?.userScores, standings, activity?.history]);

  // Pre-compute SEO summary inputs (visible prose paragraph below the header).
  const summary = useMemo(() => {
    if (!data || allCharts.length === 0) return null;
    const levels = allCharts.map((c) => c.levelPrecise).filter((l) => l > 0);
    if (levels.length === 0) return null;
    const minLevel = Math.min(...levels);
    const maxLevel = Math.max(...levels);
    const fmtLevel = (l: number) => (l % 10 === 0 ? String(Math.floor(l / 10)) : (l / 10).toFixed(1));
    return {
      minLevel: fmtLevel(minLevel),
      maxLevel: fmtLevel(maxLevel),
      chartCount: chartsByDifficulty.size,
      bpmFragment: data.bpm ? t('db.songs.detail.summaryBpmFragment', { bpm: data.bpm }) : '',
      versionName: getVersion(game.id, data.addedVersion)?.name ?? `Ver. ${data.addedVersion}`,
      chartLabel: t('db.songs.chartLabel', { type: data.type }),
    };
  }, [data, allCharts, chartsByDifficulty, t, game]);

  const videoSearchURL = useMemo(() => {
    if (!data) return null;
    const searchQuery = encodeURIComponent(`${game.brand.displayName} ${data.songName} ${data.artist}`);
    if (isGameCnExclusive(game)) {
      return `https://search.bilibili.com/all?keyword=${searchQuery}`;
    } else {
      return `https://www.youtube.com/results?search_query=${searchQuery}`;
    }
  }, [data, game]);

  // The drawer keeps the last song mounted while it closes, so its actions follow the URL rather than the mount.
  const tPalette = useTranslations("commandPalette");
  const pathname = usePathname();
  const onSongPage = safeDecodeURIComponent(pathname ?? "") === `/db/songs/${slug}`;
  const paletteActions = useMemo<PaletteItem[]>(() => !data || !onSongPage ? [] : [
    {
      id: "song:copy-link",
      group: "actions",
      title: tPalette("actions.copySongLink", { song: data.songName }),
      icon: Link2,
      keywords: ["share", "link", "url", data.songName],
      perform: () => {
        void navigator.clipboard.writeText(`${resolveBaseUrl()}/db/songs/${slug}`)
          .then(() => toast.success(tPalette("actions.copiedSongLink")), () => undefined);
      },
    },
    ...(videoSearchURL ? [{
      id: "song:video",
      group: "actions" as const,
      title: tPalette("actions.searchVideo", { song: data.songName }),
      icon: PlayCircle,
      keywords: ["video", "youtube", "bilibili", "chart", data.songName],
      perform: () => void window.open(videoSearchURL, "_blank", "noopener,noreferrer"),
    }] : []),
  ], [data, onSongPage, slug, videoSearchURL, tPalette]);
  useCommandPaletteActions("song-detail", paletteActions);

  if (!data) {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (error) {
      return (
        <div className="text-center py-20 text-muted-foreground">
          {t('db.songs.detail.loadFailed')}
        </div>
      );
    }
    return null;
  }

  const addedVersionInfo = getVersion(game.id, data.addedVersion);

  return (
    <SongInsightsContext.Provider value={insights}>
    <div className="space-y-6">
      <header className="flex items-center gap-4 rounded-2xl bg-primary/[.065] px-4 py-6 sm:gap-7 sm:p-7">
        <RecordSleeve className="w-[36%] max-w-60 shrink-0">
          <CoverImage
            coverUrl={data.cover}
            alt=""
            fill
            className="object-cover"
            sizes="(max-width: 640px) 32vw, 192px"
          />
        </RecordSleeve>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <div className="mb-2 flex flex-wrap items-center gap-2 pr-9">
            <ChartTypeBadge typeCode={codeOf(game.id, "chartType", data.type)} size="md" />
            <span className="text-xs font-medium">{data.genre}</span>
          </div>
          <h1 className="text-xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">{data.songName}</h1>
          <p className="mt-1 text-sm text-foreground/80 sm:text-base">{data.artist}</p>
          <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {!!data.bpm && (
              <div>
                <dt className="flex items-center gap-1 text-xs text-foreground/75"><Activity className="size-3" />{t("db.songs.detail.bpm")}</dt>
                <dd className="font-semibold tabular-nums">{data.bpm}</dd>
              </div>
            )}
            <div>
              <dt className="flex items-center gap-1 text-xs text-foreground/75"><Calendar className="size-3" />{t("db.songs.detail.added")}</dt>
              <dd className="font-semibold">{addedVersionInfo?.name ?? `Ver. ${data.addedVersion}`}</dd>
            </div>
          </dl>
        </div>
      </header>

      <div className="-mt-2 flex flex-wrap gap-2">
        {showDatabaseLink && (
          <Button asChild className="rounded-full">
            <Link href={`/db/songs/${encodeURIComponent(slug)}`} prefetch={false}>
              <Database className="w-4 h-4" />
              {t('db.songs.detail.openInDatabase', { brand: game.brand.productName })}
            </Link>
          </Button>
        )}
        <Button variant="outline" className="rounded-full bg-background" asChild>
          <Link href={`/db/songs/${slug}`} prefetch={false} onClick={async (e) => {
            e.preventDefault();
            await navigator.clipboard.writeText(`${resolveBaseUrl()}/db/songs/${slug}`)
              .then(() => toast.success(tPalette("actions.copiedSongLink")), () => undefined);
          }}>
            <Share className="size-4" />
            {t("db.songs.detail.share")}
          </Link>
        </Button>
        <Button variant="outline" className="rounded-full bg-background" asChild>
          <Link href={videoSearchURL ?? ""} target="_blank" rel="noopener noreferrer">
            {isGameCnExclusive(game) ? (<>
              <svg role="img" className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
                <g>
                  <path fill="none" d="M0 0h24v24H0z" />
                  <path d="M18.223 3.086a1.25 1.25 0 0 1 0 1.768L17.08 5.996h1.17A3.75 3.75 0 0 1 22 9.747v7.5a3.75 3.75 0 0 1-3.75 3.75H5.75A3.75 3.75 0 0 1 2 17.247v-7.5a3.75 3.75 0 0 1 3.75-3.75h1.166L5.775 4.855a1.25 1.25 0 1 1 1.767-1.768l2.652 2.652c.079.079.145.165.198.257h3.213c.053-.092.12-.18.199-.258l2.651-2.652a1.25 1.25 0 0 1 1.768 0zm.027 5.42H5.75a1.25 1.25 0 0 0-1.247 1.157l-.003.094v7.5c0 .659.51 1.199 1.157 1.246l.093.004h12.5a1.25 1.25 0 0 0 1.247-1.157l.003-.093v-7.5c0-.69-.56-1.25-1.25-1.25zm-10 2.5c.69 0 1.25.56 1.25 1.25v1.25a1.25 1.25 0 1 1-2.5 0v-1.25c0-.69.56-1.25 1.25-1.25zm7.5 0c.69 0 1.25.56 1.25 1.25v1.25a1.25 1.25 0 1 1-2.5 0v-1.25c0-.69.56-1.25 1.25-1.25z" />
                </g>
              </svg>
              bilibili 搜索
            </>) : (<>
              <svg role="img" className="w-4 h-4" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><title>YouTube</title><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" /></svg>
              {t('db.songs.detail.youtube')}
            </>)}
          </Link>
        </Button>
      </div>

      {/* Charts Grid */}
      {chartsByDifficulty.size > 0 && (
        <div className="@container space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <Music className="size-4 text-primary" />
            {t("db.songs.detail.charts")}
          </h2>
          <div className={cn(
            "grid border-b",
            hasNoteCounts
              ? "grid-cols-[minmax(0,1fr)_3.75rem_3.75rem_1.5rem] @xl:grid-cols-[7.5rem_4rem_4rem_minmax(0,1fr)_1.5rem]"
              : "grid-cols-[minmax(0,1fr)_5rem_1.5rem]"
          )}>
            <div className="col-span-full grid grid-cols-subgrid items-center border-b pb-2 text-center text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]">
              <span className="pl-4 text-left">{t("db.common.difficulty")}</span>
              <span>{t("db.common.level")}</span>
              {hasNoteCounts && (
                <>
                  <span>{t("db.common.notes")}</span>
                  <span className={cn("hidden @xl:grid", hasTouch ? "grid-cols-5" : "grid-cols-4")}>
                    {noteTypes.map(([label, field]) => (hasTouch || field !== "touchCount") && <span key={field}>{label}</span>)}
                  </span>
                </>
              )}
            </div>

            {/* Chart Rows */}
            {Array.from(chartsByDifficulty.entries()).map(([difficulty, charts], index) => (
              <SongChartRow
                key={`${difficulty}-${index}`}
                difficulty={difficulty}
                charts={charts}
                index={index}
                data={data}
                hasNoteCounts={hasNoteCounts}
                hasTouch={hasTouch}
                standings={standings}
              />
            ))}
          </div>
        </div>
      )}

      {activity && <SongRecentPlays plays={activity.recentPlays} showRegion={data.regions.length > 1} />}
      {activity && <SongPhotos photos={activity.albums} />}

      <SongAvailability regions={data.regions} userScores={data.userScores} />

      {summary && (
        <p className="border-t pt-4 text-sm leading-relaxed text-muted-foreground">
          {t('db.songs.detail.summary', {
            songName: data.songName,
            artist: data.artist,
            genre: data.genre,
            chartLabel: summary.chartLabel,
            versionName: summary.versionName,
            minLevel: summary.minLevel,
            maxLevel: summary.maxLevel,
            chartCount: summary.chartCount,
            bpmFragment: summary.bpmFragment,
          })}
        </p>
      )}

      <RelatedSongs songName={data.songName} artist={data.artist} type={data.type} charts={allCharts} inPlace={!!showDatabaseLink} />
    </div>
    </SongInsightsContext.Provider>
  );
}
