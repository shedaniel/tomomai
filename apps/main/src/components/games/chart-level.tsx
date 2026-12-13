"use client";

import { useGame } from "@/components/providers/game-provider";
import { codeOf } from "@/lib/games/codes";
import { formatEstimated, formatGameLevel } from "@/lib/games/presentation";

type CatalogChartLevel = {
  difficulty: string;
  level: string;
  levelPrecise: number;
  levelPreciseEstimated?: boolean;
};

export function ChartLevel({ chart }: { chart: CatalogChartLevel }) {
  const game = useGame().id;
  const difficultyCode = codeOf(game, "difficulty", chart.difficulty);
  return formatEstimated(formatGameLevel(game, chart.levelPrecise, difficultyCode, chart.level), chart.levelPreciseEstimated);
}
