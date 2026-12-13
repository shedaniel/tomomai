"use client";
import { MAIMAI_CODES, codeToComboStatus, codeToSyncStatus, comboStatusToCode, difficultyToCode, syncStatusToCode } from "@/lib/games/maimai/codes";

import { useGame } from "@/components/providers/game-provider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@tomomai/ui/select-friendly";
import { TooltipFriendly, TooltipFriendlyContent, TooltipFriendlyTrigger, useTooltipFriendly } from "@tomomai/ui";
import { Button } from "@tomomai/ui";
import { MAIMAI_GRADES } from "@/lib/games/maimai/grades";
import { MAIMAI_PLATE_DIFFICULTIES, MAIMAI_PLATE_REQUIREMENTS, MAIMAI_PLATE_TYPES, type MaimaiPlateDifficulty, type MaimaiPlateType } from "@/lib/games/maimai/plates";
import { getGameDifficulty } from "@/lib/games/presentation";
import { getVersion } from "@/lib/games/versions";
import type { Region } from "@/lib/games/ids";
import { trpc } from "@/lib/trpc-client";
import { ArrowLeft, Award, ChartColumn, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { StatsCardSkeleton } from "./stats-card.skeleton";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { getTransition, STAGGER } from "@/lib/animation-constants";
import { useMediaQuery } from "@/hooks/use-media-query";
import { SongGridCard } from "@/components/player/songs/score-grid-card";
import { AutoHeight } from "@/components/animate-ui/primitives/effects/auto-height";
import { cn } from "@/lib/utils";
import type { RouterOutputs } from "@/lib/trpc-types";

type StatsResult = RouterOutputs["user"]["getPlayerStats"];
type StatsBucket = StatsResult["stats"][string][string];
type LevelStatsBucket = StatsResult["levels"][string][string][string];

interface StatsCardProps {
  region: Region;
  snapshotId?: string;
  /** Combo and sync counts, which a visitor sees only when the owner shares score details. */
  showScoreDetails: boolean;
  showPlates: boolean;
}

type Tier = { key: string; label: string; color: string; includes: string[] };

// Closes every bar: played charts that miss the last tier, so the empty track is only unplayed charts
const PLAYED_TIER: Tier = {
  key: "played",
  label: "",
  color: "bg-[repeating-linear-gradient(135deg,var(--color-zinc-400)_0_2px,transparent_2px_5px)] dark:bg-[repeating-linear-gradient(135deg,var(--color-zinc-500)_0_2px,transparent_2px_5px)]",
  includes: [],
};

// Cumulative steps from best to worst; A also counts AA and AAA, lower grades are left out
const GRADE_TIERS: Tier[] = [
  { key: "SSS+", label: "SSS+", color: "bg-amber-300", includes: ["SSS+"] },
  { key: "SSS", label: "SSS", color: "bg-amber-500", includes: ["SSS"] },
  { key: "SS+", label: "SS+", color: "bg-orange-400", includes: ["SS+"] },
  { key: "SS", label: "SS", color: "bg-orange-600", includes: ["SS"] },
  { key: "S+", label: "S+", color: "bg-rose-400", includes: ["S+"] },
  { key: "S", label: "S", color: "bg-rose-600", includes: ["S"] },
  { key: "A", label: "A", color: "bg-sky-500", includes: ["AAA", "AA", "A"] },
];

const FC_TIERS: Tier[] = [
  { key: "ap+", label: "AP+", color: "bg-amber-300", includes: ["ap+"] },
  { key: "ap", label: "AP", color: "bg-amber-500", includes: ["ap"] },
  { key: "fc+", label: "FC+", color: "bg-emerald-400", includes: ["fc+"] },
  { key: "fc", label: "FC", color: "bg-emerald-600", includes: ["fc"] },
];

const FS_TIERS: Tier[] = [
  { key: "fdx+", label: "FDX+", color: "bg-violet-300", includes: ["fdx+"] },
  { key: "fdx", label: "FDX", color: "bg-violet-500", includes: ["fdx"] },
  { key: "fs+", label: "FS+", color: "bg-sky-300", includes: ["fs+"] },
  { key: "fs", label: "FS", color: "bg-sky-500", includes: ["fs"] },
  { key: "sync", label: "SYNC", color: "bg-cyan-700", includes: ["sync"] },
];

const MAX_LEVEL_ROWS = 8;

/** Combo and sync counts are keyed by status key, so the tiers can name them. */
type Counts = { grades: Record<string, number>; fc: Record<string, number>; fs: Record<string, number>; charts: number; played: number };
type LevelRow = Counts & { key: string; label: string };

function emptyCounts(): Counts {
  return { grades: {}, fc: {}, fs: {}, charts: 0, played: 0 };
}

function addCounts(target: Record<string, number>, source: Record<string, number>, toKey: (key: string) => string = key => key) {
  for (const [key, count] of Object.entries(source)) {
    const targetKey = toKey(key);
    target[targetKey] = (target[targetKey] ?? 0) + count;
  }
}

function mergeCounts(target: Counts, source: Counts) {
  addCounts(target.grades, source.grades);
  addCounts(target.fc, source.fc);
  addCounts(target.fs, source.fs);
  target.charts += source.charts;
  target.played += source.played;
}

function mergeBucket(target: Counts, bucket: LevelStatsBucket) {
  addCounts(target.grades, bucket.grades);
  addCounts(target.fc, bucket.statuses.comboStatus ?? {}, code => codeToComboStatus(Number(code)));
  addCounts(target.fs, bucket.statuses.syncStatus ?? {}, code => codeToSyncStatus(Number(code)));
  target.charts += bucket.charts;
  target.played += bucket.total;
}

function levelValue(level: string) {
  return parseFloat(level) + (level.endsWith("+") ? 0.5 : 0);
}

function tierPhrase(t: (key: string, values?: Record<string, string>) => string, tier: Tier) {
  return tier === PLAYED_TIER ? t("played") : t("orBetter", { tier: tier.label });
}

function tierSegments(row: Counts, tiers: Tier[], field: "grades" | "fc" | "fs") {
  const counts = tiers.map(tier => tier.includes.reduce((sum, key) => sum + (row[field][key] ?? 0), 0));
  const reached = counts.reduce((sum, count) => sum + count, 0);
  counts.push(Math.max(0, row.played - reached));
  return [...tiers, PLAYED_TIER].map((tier, index) => ({
    tier,
    count: counts[index],
    cumulative: counts.slice(0, index + 1).reduce((sum, count) => sum + count, 0),
  }));
}

function GradeSummary({ row }: { row: LevelRow }) {
  const t = useTranslations("playerStats");
  const format = useFormatter();
  const grades = MAIMAI_GRADES.map(({ label }) => ({
    label,
    count: row.grades[label] ?? 0,
    color: GRADE_TIERS.find(tier => tier.includes.includes(label))?.color ?? "bg-zinc-400",
  })).filter(grade => grade.count > 0);

  return (
    <section className="grid items-center gap-4 border-y py-5 @xl:grid-cols-[auto_1fr] @xl:gap-8">
      <div className="flex flex-wrap items-baseline gap-x-2 @xl:block">
        <h3 className="text-sm font-semibold">{t("played")}</h3>
        <p className="flex items-baseline gap-2 tabular-nums">
          <strong className="text-3xl tracking-tight text-primary">{format.number(row.played)}</strong>
          <span className="text-sm text-muted-foreground">/ {t("chartCount", { count: row.charts })}</span>
        </p>
      </div>
      {grades.length > 0 && (
        <div className="min-w-0 space-y-3">
          <div aria-hidden className="flex h-4 overflow-hidden rounded-full">
            {grades.map(({ label, count, color }) => (
              <span key={label} className={cn("border-r border-background last:border-0", color)} style={{ flex: count }} />
            ))}
          </div>
          <dl aria-label={t("achievementGrades")} className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs tabular-nums">
            {grades.map(({ label, count, color }) => (
              <div key={label} className="flex items-center gap-1.5">
                <dt className="flex items-center gap-1 font-medium">
                  <span className={cn("size-2 rounded-full", color)} />{label}
                </dt>
                <dd className="font-bold">{format.number(count)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

function TierBreakdown({ row, segments }: { row: LevelRow; segments: ReturnType<typeof tierSegments> }) {
  const { isTouch } = useTooltipFriendly();
  const percent = (count: number) => row.charts > 0 ? (count / row.charts) * 100 : 0;
  return (
    <div className={cn("grid grid-cols-[auto_1fr_auto] items-center tabular-nums", isTouch ? "gap-x-4 gap-y-2.5 text-sm" : "gap-x-3 gap-y-1 text-xs")}>
      {segments.map(segment => (
        <OrBetterRow key={segment.tier.key} segment={segment} percent={percent(segment.cumulative)} isTouch={isTouch} />
      ))}
    </div>
  );
}

function OrBetterRow({ segment, percent, isTouch }: { segment: ReturnType<typeof tierSegments>[number]; percent: number; isTouch: boolean }) {
  const t = useTranslations("playerStats");
  return (
    <>
      <span className="inline-flex items-center gap-1.5 font-medium">
        <span className={cn("rounded-sm", isTouch ? "h-2.5 w-2.5" : "h-2 w-2", segment.tier.color)} />
        {tierPhrase(t, segment.tier)}
      </span>
      <span className="text-right text-muted-foreground">{segment.cumulative.toLocaleString()}</span>
      <span className="text-right w-14">{percent.toFixed(1)}%</span>
    </>
  );
}

function StatsBar({ row, tiers, field, className }: { row: LevelRow; tiers: Tier[]; field: "grades" | "fc" | "fs"; className?: string }) {
  const t = useTranslations("playerStats");
  const segments = tierSegments(row, tiers, field);
  const percent = (count: number) => row.charts > 0 ? (count / row.charts) * 100 : 0;
  const describe = (segment: typeof segments[number]) => t("tierTooltip", {
    tier: tierPhrase(t, segment.tier),
    count: segment.cumulative.toLocaleString(),
    total: row.charts.toLocaleString(),
    percent: percent(segment.cumulative).toFixed(1),
  });
  return (
    <TooltipFriendly delayDuration={0}>
      <TooltipFriendlyTrigger asChild>
        {/* Padding widens the hover target beyond the thin bar */}
        <div className="-my-1.5 py-1.5 cursor-default" role="img" aria-label={`${row.label}: ${segments.map(describe).join(", ")}`}>
          <div className={cn("flex h-3 w-full overflow-hidden rounded-full bg-muted outline outline-1 -outline-offset-1 outline-black/10 dark:outline-transparent", className)}>
            {segments.map(segment => segment.count > 0 && (
              <div
                key={segment.tier.key}
                className={cn("h-full motion-safe:transition-[width] motion-safe:duration-300 ease-out", segment.tier.color)}
                style={{ width: `${percent(segment.count)}%` }}
              />
            ))}
          </div>
        </div>
      </TooltipFriendlyTrigger>
      <TooltipFriendlyContent
        side="top"
        className="min-w-52"
        title={
          <span className="flex items-baseline justify-between gap-4">
            <span>{row.label}</span>
            <span className="font-normal text-muted-foreground">{t("chartCount", { count: row.charts })}</span>
          </span>
        }
        description={t("breakdownDescription")}
      >
        <TierBreakdown row={row} segments={segments} />
      </TooltipFriendlyContent>
    </TooltipFriendly>
  );
}

type LevelBreakdown = { all: LevelRow; top: LevelRow[]; group: LevelRow | null; rest: LevelRow[] };

const ROW_GRID = "grid grid-cols-[4rem_1fr_2.75rem] sm:grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 sm:gap-3";

function StatsRowContent({ row, tiers, field, emphasized = false, nested = false, label }: {
  row: LevelRow;
  tiers: Tier[];
  field: "grades" | "fc" | "fs";
  emphasized?: boolean;
  nested?: boolean;
  label?: React.ReactNode;
}) {
  return (
    <>
      <span className={cn(
        "text-sm truncate text-left",
        emphasized ? "font-semibold" : "font-medium",
        nested && "pl-3.5 text-muted-foreground",
      )}>{label ?? row.label}</span>
      <StatsBar row={row} tiers={tiers} field={field} className={emphasized ? "h-4" : undefined} />
      <span className="text-xs text-muted-foreground text-right tabular-nums">{row.charts.toLocaleString()}</span>
    </>
  );
}

function StatsSection({ title, breakdown, tiers, field }: {
  title: string;
  breakdown: LevelBreakdown;
  tiers: Tier[];
  field: "grades" | "fc" | "fs";
}) {
  const t = useTranslations("playerStats");
  const [expanded, setExpanded] = useState(false);
  const { all, top, group, rest } = breakdown;
  const rowMotion = (index: number) => ({
    initial: { opacity: 0, x: -10 },
    animate: { opacity: 1, x: 0 },
    transition: getTransition({ duration: 0.2, delay: STAGGER.calculateDelay(index, 0.03) }),
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h3 className="text-base font-semibold tracking-tight">{title}</h3>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {tierSegments(all, tiers, field).map(({ tier, cumulative }) => (
            <span key={tier.key} className="inline-flex items-center gap-1.5">
              <span className={cn("size-2 rounded-full", tier.color)} />
              <span className="font-medium">{tier === PLAYED_TIER ? t("played") : tier.label}</span>
              <span className="text-muted-foreground tabular-nums">
                {all.charts > 0 ? ((cumulative / all.charts) * 100).toFixed(0) : 0}%
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="space-y-2.5">
        <motion.div {...rowMotion(0)} className={cn(ROW_GRID, "pb-2.5 border-b")}>
          <StatsRowContent row={all} tiers={tiers} field={field} emphasized />
        </motion.div>
        {top.map((row, index) => (
          <motion.div key={row.key} {...rowMotion(index + 1)} className={ROW_GRID}>
            <StatsRowContent row={row} tiers={tiers} field={field} />
          </motion.div>
        ))}
        {group && (
          <motion.div {...rowMotion(top.length + 1)}>
            <button
              type="button"
              onClick={() => setExpanded(value => !value)}
              aria-expanded={expanded}
              aria-label={t(expanded ? "collapseLevels" : "expandLevels", { level: rest[0]?.key ?? "" })}
              className={cn(ROW_GRID, "w-[calc(100%+1rem)] -mx-2 px-2 py-1 rounded-xl hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
            >
              <StatsRowContent
                row={group}
                tiers={tiers}
                field={field}
                label={
                  <span className="inline-flex items-center gap-1">
                    {group.label}
                    <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200", expanded && "rotate-180")} />
                  </span>
                }
              />
            </button>
            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div
                  key="rest"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={getTransition({ duration: 0.24, ease: [0.4, 0, 0.2, 1] })}
                  className="overflow-hidden"
                >
                  <div className="relative space-y-2.5 pt-2.5 before:absolute before:left-1 before:top-2.5 before:bottom-1 before:w-px before:bg-border">
                    {rest.map((row, index) => (
                      <motion.div
                        key={row.key}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={getTransition({ duration: 0.18, delay: STAGGER.calculateDelay(index, 0.015, 0.08) })}
                        className={ROW_GRID}
                      >
                        <StatsRowContent row={row} tiers={tiers} field={field} nested />
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </div>
    </div>
  );
}

function plateCount(bucket: StatsBucket, plate: MaimaiPlateType): number {
  const requirement = MAIMAI_PLATE_REQUIREMENTS[plate];
  if ("comboStatus" in requirement) {
    return requirement.comboStatus.reduce((sum, key) => sum + (bucket.statuses.comboStatus?.[comboStatusToCode(key)] ?? 0), 0);
  }
  if ("syncStatus" in requirement) {
    return requirement.syncStatus.reduce((sum, key) => sum + (bucket.statuses.syncStatus?.[syncStatusToCode(key)] ?? 0), 0);
  }
  return MAIMAI_GRADES.filter(grade => grade.min >= requirement.minScore).reduce((sum, grade) => sum + (bucket.grades[grade.label] ?? 0), 0);
}

const PLATE_LABELS: Record<MaimaiPlateType, string> = {
  kiwami: "極",
  shou: "将",
  shin: "神",
  maimai: "舞舞",
};

// Plates Grid Component
interface PlatesGridProps {
  data: StatsResult;
  selectedVersion: string;
  region: Region;
  snapshotId?: string;
}

function PlatesGrid({ data, selectedVersion, region, snapshotId }: PlatesGridProps) {
  const t = useTranslations();
  const isDesktop = useMediaQuery("(min-width: 768px)", { initializeWithValue: false });
  const [expandedCell, setExpandedCell] = useState<{ plateType: MaimaiPlateType; difficulty: MaimaiPlateDifficulty } | null>(null);

  const isExpanded = expandedCell !== null && selectedVersion !== "all";

  // Fetch songs for expanded cell
  const { data: ownPlateSongs, isLoading: ownSongsLoading } = trpc.maimai.getPlateSongs.useQuery(
    {
      region,
      version: selectedVersion,
      difficulty: expandedCell?.difficulty as any,
      plateType: expandedCell?.plateType as any,
    },
    {
      enabled: isExpanded && !snapshotId,
    }
  );
  const { data: publicPlateSongs, isLoading: publicSongsLoading } = trpc.maimai.getPublicPlateSongs.useQuery(
    {
      snapshotId: snapshotId!,
      version: selectedVersion,
      difficulty: expandedCell?.difficulty as any,
      plateType: expandedCell?.plateType as any,
    },
    {
      enabled: isExpanded && !!snapshotId,
    }
  );
  const plateSongs = snapshotId ? publicPlateSongs : ownPlateSongs;
  const isSongsLoading = snapshotId ? publicSongsLoading : ownSongsLoading;

  // Calculate plate progress for a specific version
  const plateProgress = useMemo(() => {
    if (!data || selectedVersion === "all") return null;

    const versionData = data.stats[selectedVersion];
    if (!versionData) return null;

    const totalSongs: Record<string, number> = {};
    const progress: Record<MaimaiPlateType, Record<string, number>> = {
      kiwami: {},
      shou: {},
      shin: {},
      maimai: {},
    };

    // Initialize counts
    for (const difficulty of MAIMAI_PLATE_DIFFICULTIES) {
      totalSongs[difficulty] = data.totalSongs[selectedVersion]?.[difficultyToCode(difficulty)] || 0;
      progress.kiwami[difficulty] = 0;
      progress.shou[difficulty] = 0;
      progress.shin[difficulty] = 0;
      progress.maimai[difficulty] = 0;
    }

    for (const difficulty of MAIMAI_PLATE_DIFFICULTIES) {
      const diffData = versionData[difficultyToCode(difficulty)];
      if (!diffData) continue;
      for (const plate of MAIMAI_PLATE_TYPES) progress[plate][difficulty] = plateCount(diffData, plate);
    }

    return { progress, totalSongs };
  }, [data, selectedVersion]);

  if (!plateProgress) {
    return (
      <div className="text-center text-muted-foreground py-8">
        {t('playerStats.selectVersionForPlates')}
      </div>
    );
  }

  const { progress, totalSongs } = plateProgress;

  return (
    <div className="space-y-6">
      {MAIMAI_PLATE_TYPES.map((plateType, plateIndex) => {
        const plateLabel = PLATE_LABELS[plateType];
        const plateDescription = t(`playerStats.plates.${plateType}`);

        return (
          <motion.div
            key={plateType}
            initial={{ opacity: 0, ...(isDesktop ? { x: -10 } : { y: 10 }) }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            transition={getTransition({
              duration: 0.3,
              delay: STAGGER.calculateDelay(plateIndex, 0.08),
              ease: [0.4, 0, 0.2, 1],
            })}
            className="space-y-3"
          >
            <div className="flex items-center gap-2 sm:gap-3">
              <div className={cn(
                "flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 text-xl sm:text-2xl font-bold bg-primary/10 text-primary rounded-full shrink-0",
                plateLabel.length === 2 && "text-base sm:text-lg"
              )}>
                {plateLabel}
              </div>
              <div className="min-w-0">
                <h4 className="font-semibold text-sm sm:text-base text-pretty">{plateDescription}</h4>
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 @2xl:grid-cols-4 gap-3">
                {MAIMAI_PLATE_DIFFICULTIES.map((difficulty) => {
                  const count = progress[plateType][difficulty] || 0;
                  const total = totalSongs[difficulty] || 0;
                  const percentage = total > 0 ? (count / total) * 100 : 0;
                  const isComplete = count === total && total > 0;
                  const { classes: diffColor, label: difficultyLabel } = getGameDifficulty("maimai", difficultyToCode(difficulty));
                  const isExpanded = expandedCell?.plateType === plateType && expandedCell?.difficulty === difficulty;
                  const notMeetingCount = total - count;

                  return (
                    <button
                      key={difficulty}
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedCell(null);
                        } else if (notMeetingCount > 0) {
                          setExpandedCell({ plateType, difficulty });
                        }
                      }}
                      disabled={notMeetingCount === 0}
                      type="button"
                      aria-expanded={notMeetingCount > 0 ? isExpanded : undefined}
                      className={cn(
                        "group min-w-0 space-y-2 rounded-xl p-3 text-left ring-1 ring-inset enabled:cursor-pointer enabled:hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary",
                        isExpanded || isComplete ? cn("bg-muted/60 ring-2", diffColor.ring) : "ring-border",
                      )}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                          <span className={cn("ml-0.5 size-2 shrink-0 rounded-full ring-2", diffColor.ring)} />
                          {difficultyLabel}
                        </span>
                        {notMeetingCount > 0 && (
                          <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground motion-safe:transition-transform", isExpanded && "rotate-90")} />
                        )}
                      </span>
                      <span className="block text-xl font-bold tabular-nums">
                        {count}<span className="ml-1 text-xs font-medium text-muted-foreground">/ {total}</span>
                      </span>
                      <span className="block h-1.5 overflow-hidden rounded-full bg-muted-foreground/15">
                        <span className={cn("block h-full rounded-full", diffColor.solidBg)} style={{ width: percentage + "%" }} />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Expanded Songs View */}
              <AnimatePresence>
                {MAIMAI_PLATE_DIFFICULTIES.map((difficulty) => {
                  const isExpanded = expandedCell?.plateType === plateType && expandedCell?.difficulty === difficulty;
                  if (!isExpanded) return null;

                  return (
                    <motion.div
                      key={`${plateType}-${difficulty}-expanded`}
                      className="overflow-clip"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={getTransition({ duration: 0.24, ease: [0.4, 0, 0.2, 1] })}
                    >
                      <div className="rounded-2xl border border-border">
                        <AutoHeight deps={[isSongsLoading, plateSongs]} className="p-3 sm:p-4">
                          <h5 className="text-xs sm:text-sm font-semibold mb-2 sm:mb-3">
                            {t('playerStats.songsNotMeeting', { requirement: t(`playerStats.plates.${plateType}`) })}
                          </h5>
                          {isSongsLoading ? (
                            <div className="flex justify-center py-8">
                              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                            </div>
                          ) : plateSongs && plateSongs.length > 0 ? (
                            <div className="grid grid-cols-2 gap-x-4 gap-y-6 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-5">
                              {plateSongs.map((song) => (
                                <SongGridCard key={song.songId} song={song} />
                              ))}
                            </div>
                          ) : (
                            <p className="text-center text-muted-foreground py-4">
                              {t('playerStats.noSongsToDisplay')}
                            </p>
                          )}
                        </AutoHeight>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}


export function StatsCard({ region, snapshotId, showScoreDetails, showPlates }: StatsCardProps) {
  const game = useGame().id;
  const t = useTranslations();
  const { data: ownData, isLoading: ownLoading } = trpc.user.getPlayerStats.useQuery(
    { game, region },
    { enabled: !snapshotId }
  );
  const { data: publicData, isLoading: publicLoading } = trpc.user.getPublicPlayerStats.useQuery(
    { game, snapshotId: snapshotId! },
    { enabled: !!snapshotId }
  );
  const data = snapshotId ? publicData : ownData;
  const isLoading = snapshotId ? publicLoading : ownLoading;

  const [selectedVersion, setSelectedVersion] = useState<string>("all");
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"stats" | "plates">("stats");

  const levelBreakdown = useMemo<LevelBreakdown | null>(() => {
    if (!data) return null;
    const byLevel = new Map<string, Counts>();
    for (const [version, difficulties] of Object.entries(data.levels)) {
      if (selectedVersion !== "all" && version !== selectedVersion) continue;
      for (const [difficulty, levels] of Object.entries(difficulties)) {
        if (selectedDifficulty !== "all" && difficulty !== selectedDifficulty) continue;
        for (const [level, bucket] of Object.entries(levels)) {
          if (!byLevel.has(level)) byLevel.set(level, emptyCounts());
          mergeBucket(byLevel.get(level)!, bucket);
        }
      }
    }

    const levels = [...byLevel.keys()].sort((a, b) => levelValue(b) - levelValue(a));
    const toRow = (level: string): LevelRow => ({ ...byLevel.get(level)!, key: level, label: t('playerStats.level', { level }) });
    const all: LevelRow = { ...emptyCounts(), key: "all", label: t('playerStats.allLevels') };
    for (const counts of byLevel.values()) mergeCounts(all, counts);

    const rest = levels.slice(MAX_LEVEL_ROWS).map(toRow);
    let group: LevelRow | null = null;
    if (rest.length > 0) {
      group = { ...emptyCounts(), key: "rest", label: t('playerStats.levelAndBelow', { level: rest[0].key }) };
      for (const row of rest) mergeCounts(group, row);
    }
    return { all, top: levels.slice(0, MAX_LEVEL_ROWS).map(toRow), group, rest };
  }, [data, selectedVersion, selectedDifficulty, t]);

  // Get available versions from data
  const availableVersions = useMemo(() => {
    if (!data) return [];
    return Object.keys(data.stats).map(versionId => {
      const versionInfo = getVersion(game, Number(versionId));
      return {
        id: versionId,
        name: versionInfo?.shortName || `Version ${versionId}`,
      };
    }).sort((a, b) => parseInt(a.id) - parseInt(b.id));
  }, [data, game]);

  if (isLoading) {
    return <StatsCardSkeleton />;
  }

  if (!data || Object.keys(data.stats).length === 0) {
    return (
      <div className="p-8 text-center w-full h-[calc(100vh-20rem)] flex flex-col items-center justify-center">
        <p className="text-muted-foreground">{t('playerStats.noDataAvailable')}</p>
      </div>
    );
  }

  const showingPlates = showPlates && viewMode === "plates";
  const version = showingPlates && selectedVersion === "all"
    ? availableVersions.at(-1)?.id ?? selectedVersion
    : selectedVersion;

  return (
    <div className="@container space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <ChartColumn className="size-5 text-primary" />
            {t('playerStats.title')}
          </h2>
          {showPlates && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewMode(viewMode === "stats" ? "plates" : "stats")}
            >
              {viewMode === "plates" ? (
                <><ArrowLeft />{t('playerStats.backToStats')}</>
              ) : (
                <><Award />{t('playerStats.viewPlatesProgress')}</>
              )}
            </Button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select value={version} onValueChange={setSelectedVersion}>
            <SelectTrigger aria-label={t("playerStats.selectVersion")} className="min-w-0 flex-1 @lg:w-48 @lg:flex-none">
              <SelectValue placeholder={t('playerStats.selectVersion')} />
            </SelectTrigger>
            <SelectContent label={t('playerStats.selectVersion')}>
              {!showingPlates && <SelectItem value="all">{t('playerStats.allVersions')}</SelectItem>}
              {availableVersions.map(version => (
                <SelectItem key={version.id} value={version.id}>
                  {version.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {viewMode === "stats" && (
            <Select value={selectedDifficulty} onValueChange={setSelectedDifficulty}>
              <SelectTrigger aria-label={t("playerStats.selectDifficulty")} className="min-w-0 flex-1 @lg:w-48 @lg:flex-none">
                <SelectValue placeholder={t('playerStats.selectDifficulty')} />
              </SelectTrigger>
              <SelectContent label={t('playerStats.selectDifficulty')}>
                <SelectItem value="all">{t('playerStats.allDifficulties')}</SelectItem>
                {MAIMAI_CODES.difficulty.map(difficulty => (
                  <SelectItem key={difficulty} value={String(difficultyToCode(difficulty))}>
                    {getGameDifficulty("maimai", difficultyToCode(difficulty)).label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>
      <div className="space-y-8">
        {showingPlates ? (
          <PlatesGrid key={version} data={data} selectedVersion={version} region={region} snapshotId={snapshotId} />
        ) : (
          <>
            {!levelBreakdown || levelBreakdown.all.charts === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {t('playerStats.noMatchingScores')}
              </p>
            ) : (
              <>
                <GradeSummary row={levelBreakdown.all} />
                <StatsSection title={t('playerStats.achievementGrades')} breakdown={levelBreakdown} tiers={GRADE_TIERS} field="grades" />
                {showScoreDetails && (
                  <>
                    <StatsSection title={t('playerStats.fullCombo')} breakdown={levelBreakdown} tiers={FC_TIERS} field="fc" />
                    <StatsSection title={t('playerStats.fullSync')} breakdown={levelBreakdown} tiers={FS_TIERS} field="fs" />
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
