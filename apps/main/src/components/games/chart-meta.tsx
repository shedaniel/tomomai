"use client";

import { useGame } from "@/components/providers/game-provider";
import type { GamePlayerScore } from "@/lib/games/player-view";
import { formatGameLevel, getGameChartType, getGameDifficulty } from "@/lib/games/presentation";
import { cn } from "@/lib/utils";

type ChartMetaProps = {
  chart: Pick<GamePlayerScore, "difficultyCode" | "levelPrecise" | "typeCode"> & { level?: string };
  artist?: string;
  className?: string;
};

export function ChartMeta({ chart, artist, className }: ChartMetaProps) {
  const game = useGame().id;
  const difficulty = getGameDifficulty(game, chart.difficultyCode);
  const type = getGameChartType(game, chart.typeCode);

  return (
    <span className={cn("flex min-w-0 items-baseline gap-1 text-xs text-muted-foreground", className)}>
      <span className="shrink-0 whitespace-nowrap font-medium tabular-nums" title={difficulty.label}>
        <span className="sr-only">{difficulty.label} </span>
        {formatGameLevel(game, chart.levelPrecise, chart.difficultyCode, chart.level)}
        {!type.implicit && ` ${type.label}`}
      </span>
      {artist && <span className="truncate">· {artist}</span>}
    </span>
  );
}
