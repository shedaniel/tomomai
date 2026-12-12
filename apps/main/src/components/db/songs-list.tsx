"use client";

import { useGame } from "@/components/providers/game-provider";
import { FilterPanel, GenericFilter, getFilterKey } from "@/components/filter-panel";
import { Button } from "@tomomai/ui";
import { Input } from "@tomomai/ui";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { getVersion } from "@/lib/games/versions";
import { trpc } from "@/lib/trpc-client";
import { cn } from "@/lib/utils";
import { LayoutGrid, LayoutList, Music, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@tomomai/ui/select-friendly";
import { applyUniqueSongFilters, createUniqueSongFilterCategories, hashString } from "./songs/filter-utils";
import { catalogSongFields, useSearch } from "@/lib/search/song-search";
import { SongCard } from "./songs/song-card";
import { SongRow } from "./songs/song-row";
import { GroupMode, UniqueSong, UniqueSongFilter, UniqueSongFilterType } from "./songs/types";

interface SongsListProps {
  /** No longer accepts server data — the list is client-fetched via tRPC so it can live in the shared /db/[type]/layout (which keeps it mounted, and thus uncached, across /db/songs ↔ /db/songs/[slug]). */
}

/**
 * Songs catalog list. Pure list — does NOT own the song-detail drawer.
 *
 * Mounted in /db/[type]/layout.tsx so it NEVER unmounts across
 * /db/songs ↔ /db/songs/[slug] navigation: filter/search/scroll/visible-count
 * state survives in plain React state, and the catalog survives in the tRPC
 * cache (1h). No `initialSongs` prop is accepted — passing it would
 * serialize the whole catalog into the shared layout's RSC segment and
 * leak onto the detail route's ISR payload.
 */
// The list lives in an ISR layout, where reading search params outside a Suspense boundary fails the render.
/** Applies the command palette's "show all results" query (`?q=`) to the list. */
function QueryParamSync({ onQuery }: { onQuery: (query: string) => void }) {
  const query = useSearchParams().get("q");
  useEffect(() => {
    if (query !== null) onQuery(query);
  }, [query, onQuery]);
  return null;
}

export function SongsList(_: SongsListProps = {}) {
  const game = useGame();
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const pathname = usePathname();

  // Derive this before the catalog query so direct detail loads can skip it.
  // The component remains mounted during soft navigation, and disabling a
  // query preserves any catalog already held in the tRPC/React Query cache.
  const selectedSlug = useMemo(() => {
    if (!pathname) return null;
    const match = pathname.match(/^\/db\/songs\/([^/]+)\/?$/);
    return match ? decodeURIComponent(match[1]) : null;
  }, [pathname]);

  const tFilter = useMemo(() => (key: string) => t(`db.songs.filter.${key}`), [t]);
  const tGroups = useMemo(() => (key: string) => t(`db.songs.filter.groups.${key}`), [t]);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const applyQueryParam = useCallback((query: string) => {
    setSearchQuery(query);
    setDebouncedSearchQuery(query);
  }, []);
  const [mounted, setMounted] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);


  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery === debouncedSearchQuery) return;
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, debouncedSearchQuery]);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [displayMode, setDisplayMode] = useState<"grid" | "list">("list");
  const [groupMode, setGroupMode] = useState<GroupMode>("none");
  const [filters, setFilters] = useState<UniqueSongFilter[]>([]);

  // Catalog is client-fetched via tRPC (1h cache, shared with the detail
  // route). Keeping it out of props is what lets this component live in the
  // shared layout without serializing the catalog into the ISR payload.
  const { data: allSongs } = trpc.user.getAllUniqueSongs.useQuery({ game: game.id }, {
    enabled: selectedSlug === null,
    staleTime: 3600000, // 1 hour
    refetchOnWindowFocus: false,
  });

  const flattenedSongs = useMemo(() => {
    return allSongs?.flatMap(song => song.difficulties.map(difficulty => ({
      ...song,
      difficulties: [{
        ...difficulty,
        noteDesignerNumber: hashString(difficulty.noteDesigner ?? ""),
      }],
    })));
  }, [allSongs]);

  const filterCategories = useMemo(() => {
    return allSongs ? createUniqueSongFilterCategories(game.id, allSongs, tFilter) : null;
  }, [allSongs, tFilter, game]);

  const handleAddFilter = useCallback((filter: GenericFilter) => {
    setFilters(prev => {
      const category = filterCategories?.find(c => c.type === filter.type);
      let newFilters = prev;
      if (category?.limit_one) {
        newFilters = prev.filter(f => f.type !== filter.type);
      }
      const newFilter = { type: filter.type as UniqueSongFilterType, value: filter.value };
      const key = getFilterKey(newFilter);
      if (newFilters.some(f => getFilterKey(f) === key)) return newFilters;
      return [...newFilters, newFilter];
    });
  }, [filterCategories]);

  const handleRemoveFilter = useCallback((filter: GenericFilter) => {
    setFilters(prev => prev.filter(f => !(f.type === filter.type && f.value === filter.value)));
  }, []);

  const applyFilters = useCallback((f: GenericFilter[]) => {
    return applyUniqueSongFilters(allSongs!, flattenedSongs!, f as UniqueSongFilter[]);
  }, [allSongs, flattenedSongs]);

  const getFilterLabel = useCallback((filter: GenericFilter) => {
    const category = filterCategories?.find(c => c.type === filter.type);
    const option = category?.options.find(o => o.value === filter.value);
    return option?.label ?? filter.value;
  }, [filterCategories]);

  const allFilteredSongs = useMemo(() => {
    return allSongs && flattenedSongs ? applyUniqueSongFilters(allSongs, flattenedSongs, filters, groupMode) : null;
  }, [allSongs, flattenedSongs, filters, groupMode]);

  const searchFields = useMemo(() => catalogSongFields(game.id), [game.id]);
  const searchHits = useSearch(allFilteredSongs, searchFields, debouncedSearchQuery);
  const filteredSongs = useMemo(() => {
    if (!searchHits) return allFilteredSongs;
    const matches = searchHits.map(hit => hit.item);
    // A chosen grouping or sort keeps its order, so only an unsorted list is ranked by relevance.
    if (groupMode !== "none" || filters.some(filter => filter.type === "sort")) {
      const matched = new Set(matches);
      return allFilteredSongs?.filter(song => matched.has(song)) ?? null;
    }
    return matches;
  }, [allFilteredSongs, searchHits, groupMode, filters]);

  const [visibleCount, setVisibleCount] = useState(60);
  const visibleSongs = useMemo(() => {
    return filteredSongs?.slice(0, visibleCount) ?? null;
  }, [filteredSongs, visibleCount]);

  useEffect(() => {
    setVisibleCount(60);
  }, [debouncedSearchQuery, filters, groupMode]);

  const hasMore = !!filteredSongs && visibleCount < filteredSongs.length;
  const loadMore = useCallback(() => {
    if (hasMore) {
      setVisibleCount(prev => Math.min(prev + 60, filteredSongs!.length));
    }
  }, [hasMore, filteredSongs]);

  const sentinelRef = useInfiniteScroll(loadMore, hasMore);


  const handleSelectSong = useCallback((song: UniqueSong) => {
    router.push(`/db/songs/${encodeURIComponent(song.slug)}`, { scroll: false });
  }, [router]);

  const isSongSelected = useCallback((song: UniqueSong) => {
    return song.slug === selectedSlug;
  }, [selectedSlug]);

  const getGroupKey = useCallback((song: UniqueSong) => {
    switch (groupMode) {
      case "noteDesigner":
        return song.difficulties[0]?.noteDesigner ?? "Unknown";
      case "level_asc":
      case "level_desc": {
        return song.difficulties[0]?.level ?? "—";
      }
      case "version_asc":
      case "version_desc":
        const version = getVersion(game.id, song.addedVersion);
        return version?.name ?? `Ver. ${song.addedVersion}`;
      case "genre":
        return song.genre;
      case "artist":
        return song.artist;
      default:
        return null;
    }
  }, [groupMode, game]);

  const renderGroupHeader = (key: string) => (
    <div className="col-span-full mt-5 first:mt-0">
      <h3 className="border-b pb-2 text-xl font-bold tracking-tight [overflow-wrap:anywhere]">{key}</h3>
    </div>
  );

  if (selectedSlug !== null && !mounted) {
    return null;
  }

  return (
    <main className="space-y-5 pb-16" role="main" data-nosnippet>
      <Suspense fallback={null}>
        <QueryParamSync onQuery={applyQueryParam} />
      </Suspense>
      <header className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-3xl font-bold tracking-[-0.045em] sm:text-4xl">{t("db.songs.heading")}</h1>
          <span aria-live="polite" className="text-xl font-semibold tabular-nums tracking-tight text-primary sm:text-2xl">
            {filteredSongs && format.number(filteredSongs.length)}
          </span>
        </div>
        <p className="max-w-xl text-sm leading-relaxed text-pretty text-muted-foreground">
          {t("db.songs.metadata.description", { game: t("db.songs.gameName") })}
        </p>
      </header>

      <header className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative h-11 min-w-0 sm:flex-1" onClick={() => searchInputRef.current?.focus()}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              placeholder={t("db.songs.searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-11 rounded-full bg-muted/50 pl-10 shadow-none"
              aria-label={t("db.songs.searchPlaceholder")}
              ref={searchInputRef}
            />
          </div>

          <div className="flex h-11 items-stretch gap-2">
            <Select value={groupMode} onValueChange={(v) => setGroupMode(v as GroupMode)}>
              <SelectTrigger className="h-full min-w-0 flex-1 truncate rounded-full shadow-none sm:w-48" aria-label={t("db.songs.filter.groupBy")}>
                <SelectValue placeholder={t("db.songs.filter.groupBy")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{tFilter("groupBy")} · {tGroups("none")}</SelectItem>
                <SelectItem value="noteDesigner">{tGroups("noteDesigner")}</SelectItem>
                <SelectItem value="level_asc">{tGroups("levelAsc")}</SelectItem>
                <SelectItem value="level_desc">{tGroups("levelDesc")}</SelectItem>
                <SelectItem value="version_asc">{tGroups("versionAsc")}</SelectItem>
                <SelectItem value="version_desc">{tGroups("versionDesc")}</SelectItem>
                <SelectItem value="genre">{tGroups("genre")}</SelectItem>
                <SelectItem value="artist">{tGroups("artist")}</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex items-center rounded-full bg-muted p-1" role="group" aria-label={t("db.types.songs")}>
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-full rounded-full px-3",
                  displayMode === "grid" && "bg-primary hover:bg-primary/80 text-primary-foreground hover:text-primary-foreground"
                )}
                onClick={() => setDisplayMode("grid")}
                aria-pressed={displayMode === "grid"}
                aria-label={t("dataContent.displayModes.grid")}
              >
                <LayoutGrid className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-full rounded-full px-3",
                  displayMode === "list" && "bg-primary hover:bg-primary/80 text-primary-foreground hover:text-primary-foreground"
                )}
                onClick={() => setDisplayMode("list")}
                aria-pressed={displayMode === "list"}
                aria-label={t("dataContent.displayModes.list")}
              >
                <LayoutList className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {filterCategories && (
          <FilterPanel
            filters={filters}
            onAddFilter={handleAddFilter}
            onRemoveFilter={handleRemoveFilter}
            categories={filterCategories}
            applyFilters={applyFilters}
            getFilterLabel={getFilterLabel}
            triggerClassName="min-w-0 rounded-full bg-background shadow-none"
          />
        )}
      </header>

      {filteredSongs && filteredSongs.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center" role="status">
          <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4" aria-hidden="true">
            <Music className="w-8 h-8 text-muted-foreground" />
          </div>
          <h2 className="text-lg font-medium mb-2">{t("db.songs.noSongsFound")}</h2>
          <p className="text-muted-foreground max-w-sm">
            {debouncedSearchQuery ? t("db.songs.tryAdjustingSearch") : t("db.songs.noSongsAvailable")}
          </p>
        </div>
      )}

      {filteredSongs && filteredSongs.length > 0 && displayMode === "grid" && (
        <section aria-label={t("db.types.songs")} className="grid grid-cols-2 gap-x-4 gap-y-7 min-[520px]:grid-cols-3 md:grid-cols-4 md:gap-x-5 lg:grid-cols-5 xl:grid-cols-6">
          {visibleSongs?.map((song, index) => {
            const currentGroup = getGroupKey(song);
            const prevGroup = index > 0 ? getGroupKey(visibleSongs![index - 1]) : null;
            const showHeader = groupMode !== "none" && currentGroup !== null && currentGroup !== prevGroup;

            return (
              <div key={`${song.slug}-${song.difficulties.length === 1 ? song.difficulties[0].difficulty : ''}-${index}`} className="contents">
                {showHeader && renderGroupHeader(currentGroup!)}
                <SongCard
                  song={song}
                  index={index}
                  isSelected={isSongSelected(song)}
                  onSelect={handleSelectSong}
                />
              </div>
            );
          })}
        </section>
      )}

      {filteredSongs && filteredSongs.length > 0 && displayMode === "list" && (
        <section aria-label={t("db.types.songs")} className="min-w-0 space-y-0.5">
          {visibleSongs?.map((song, index) => {
            const currentGroup = getGroupKey(song);
            const prevGroup = index > 0 ? getGroupKey(visibleSongs![index - 1]) : null;
            const showHeader = groupMode !== "none" && currentGroup !== null && currentGroup !== prevGroup;

            return (
              <div key={`${song.slug}-${song.difficulties.length === 1 ? song.difficulties[0].difficulty : ''}-${index}`} className="contents">
                {showHeader && renderGroupHeader(currentGroup!)}
                <SongRow
                  song={song}
                  index={index}
                  isSelected={isSongSelected(song)}
                  onSelect={handleSelectSong}
                />
              </div>
            );
          })}
        </section>
      )}
      {hasMore && <div ref={sentinelRef} className="h-4" aria-hidden="true" />}
    </main>
  );
}
