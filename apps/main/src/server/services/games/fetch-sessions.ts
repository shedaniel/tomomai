import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { after } from "next/server";
import { z } from "zod";
import { notFoundScore, type NotFoundScore } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { fetchSessions, user } from "@/lib/db/schema-pg";
import { appendFetchState } from "./fetch-progress";
import { resolveFlagsForUser, type Flags } from "@/lib/flags";
import { resolveGameContext } from "@/lib/games/access";
import { offersCapability } from "@/lib/games/capabilities";
import { getGameMaintenance, getGameMaintenanceError } from "@/lib/games/maintenance";
import { getGame } from "@/lib/games/registry";
import type { CanonicalGameId, Region } from "@/lib/games/ids";
import { getCurrentVersion } from "@/lib/games/versions";
import { flushLogger, logger } from "@/lib/logger";
import { withLogContext } from "@/lib/request-logger";
import { FetchStartError } from "./fetch-errors";
import { createFetchRun, fetchFailure } from "./fetch-run";
import { GAME_SERVER_MODULES } from "./registry";
import { getGameSiteStatus } from "./sega/budget";
import { GameSiteLockedError } from "./sega/errors";
import { persistFetchResult } from "./snapshot-persistence";
import { readToken, saveToken } from "./tokens";
import type { Enrichment, PersistedSnapshotContext, ScoreFetchContext } from "./types";

const MINUTE_MS = 60 * 1000;
const FETCH_TIMEOUT_MINUTES = 2;
const STALE_SESSION_MINUTES = 3;
const STALE_SESSION_MESSAGE = `Fetch timed out after ${STALE_SESSION_MINUTES} minutes`;
const RATE_LIMIT = { fetches: 5, windowMinutes: 5 };

type StartScoreFetchResult = {
  sessionId: string;
  status: "pending";
  backgroundWork?: Promise<void>;
};

type ScoreFetchStatusResult = {
  id: string;
  status: "pending" | "completed" | "failed";
  startedAt: Date;
  completedAt: Date | null;
  errorMessage: string | null;
  statusStates: string | null;
  notFoundScores: NotFoundScore[] | null;
};

const sessionExtraDataSchema = z.object({ notFoundScores: z.array(notFoundScore) });
type SessionExtraData = z.infer<typeof sessionExtraDataSchema>;

type SessionOutcome =
  | { status: "completed"; extraData?: SessionExtraData }
  | { status: "failed"; errorMessage: string };

function failureMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error occurred";
}

async function openSession(userId: string, game: CanonicalGameId, region: Region): Promise<{ id: bigint; publicId: string }> {
  const publicId = nanoid();
  const [{ id }] = await db.insert(fetchSessions).values({
    publicId,
    userId,
    game,
    region,
    status: "pending",
    startedAt: new Date(),
  }).returning({ id: fetchSessions.id });
  return { id, publicId };
}

async function markSession(id: bigint, outcome: SessionOutcome): Promise<void> {
  await db.update(fetchSessions).set({ ...outcome, completedAt: new Date() }).where(eq(fetchSessions.id, id));
}

/** Whether a pending session has outlived any live run, which aborts itself before this cutoff. */
export function isStaleSession(startedAt: Date, now = Date.now()): boolean {
  return now - startedAt.getTime() > STALE_SESSION_MINUTES * MINUTE_MS;
}

/** Fails a session still pending, returning its stored state, or null when it finished first. */
async function expireSession(id: bigint) {
  const [expired] = await db
    .update(fetchSessions)
    .set({ status: "failed", errorMessage: STALE_SESSION_MESSAGE, completedAt: new Date() })
    .where(and(eq(fetchSessions.id, id), eq(fetchSessions.status, "pending")))
    .returning({ status: fetchSessions.status, completedAt: fetchSessions.completedAt, errorMessage: fetchSessions.errorMessage });
  return expired ?? null;
}

// Reports stored before difficulty and chart type became codes no longer parse, so they read as no report.
function parseNotFoundScores(extraData: unknown): NotFoundScore[] | null {
  const parsed = sessionExtraDataSchema.safeParse(extraData);
  return parsed.success ? parsed.data.notFoundScores : null;
}

