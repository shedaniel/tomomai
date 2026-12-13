import { describe, expect, it } from "vitest";
import { groupPlaySessions, ratingChange, sessionRating } from "./play-sessions";

const judgments = { cPerfect: 1, perfect: 0, great: 0, good: 0, miss: 0 };
function play(minute: number, track: number, venue: string | null = null, rating = 15000, change = 0) {
  return {
    track,
    playedAt: new Date(Date.UTC(2026, 11, 12, 0, minute)),
    gameVersion: 13,
    addedVersion: 12,
    details: {
      game: "maimai" as const,
      maxDxScore: 15,
      playlog: {
        venue, rating, ratingChange: change, fast: 0, late: 0, combo: 5, maxCombo: 5, syncScore: null, maxSyncScore: null,
        notes: { tap: judgments, hold: judgments, slide: judgments, touch: judgments, break: judgments },
      },
    },
  };
}

describe("Recent Plays sessions", () => {
  it("keeps credits newest first and tracks in play order even across midnight without venues", () => {
    const plays = [play(9, 2), play(5, 1), play(-1, 3), play(-4, 2), play(-8, 1), play(-68, 1)];
    const sessions = groupPlaySessions(plays, false);
    expect(sessions.map(s => s.credits.map(c => c.tracks.map(p => p.track)))).toEqual([[[1, 2], [1, 2, 3]], [[1]]]);
    expect(sessions[0].venue).toBeNull();
  });

  it("ignores a missing venue but separates different known arcades", () => {
    const sessions = groupPlaySessions([play(24, 1, " A "), play(18, 1, " "), play(12, 1, "A"), play(6, 1, "B")], false);
    expect(sessions.map(s => [s.venue, s.credits.length])).toEqual([["A", 3], ["B", 1]]);
  });

  it("does not export a cut-off credit or total a partial session", () => {
    const plays = [play(24, 1), play(18, 3), play(15, 2), play(12, 1)];
    const [partial] = groupPlaySessions(plays.slice(0, 3), true);
    expect(partial.credits.map(c => c.complete)).toEqual([true, false]);
    expect(sessionRating(partial)).toBeNull();
    const [updated] = groupPlaySessions(plays, true);
    expect(updated.credits[1].complete).toBe(true);
    expect(updated.credits[1].tracks[0].playedAt).toEqual(plays[3].playedAt);
    expect(sessionRating(updated)).toBeNull();
    expect(sessionRating(groupPlaySessions(plays, false)[0])?.change).toBe(0);
  });

  it("attributes rating changes across multiple credits using the chart version at play time", () => {
    const plays = [play(20, 1, null, 15020, 12), { ...play(10, 2, null, 15008, -2), addedVersion: 11 }, play(5, 1, null, 15010, 10)];
    expect(sessionRating(groupPlaySessions(plays, false)[0])).toEqual({
      before: 15000, after: 15020, change: 20, newCharts: 22, oldCharts: -2,
    });
  });

  it("omits unreliable totals after gaps in rating history or when play details are missing", () => {
    const missing = { ...play(12, 1), details: { game: "maimai" as const, playlog: null, maxDxScore: 0 } };
    const chunithm = { ...play(12, 1), details: { game: "chunithm" as const, playlog: null } };
    expect(sessionRating(groupPlaySessions([play(20, 2), play(16, 1, null, 14000)], false)[0])).toBeNull();
    for (const entry of [missing, chunithm]) {
      expect(ratingChange(entry)).toBeUndefined();
      expect(sessionRating(groupPlaySessions([entry], false)[0])).toBeNull();
    }
    expect(groupPlaySessions([], true)).toEqual([]);
  });
});
