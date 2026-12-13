"use client";

import { Expand } from "@/components/animate-ui/primitives/effects/expand";
import { useId, useState } from "react";
import { subDays } from "date-fns";
import { ChevronDown, ImageDown, MapPin } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { Button } from "@tomomai/ui";
import type { RecentPlay } from "@/lib/trpc-types";
import { cn } from "@/lib/utils";
import { RecentPlayRow } from "./recent-play-row";
import { ratingChange, sessionRating, type PlaySession } from "./play-sessions";

export type PlayFilter = "all" | "gains" | number;

type SessionProps = {
  session: PlaySession<RecentPlay>;
  filter: PlayFilter;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onOpenCredit?: (at: number) => void;
};

const time = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
const day = { month: "short", day: "numeric", weekday: "short" } as const;

function SessionHeader({ session, count, creditCount, filtered }: {
  session: PlaySession<RecentPlay>;
  count: number;
  creditCount: number;
  filtered: boolean;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const now = useNow();
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const start = session.credits.at(-1)!.tracks[0].playedAt;
  const end = session.credits[0].tracks.at(-1)!.playedAt;
  const dateKey = (date: Date) => format.dateTime(date, { year: "numeric", month: "numeric", day: "numeric" });
  const date = dateKey(end);
  const heading = date === dateKey(now) ? t("recentPlays.today")
    : date === dateKey(subDays(now, 1)) ? t("recentPlays.yesterday")
    : format.dateTime(end, { ...day, year: "numeric" });
  const rating = filtered ? null : sessionRating(session);
  const delta = (n: number) => format.number(n, { signDisplay: "exceptZero" });
  const title = (
    <>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className="text-lg font-bold tracking-tight @sm:text-xl">{heading}</span>
        <span className="text-xs text-muted-foreground @sm:text-sm">
          {t("recentPlays.playCount", { count })} · {t("recentPlays.creditCount", { count: creditCount })}{session.partial && "…"}
        </span>
      </span>
      {rating && (
        <span className="ml-auto inline-flex shrink-0 items-center gap-1">
          <span className={cn("rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums",
            rating.change > 0 ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : rating.change < 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
          )}>
            <span className="sr-only">{t("common.rating")} </span>{delta(rating.change)}
          </span>
          <ChevronDown className={cn("size-4 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200", expanded && "rotate-180")} />
        </span>
      )}
    </>
  );

  return (
    <header>
      <h3>
        {rating ? (
          <button type="button" className="flex w-full cursor-pointer items-center gap-2 text-left focus-visible:outline-primary"
            aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} onClick={() => setExpanded(value => !value)}>
            {title}
          </button>
        ) : <span className="flex items-center">{title}</span>}
      </h3>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {session.partial && "…"}
          {dateKey(start) !== date && format.dateTime(start, day) + " "}
          {format.dateTime(start, time)}
          {start.getTime() !== end.getTime() && <>–{format.dateTime(end, time)}</>}
        </span>
        {session.venue && (
          <span className="flex min-w-0 items-center gap-1">
            <MapPin className="size-3.5 shrink-0" /><span className="break-words">{session.venue}</span>
          </span>
        )}
      </div>
      {rating && (
        <Expand open={expanded} id={panelId}>
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 text-xs tabular-nums @sm:text-sm">
            <div className="flex items-baseline gap-2 @max-sm:basis-full">
              <dt className="text-muted-foreground">{t("common.rating")}</dt>
              <dd className="font-semibold">{format.number(rating.before)} → {format.number(rating.after)}</dd>
            </div>
            {(["newCharts", "oldCharts"] as const).map(key => (
              <div key={key} className="flex items-baseline gap-1.5">
                <dt className="text-muted-foreground">{t(`recentPlays.${key}`)}</dt>
                <dd className={cn("font-semibold", rating[key] !== 0 && "text-primary")}>{delta(rating[key])}</dd>
              </div>
            ))}
          </dl>
        </Expand>
      )}
    </header>
  );
}

export function SessionSection({ session, filter, expandedIds, onToggleExpand, onOpenCredit }: SessionProps) {
  const format = useFormatter();
  const t = useTranslations("recentPlays");
  const credits = session.credits.map(credit => ({
    ...credit,
    visible: credit.tracks.filter(play => filter === "all" ||
      (filter === "gains" ? (ratingChange(play) ?? 0) > 0 : play.difficultyCode === filter)),
  })).filter(credit => credit.visible.length > 0);
  if (!credits.length) return null;

  return (
    <section className="min-w-0 space-y-3">
      <SessionHeader session={session} count={credits.reduce((sum, c) => sum + c.visible.length, 0)}
        creditCount={credits.length} filtered={filter !== "all"} />
      {credits.map(({ tracks, complete, visible }) => {
        const start = tracks[0].playedAt;
        const end = tracks.at(-1)!.playedAt;
        const times = format.dateTime(start, time) + (tracks.length > 1 ? "–" + format.dateTime(end, time) : "");
        return (
          <section key={String(tracks.at(-1)!.recentSongId)} className="rounded-lg bg-muted/35 px-2 @sm:px-3">
            <header className="flex min-h-10 items-center justify-between gap-2 border-b border-foreground/10 px-1.5 py-1">
              <h4 className="flex items-center gap-2 text-xs font-semibold tabular-nums">
                <span className="text-primary">{t("credit")}</span>
                <time dateTime={start.toISOString()}>{!complete && "…"}{times}</time>
              </h4>
              {complete && onOpenCredit && (
                <Button type="button" size="sm" variant="ghost" aria-label={`${t("exportCredit")} · ${times}`}
                  className="h-auto min-h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-primary"
                  onClick={() => onOpenCredit(Math.floor(start.getTime() / 1000))}>
                  <ImageDown className="size-4" />
                  <span className="@max-sm:hidden">{t("exportCredit")}</span>
                </Button>
              )}
            </header>
            <div className="divide-y divide-foreground/[.07]">
              {visible.map(play => (
                <RecentPlayRow key={String(play.recentSongId)} play={play}
                  onToggleExpand={onToggleExpand} isExpanded={expandedIds.has(String(play.recentSongId))} />
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}
