import type { RecentPlay } from "@/lib/trpc-types";
import { isMaimaiNewChart } from "@/lib/games/maimai/rating";

const SESSION_GAP = 60 * 60 * 1000;

type Play = Pick<RecentPlay, "playedAt" | "track" | "details" | "gameVersion" | "addedVersion">;

export function ratingChange(play: Play) {
  return play.details.game === "maimai" ? play.details.playlog?.ratingChange : undefined;
}

function venueOf(play: Play) {
  return play.details.game === "maimai" ? play.details.playlog?.venue?.trim() || null : null;
}

type Credit<P> = { tracks: P[]; complete: boolean };
export type PlaySession<P> = { credits: Credit<P>[]; venue: string | null; partial: boolean };

// The feed is newest first, but a credit reads from track 1 onwards.
export function groupPlaySessions<P extends Play>(plays: readonly P[], hasMore: boolean) {
  const sessions: PlaySession<P>[] = [];
  let session: PlaySession<P> | undefined;
  for (let i = 0; i < plays.length; i++) {
    const play = plays[i];
    const previous = plays[i - 1];
    const venue = venueOf(play);
    const gap = previous ? previous.playedAt.getTime() - play.playedAt.getTime() : 0;
    if (!session || gap >= SESSION_GAP || (venue && session.venue && venue !== session.venue)) {
      session = { credits: [], venue, partial: false };
      sessions.push(session);
    }
    session.venue ??= venue;
    if (!session.credits.length || play.track >= previous.track) {
      session.credits.push({ tracks: [], complete: true });
    }
    session.credits.at(-1)!.tracks.unshift(play);
  }

  // An older page can add tracks to the final credit or credits to the final session.
  if (hasMore && session) {
    session.partial = true;
    session.credits.at(-1)!.complete = plays.at(-1)!.track <= 1;
  }
  return sessions;
}

export function sessionRating(session: PlaySession<Play>) {
  if (session.partial) return null;
  let before: number | undefined;
  let after: number | undefined;
  let newCharts = 0;
  let oldCharts = 0;
  for (const credit of session.credits) {
    for (let i = credit.tracks.length - 1; i >= 0; i--) {
      const play = credit.tracks[i];
      const log = play.details.game === "maimai" ? play.details.playlog : null;
      // Missing playlogs or a rating reset make the session total unreliable.
      if (!log || !log.rating || (before != null && before !== log.rating)) return null;
      after ??= log.rating;
      before = log.rating - log.ratingChange;
      if (isMaimaiNewChart(play.addedVersion, play.gameVersion)) newCharts += log.ratingChange;
      else oldCharts += log.ratingChange;
    }
  }
  if (before == null || after == null) return null;
  return { before, after, change: after - before, newCharts, oldCharts };
}