async function demoScoreFetch(userId: string, game: CanonicalGameId, region: Region): Promise<StartScoreFetchResult> {
  const session = await openSession(userId, game, region);
  void (async () => {
    try {
      for (const state of getGame(game).fetchStages) {
        await new Promise(resolve => setTimeout(resolve, 500));
        await appendFetchState(session.id, state);
      }
      await markSession(session.id, { status: "completed" });
    } catch (err) {
      logger.error({ err, game, region }, "Error during demo score fetch");
      await markSession(session.id, { status: "failed", errorMessage: failureMessage(err) });
    }
  })();
  return { sessionId: session.publicId, status: "pending" };
}

async function shouldFetchAlbums(userId: string, game: CanonicalGameId, region: Region): Promise<boolean> {
  if (!offersCapability(getGame(game), "albums", region)) return false;
  const [preference] = await db
    .select({ fetchUseAlbums: user.fetchUseAlbums })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!preference || preference.fetchUseAlbums === null) {
    throw new FetchStartError("NO_USE_ALBUMS_SETTINGS", "No fetch albums settings preference set. Please set this option on the website by fetching once first.");
  }
  return preference.fetchUseAlbums;
}

/** Fails sessions left pending too long, then refuses a fetch while another runs or once the rate limit is reached. */
async function admitFetch(userId: string, game: CanonicalGameId, region: Region): Promise<void> {
  const sameFetches = and(eq(fetchSessions.userId, userId), eq(fetchSessions.game, game), eq(fetchSessions.region, region));
  const now = Date.now();

  const pending = await db.select().from(fetchSessions).where(and(sameFetches, eq(fetchSessions.status, "pending")));
  let running = false;
  for (const session of pending) {
    if (isStaleSession(session.startedAt, now)) {
      await expireSession(session.id);
    } else {
      running = true;
    }
  }
  if (running) throw new FetchStartError("FETCH_IN_PROGRESS", "A fetch is already in progress for this region");

  const recent = await db
    .select()
    .from(fetchSessions)
    .where(sameFetches)
    .orderBy(desc(fetchSessions.startedAt))
    .limit(RATE_LIMIT.fetches);
  if (recent.length < RATE_LIMIT.fetches) return;
  const remainingMs = RATE_LIMIT.windowMinutes * MINUTE_MS - (now - recent[RATE_LIMIT.fetches - 1].startedAt.getTime());
  if (remainingMs > 0) {
    const remainingSeconds = Math.ceil(remainingMs / 1000);
    throw new FetchStartError(
      "RATE_LIMITED",
      `You can make ${RATE_LIMIT.fetches} requests per ${RATE_LIMIT.windowMinutes} minutes. Try again in ${remainingSeconds} seconds.`,
      remainingSeconds,
    );
  }
}

export async function startScoreFetch(input: {
  userId: string;
  game: CanonicalGameId;
  region: Region;
  token?: string;
  flags?: Flags;
  options?: { skipAfter?: boolean };
}): Promise<StartScoreFetchResult> {
  const { game, region } = resolveGameContext(input.game, { region: input.region, capability: "scores" });
  const { userId } = input;
  const scoreSource = GAME_SERVER_MODULES[game].scores;

  if (process.env.DEMO_FETCH === "true") return demoScoreFetch(userId, game, region);

  const token = input.token || await readToken(game, userId, region);
  if (!token) {
    throw new FetchStartError("NO_TOKEN_FOUND", "No authentication token found. Please add your authentication token first.");
  }
  if (input.token) {
    await saveToken(game, userId, region, token);
  } else {
    const refusal = scoreSource.rejectStoredToken?.(token);
    if (refusal) throw refusal;
  }

  // After saving, so a token submitted during maintenance is kept for the next fetch.
  const maintenance = getGameMaintenance(game, region);
  if (maintenance?.active) {
    const retryAfterSeconds = Math.ceil((maintenance.endsAt.getTime() - Date.now()) / 1000);
    throw new FetchStartError("MAINTENANCE", getGameMaintenanceError(maintenance), retryAfterSeconds);
  }

  // Every request would extend the lock, so a fetch waits it out instead.
  const siteStatus = await getGameSiteStatus(game, region);
  if (siteStatus.locked) {
    throw new FetchStartError("RATE_LIMITED", new GameSiteLockedError(game, siteStatus.retryAfterSeconds).message, siteStatus.retryAfterSeconds);
  }

  const gameVersion = getCurrentVersion(game, region);
  const flags = input.flags ?? await resolveFlagsForUser(userId);
  const fetchAlbums = await shouldFetchAlbums(userId, game, region);
  await admitFetch(userId, game, region);

  const session = await openSession(userId, game, region);
  const controller = new AbortController();
  // Every line the fetch logs carries its public id, so it can be found from what the user sees.
  const work = () => withLogContext({ sessionId: session.publicId, userId, game, region }, () => runScoreFetch({
    game, userId, region, sessionId: session.id, gameVersion, flags, token, shouldFetchAlbums: fetchAlbums, signal: controller.signal,
  }, controller));

  const result: StartScoreFetchResult = { sessionId: session.publicId, status: "pending" };
  if (input.options?.skipAfter) {
    result.backgroundWork = work();
  } else {
    after(work);
  }
  return result;
}

