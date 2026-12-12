"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@tomomai/ui/select-friendly";
import { trpc } from "@/lib/trpc-client";
import type { Region } from "@/lib/games/ids";
import { SongRankingTable } from "./song-ranking-table";

type Window = "all" | "90d" | "30d" | "7d";

interface TopSongsCardProps {
  region: Region;
}

export function TopSongsCard({ region }: TopSongsCardProps) {
  const t = useTranslations("db.stats");
  const [window, setWindow] = useState<Window>("7d");

  const { data, isLoading } = trpc.maimai.getTopSongs.useQuery({ region, window });

  return (
    <section className="break-inside-avoid space-y-4 border-t pt-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">{t("topSongs")}</h2>
        <Select value={window} onValueChange={(v) => setWindow(v as Window)}>
          <SelectTrigger aria-label={t("topSongsWindow.label")} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent label={t("topSongsWindow.label")} align="end">
            <SelectItem value="all">{t("topSongsWindow.all")}</SelectItem>
            <SelectItem value="90d">{t("topSongsWindow.90d")}</SelectItem>
            <SelectItem value="30d">{t("topSongsWindow.30d")}</SelectItem>
            <SelectItem value="7d">{t("topSongsWindow.7d")}</SelectItem>
          </SelectContent>
        </Select>
      </header>
      <div>
        {isLoading || !data ? (
          <div className="flex justify-center items-center h-32">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <SongRankingTable data={data} />
        )}
      </div>
    </section>
  );
}
