import { ChartLevel } from "@/components/games/chart-level";
import { useGame } from "@/components/providers/game-provider";
import { codeOf } from "@/lib/games/codes";
import { getGameChartType, getGameDifficulty } from "@/lib/games/presentation";
import { cn } from "@/lib/utils";
import type { UniqueSongDifficulty } from "./types";

export function useJacketRing(typeCode: number, chart: UniqueSongDifficulty | null) {
  const game = useGame().id;
  return chart
    ? getGameDifficulty(game, codeOf(game, "difficulty", chart.difficulty)).classes.ring
    : getGameChartType(game, typeCode).classes.ring;
}

export function SongLevels({ charts, className }: { charts: UniqueSongDifficulty[]; className?: string }) {
  const game = useGame().id;
  const single = charts.length === 1;
  return (
    <div className={cn("flex flex-wrap gap-1 text-xs font-semibold tabular-nums", className)}>
      {charts.map(chart => {
        const difficulty = getGameDifficulty(game, codeOf(game, "difficulty", chart.difficulty));
        return (
          <span key={chart.difficulty} title={difficulty.label} className="flex min-w-5 flex-col items-center gap-1">
            <span className={cn("h-1 w-full rounded-full", difficulty.classes.solidBg)} />
            <span>
              <span className="sr-only">{difficulty.label} </span>
              {single ? <ChartLevel chart={chart} /> : chart.level}
            </span>
          </span>
        );
      })}
    </div>
  );
}
