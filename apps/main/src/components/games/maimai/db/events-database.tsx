"use client";

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc-client";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useRouter, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { EVENT_STEP_TYPE_KEYS, normType } from "@/lib/games/maimai/events";
import { useGame } from "@/components/providers/game-provider";
import { Loader2, ArrowLeft, Search, Calendar } from "lucide-react";
import { Button } from "@tomomai/ui";
import { Input } from "@tomomai/ui";
import { searchItems } from "@tomomai/utils/search";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@tomomai/ui";

type EventStatus = "active" | "ended" | "upcoming";

/** If end date is missing, assume the event ends 14 months after start. */
function inferEnd(start: Date): Date {
  const d = new Date(start);
  d.setMonth(d.getMonth() + 14);
  return d;
}

/**
 * Parse "オンゲキちほー5" → { base: "オンゲキちほー", num: 5 }
 * Parse "トリコロちほー" → { base: "トリコロちほー", num: 1 }
 */
function parseEventSeries(name: string): { base: string; num: number } {
  const match = name.match(/^(.+?)(\d+)$/);
  if (match) return { base: match[1], num: parseInt(match[2], 10) };
  return { base: name, num: 1 };
}

/** Get date-based status without considering superseded flag. */
function getRawEventStatus(
  periods: Array<{ start: string | null; end: string | null }>,
): "active" | "ended" | "upcoming" {
  const now = new Date();
  for (const period of periods) {
    const start = period.start ? new Date(period.start) : null;
    const end = period.end ? new Date(period.end) : (start ? inferEnd(start) : null);
    if (start && end) {
      if (now >= start && now <= end) return "active";
      if (now < start) return "upcoming";
    } else if (!start && end) {
      if (now <= end) return "active";
    }
  }
  if (periods.length === 0) return "ended";
  const allEnded = periods.every((p) => {
    const start = p.start ? new Date(p.start) : null;
    const end = p.end ? new Date(p.end) : (start ? inferEnd(start) : null);
    return end && now > end;
  });
  if (allEnded) return "ended";
  return "upcoming";
}

/**
 * Build a set of event names that have been superseded by a higher-numbered successor.
 * An event is only superseded if a higher-numbered sibling is currently active or upcoming.
 */
function findSupersededEvents(
  events: Array<{ name: string; periods: Array<{ start: string | null; end: string | null }> }>,
): Set<string> {
  const parsed = events.map((e) => ({
    name: e.name,
    periods: e.periods,
    rawStatus: getRawEventStatus(e.periods),
    ...parseEventSeries(e.name),
  }));

  // For each series base, find the max number among active/upcoming events
  const seriesActiveMax = new Map<string, number>();
  for (const { base, num, rawStatus } of parsed) {
    if (rawStatus !== "ended") {
      seriesActiveMax.set(base, Math.max(seriesActiveMax.get(base) ?? 0, num));
    }
  }

  const superseded = new Set<string>();
  for (const { name, base, num } of parsed) {
    const activeMax = seriesActiveMax.get(base);
    if (activeMax !== undefined && num < activeMax) {
      superseded.add(name);
    }
  }
  return superseded;
}

function getEventStatus(
  periods: Array<{ start: string | null; end: string | null }>,
  superseded: boolean,
): EventStatus {
  const now = new Date();
  for (const period of periods) {
    const start = period.start ? new Date(period.start) : null;
    const end = period.end ? new Date(period.end) : (start ? inferEnd(start) : null);
    if (start && end) {
      if (now >= start && now <= end) return superseded ? "ended" : "active";
      if (now < start) return "upcoming";
    } else if (!start && end) {
      if (now <= end) return superseded ? "ended" : "active";
    }
  }
  if (periods.length === 0) return "ended";
  const allEnded = periods.every((p) => {
    const start = p.start ? new Date(p.start) : null;
    const end = p.end ? new Date(p.end) : (start ? inferEnd(start) : null);
    return end && now > end;
  });
  if (allEnded) return "ended";
  if (superseded) return "ended";
  return "upcoming";
}

function SectionHeader({ status }: { status: EventStatus }) {
  const t = useTranslations("db.events");
  return (
    <div className="px-3 pt-4 pb-1 text-xs font-semibold text-primary">
      {t(status)}
    </div>
  );
}

function formatPeriod(period: { start: string | null; end: string | null }) {
  const start = period.start ?? "?";
  const end = period.end ?? "?";
  return `${start} ~ ${end}`;
}

function formatDistance(distance: number): string {
  return `${distance}km`;
}

const STATUS_ORDER: Record<EventStatus, number> = { active: 0, upcoming: 1, ended: 2 };