async function runScoreFetch(ctx: ScoreFetchContext, controller: AbortController): Promise<void> {
  const run = createFetchRun(ctx);
  let enrichment: Promise<void> | undefined;
  try {
    let saved: { context: PersistedSnapshotContext; enrich?: Enrichment };
    try {
      const deadline = Date.now() + FETCH_TIMEOUT_MINUTES * MINUTE_MS;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const { result, enrich } = await Promise.race([
        GAME_SERVER_MODULES[ctx.game].scores.fetch(ctx, run),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const error = new Error(`Fetch operation timed out after ${FETCH_TIMEOUT_MINUTES} minutes`);
            controller.abort(error);
            reject(error);
          }, FETCH_TIMEOUT_MINUTES * MINUTE_MS);
        }),
      ]).finally(() => clearTimeout(timer));
      const { context, notFoundScores } = await persistFetchResult({
        game: ctx.game, region: ctx.region, userId: ctx.userId, gameVersion: ctx.gameVersion, fetched: result, deadline,
      });
      await markSession(ctx.sessionId, { status: "completed", extraData: notFoundScores.length > 0 ? { notFoundScores } : undefined });
      saved = { context, enrich };
    } catch (error) {
      // Stops the stages still running beside the one that failed.
      controller.abort(error);
      const failure = fetchFailure(error);
      logger.error(failure, "Error during score fetch");
      await markSession(ctx.sessionId, { status: "failed", errorMessage: failureMessage(failure.err) });
      return;
    }

    // The snapshot is saved and its session completed, so enrichment failures are only logged.
    if (saved.enrich) enrichment = enrichSnapshot(saved.enrich, saved.context);
  } finally {
    await enrichment;
    run.settle();
    await flushLogger();
  }
}

async function enrichSnapshot(enrich: Enrichment, context: PersistedSnapshotContext): Promise<void> {
  try {
    await enrich(context);
  } catch (err) {
    logger.error({ err, stepType: "enrich" }, "Score fetch enrichment failed");
  }
}

const statusColumns = {
  rowId: fetchSessions.id,
  id: fetchSessions.publicId,
  status: fetchSessions.status,
  startedAt: fetchSessions.startedAt,
  completedAt: fetchSessions.completedAt,
  errorMessage: fetchSessions.errorMessage,
  statusStates: fetchSessions.statusStates,
  extraData: fetchSessions.extraData,
};

/** The latest session, failing it first when its run died without settling it. */
export async function getScoreFetchStatus(input: {
  userId: string;
  game: CanonicalGameId;
  region: Region;
}): Promise<ScoreFetchStatusResult | null> {
  let [session] = await db
    .select(statusColumns)
    .from(fetchSessions)
    .where(and(
      eq(fetchSessions.userId, input.userId),
      eq(fetchSessions.game, input.game),
      eq(fetchSessions.region, input.region),
    ))
    .orderBy(desc(fetchSessions.startedAt))
    .limit(1);
  if (!session) return null;

  if (session.status === "pending" && isStaleSession(session.startedAt)) {
    const expired = await expireSession(session.rowId);
    if (expired) {
      session = { ...session, ...expired };
    } else {
      [session] = await db.select(statusColumns).from(fetchSessions).where(eq(fetchSessions.id, session.rowId)).limit(1);
    }
  }

  const { rowId: _rowId, extraData, ...status } = session;
  return { ...status, notFoundScores: parseNotFoundScores(extraData) };
}