const EVENT_SEARCH_FIELDS = [{ get: (event: { name: string }) => event.name }];
export function EventsDatabase() {
  const t = useTranslations("db.events");
  const { brand } = useGame();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedEventName = searchParams.get("event");
  const [search, setSearch] = useState("");

  const { data: events, isLoading } = trpc.maimai.getEvents.useQuery();

  const eventsWithStatus = useMemo(() => {
    if (!events) return [];
    const superseded = findSupersededEvents(events);
    return events.map((e) => ({
      ...e,
      status: getEventStatus(e.periods, superseded.has(e.name)),
    }));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const filtered = search.trim()
      ? searchItems(eventsWithStatus, EVENT_SEARCH_FIELDS, search)
      : eventsWithStatus;
    return filtered.sort((a, b) => {
      const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      const latestStart = (periods: typeof a.periods) =>
        periods.reduce<string | null>((max, p) => {
          if (!p.start) return max;
          return !max || p.start > max ? p.start : max;
        }, null);
      const aStart = latestStart(a.periods);
      const bStart = latestStart(b.periods);
      if (aStart && bStart) return bStart.localeCompare(aStart);
      if (aStart) return -1;
      if (bStart) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [eventsWithStatus, search]);

  const selectedEvent = useMemo(
    () => eventsWithStatus.find((e) => e.name === selectedEventName) ?? null,
    [eventsWithStatus, selectedEventName],
  );

  const selectEvent = (name: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("event", name);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const clearSelection = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("event");
    const str = params.toString();
    router.replace(str ? `${pathname}?${str}` : pathname, { scroll: false });
  };

  const pageHeader = (
    <header className="space-y-1">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
        {t("description", { game: brand.displayName })}
      </p>
    </header>
  );

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 pt-3">
        {pageHeader}
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!events || events.length === 0) {
    return (
      <div className="flex flex-col gap-4 pt-3">
        {pageHeader}
        <div className="text-center py-16 text-muted-foreground">
          {t("noEvents")}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pt-3">
      {pageHeader}

      <div className="flex flex-col md:flex-row md:items-start gap-6">

      {/* Sidebar */}
      <aside
        className={cn(
          "md:w-64 md:shrink-0",
          selectedEvent && "hidden md:block",
        )}
      >
        <div className="relative mb-3">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <nav className="space-y-0.5 max-md:-mx-2">
          {filteredEvents.map((event, i) => {
            const prevStatus = i > 0 ? filteredEvents[i - 1].status : null;
            const showHeader = event.status !== prevStatus;
            return (
              <div key={event.id}>
                {showHeader && <SectionHeader status={event.status} />}
                <Button
                  variant="ghost"
                  aria-current={selectedEvent?.name === event.name ? "true" : undefined}
                  onClick={() => selectEvent(event.name)}
                  className={cn(
                    "w-full justify-start whitespace-normal text-left px-3 py-2 h-auto text-sm",
                    selectedEvent?.name === event.name
                      ? "bg-primary/10 font-semibold text-primary"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  )}
                >
                  <span className="line-clamp-2">{event.name}</span>
                </Button>
              </div>
            );
          })}
          {filteredEvents.length === 0 && (
            <div className="text-center py-4 text-sm text-muted-foreground">
              {t("noEvents")}
            </div>
          )}
        </nav>
      </aside>

      {/* Detail */}
      <main
        className={cn(
          "flex-1 min-w-0",
          !selectedEvent && "hidden md:block",
        )}
      >
        {selectedEvent ? (
          <div className="space-y-6">
            {/* Back button (mobile only) */}
            <Button
              variant="ghost"
              onClick={clearSelection}
              className="md:hidden h-auto w-full px-0 text-sm flex justify-start text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("back")}
            </Button>

            {/* Event name + status */}
            <div>
              <span className="text-xs font-semibold text-primary">
                {t(selectedEvent.status)}
              </span>
              <h2 className="text-xl font-bold tracking-tight">{selectedEvent.name}</h2>
            </div>

            {/* Periods */}
            {selectedEvent.periods.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-sm font-medium text-muted-foreground">{t("period")}</h3>
                <div className="space-y-1">
                  {selectedEvent.periods.map((period, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span>{formatPeriod(period)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Steps */}
            {selectedEvent.steps.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-muted-foreground">{t("steps")}</h3>
                <div className="border-y">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-24 pl-4">{t("distance")}</TableHead>
                        <TableHead className="w-32">{t("type")}</TableHead>
                        <TableHead>{t("reward")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedEvent.steps.map((step, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-sm font-semibold tabular-nums text-primary pl-4">
                            {formatDistance(step.distance)}
                          </TableCell>
                          <TableCell className="whitespace-normal text-sm">
                            {(() => {
                              const key = EVENT_STEP_TYPE_KEYS[normType(step.type)];
                              return key ? t(`stepTypes.${key}`) : step.type;
                            })()}
                          </TableCell>
                          <TableCell className="whitespace-normal text-sm">{step.reward}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center h-64 text-muted-foreground text-sm">
            {t("selectEvent")}
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
