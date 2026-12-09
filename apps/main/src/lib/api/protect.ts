import { type NextRequest } from "next/server";
import type { z } from "zod";
import { createHash } from "crypto";
import { auth } from "@/lib/auth";
import { verifyJwsAccessToken } from "better-auth/oauth2";
import { API_SCOPES, isInternalScope, isOfficialOnlyScope, type ScopeKey, scopesToPermissions } from "@/lib/api/scopes";
import { requiredScopes, type GameRouteSpec, type RouteScope, type RouteSpec } from "@/lib/api/registry";
import { bindGameRoute, withApiRequest, type GameHandler, type RouteContext } from "@/lib/api/route";
import { resolveBaseUrl } from "@/lib/base-url";
import { isOfficialClient } from "@/lib/oauth-official";
import { db } from "@/lib/db";
import { oauthAccessToken, oauthClient, oauthConsent } from "@/lib/db/schema-pg";
import { and, eq } from "drizzle-orm";
import { apiKeyLimiter, apiUserLimiter } from "@/lib/security/redis-rate-limit";
import { consumeMonthly, peekMonthly, refundMonthly } from "@/lib/api/quota";
import { AUTH_UNAVAILABLE } from "@/lib/api/error-codes";
import { logger } from "@/lib/logger";

export interface ApiKeyInfo {
  userId: string;
  /** Stable per-token identifier for the per-key rate limit bucket. */
  keyId: string;
  permissions: Record<string, string[]>;
  name: string | null;
  expiresAt: Date | null;
}

/** Returns true if the key holds the given scope. */
export function keyHasScope(key: ApiKeyInfo, scope: ScopeKey): boolean {
  return Array.isArray(key.permissions[scope]) && key.permissions[scope].includes("access");
}

/** Match Better Auth's defaultHasher: SHA-256 → base64url (no padding). */
function hashTokenForStorage(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("base64url");
}

/** Stable surrogate identifier for JWT bearer tokens that lack a `jti`. */
function jwtSurrogateId(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex").slice(0, 16);
}

/**
 * JWT access tokens are not stored, so revoking an authorization cannot delete them. They stay valid
 * only while the client is enabled and the user's consent for it still exists. Returns whether the
 * client is official, or null when the grant is no longer active.
 */
async function activeJwtGrant(clientId: string, userId: string): Promise<{ official: boolean } | null> {
  const [row] = await db
    .select({
      disabled: oauthClient.disabled,
      skipConsent: oauthClient.skipConsent,
      metadata: oauthClient.metadata,
      consentId: oauthConsent.id,
    })
    .from(oauthClient)
    .leftJoin(
      oauthConsent,
      and(eq(oauthConsent.clientId, oauthClient.clientId), eq(oauthConsent.userId, userId)),
    )
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);
  if (!row || row.disabled) return null;
  if (row.skipConsent !== true && row.consentId === null) return null;
  return { official: isOfficialClient(row.metadata) };
}

const JWKS_TIMEOUT_MS = 5_000;
const AUTH_UNAVAILABLE_RETRY_AFTER_SECONDS = 5;

/** Our own JWKS could not be read, so a JWT can be neither accepted nor refused. */
class JwksUnavailableError extends Error {
  override name = "JwksUnavailableError";
}

/**
 * Fetches the JWKS for better-auth's verifier. Its own fetch reports a network failure as a TypeError,
 * which it then treats as "not a JWT", so a JWKS outage would read as an invalid token.
 */
function jwksFetcher(jwksUrl: string) {
  return async () => {
    let res: Response;
    try {
      res = await fetch(jwksUrl, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(JWKS_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new JwksUnavailableError("JWKS fetch failed", { cause });
    }
    if (!res.ok) throw new JwksUnavailableError(`JWKS fetch answered ${res.status}`);
    const body: unknown = await res.json().catch(() => null);
    if (!body || typeof body !== "object" || !Array.isArray((body as { keys?: unknown }).keys)) {
      throw new JwksUnavailableError("JWKS response has no keys");
    }
    return body as { keys: JsonWebKey[] };
  };
}

/**
 * Every valid token holds `ready`, as every API key does, whether or not the app requested it.
 * Internal scopes are dropped, so a client stored with one before they were barred still cannot use it.
 */
function oauthPermissions(scopes: readonly string[]): Record<string, string[]> {
  const apiScopes = scopes.filter((s) => s in API_SCOPES && !isInternalScope(s));
  return Object.fromEntries(["ready", ...apiScopes].map((s) => [s, ["access"]]));
}

async function verifyOAuthToken(
  token: string,
  routeScopes: ScopeKey[],
): Promise<ApiKeyInfo | null> {
  if (routeScopes.some(isInternalScope)) return null;
  const needsOfficial = routeScopes.some(isOfficialOnlyScope);
  const tokenScopes = routeScopes.filter((s) => s !== "ready");
  // ── JWT fast-path ──────────────────────────────────────────────────────
  if ((token.match(/\./g) ?? []).length === 2) {
    const baseUrl =
      process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? resolveBaseUrl();
    const issuer = `${baseUrl}/api/auth`;
    let payload: Awaited<ReturnType<typeof verifyJwsAccessToken>> | null = null;
    try {
      payload = await verifyJwsAccessToken(token, {
        jwksFetch: jwksFetcher(`${issuer}/jwks`),
        verifyOptions: { issuer, audience: baseUrl },
      });
    } catch (err) {
      if (err instanceof JwksUnavailableError) throw err;
      // Bad signature, expiry or claims: not a JWT we issued, so try it as an opaque token.
    }
    const clientId = typeof payload?.azp === "string" ? payload.azp : null;
    if (payload?.sub && clientId) {
      const scopeList = (typeof payload.scope === "string" ? payload.scope : "").split(" ").filter(Boolean);
      if (tokenScopes.some((s) => !scopeList.includes(s))) return null;
      const grant = await activeJwtGrant(clientId, payload.sub);
      if (!grant || (needsOfficial && !grant.official)) return null;
      return {
        userId: payload.sub,
        keyId: jwtSurrogateId(token),
        permissions: oauthPermissions(scopeList),
        name: null,
        expiresAt: payload.exp ? new Date(payload.exp * 1000) : null,
      };
    }
  }

  // ── Opaque-token DB lookup ─────────────────────────────────────────────
  const [row] = await db
    .select({
      id: oauthAccessToken.id,
      userId: oauthAccessToken.userId,
      scopes: oauthAccessToken.scopes,
      expiresAt: oauthAccessToken.expiresAt,
      clientDisabled: oauthClient.disabled,
      clientMetadata: oauthClient.metadata,
    })
    .from(oauthAccessToken)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthAccessToken.clientId))
    .where(eq(oauthAccessToken.token, hashTokenForStorage(token)))
    .limit(1);

  if (!row || !row.userId || row.clientDisabled) return null;
  if (needsOfficial && !isOfficialClient(row.clientMetadata)) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  for (const required of tokenScopes) {
    if (!row.scopes.includes(required)) return null;
  }

  return {
    userId: row.userId,
    keyId: row.id,
    permissions: oauthPermissions(row.scopes),
    name: null,
    expiresAt: row.expiresAt,
  };
}

function quotaResetSeconds(resetAt: Date): string {
  return String(Math.floor(resetAt.getTime() / 1000));
}

interface RateState {
  cost: number;
  perKey: { limit: number; remaining: number; retryAfter: number };
  perUser: { limit: number; remaining: number; retryAfter: number };
  quota: { limit: number; used: number; resetAt: Date };
}

function applyV1Headers(res: Response, state: RateState): Response {
  res.headers.set("X-RateLimit-Limit", String(state.perKey.limit));
  res.headers.set("X-RateLimit-Remaining", String(state.perKey.remaining));
  res.headers.set("X-RateLimit-Reset", String(state.perKey.retryAfter));
  res.headers.set("X-RateLimit-User-Limit", String(state.perUser.limit));
  res.headers.set("X-RateLimit-User-Remaining", String(state.perUser.remaining));
  res.headers.set("X-RateLimit-Cost", String(state.cost));
  res.headers.set("X-Quota-Limit", String(state.quota.limit));
  res.headers.set(
    "X-Quota-Remaining",
    String(Math.max(0, state.quota.limit - state.quota.used)),
  );
  res.headers.set("X-Quota-Reset", quotaResetSeconds(state.quota.resetAt));
  return res;
}

type KeyedScope = Exclude<RouteScope, "public">;
type KeyedRouteSpec = RouteSpec & { scope: KeyedScope };

export function withApiKey(
  spec: KeyedRouteSpec,
  handler: (req: NextRequest, key: ApiKeyInfo, ctx: RouteContext) => Promise<Response>
) {
  const scopes = requiredScopes(spec);
  return withApiRequest<RouteContext>(async (req, context) => {
    const key = await authenticate(req, scopes);
    if (key instanceof Response) return key;
    return meter(key, spec.cost, () => handler(req, key, context));
  });
}

/**
 * Serves a keyed game route from its spec. The key is authenticated and metered before the game, its
 * capability and the request are checked, so an anonymous request is always a 401.
 */
export function defineGameHandler<Q extends z.ZodObject | undefined, R extends z.ZodObject, P extends z.ZodObject, S extends KeyedScope>(
  spec: GameRouteSpec<Q, R, P, S>,
  handler: GameHandler<NoInfer<Q>, NoInfer<R>, NoInfer<P>, { key: ApiKeyInfo }>,
) {
  const serve = bindGameRoute(spec, handler);
  return withApiKey(spec, (req, key, context) => serve(req, context, { key }));
}

async function authenticate(req: NextRequest, scopes: ScopeKey[]): Promise<ApiKeyInfo | Response> {
  const authHeader = req.headers.get("authorization");
  const rawKey =
    req.headers.get("x-api-key") ??
    (authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined);

  if (!rawKey) {
    return Response.json({ error: "Missing API key" }, { status: 401 });
  }

  if (!rawKey.startsWith("tmk_")) {
    let key: ApiKeyInfo | null;
    try {
      key = await verifyOAuthToken(rawKey, scopes);
    } catch (err) {
      if (!(err instanceof JwksUnavailableError)) throw err;
      logger.error({ err }, "JWKS unavailable, cannot verify access token");
      return Response.json(
        { error: "Token verification is temporarily unavailable", code: AUTH_UNAVAILABLE },
        { status: 503, headers: { "Retry-After": String(AUTH_UNAVAILABLE_RETRY_AFTER_SECONDS) } },
      );
    }
    return key ?? Response.json({ error: "Invalid or expired token" }, { status: 403 });
  }

  if (scopes.some(isOfficialOnlyScope)) {
    return Response.json({ error: "Only official apps can use this endpoint" }, { status: 403 });
  }
  const result = await auth.api.verifyApiKey({
    body: { key: rawKey, permissions: scopesToPermissions(scopes) },
  });
  if (!result.valid || !result.key) {
    return Response.json(
      { error: result.error?.message ?? "Forbidden" },
      { status: 403 }
    );
  }
  return {
    userId: result.key.referenceId,
    keyId: result.key.id,
    permissions: result.key.permissions ?? {},
    name: result.key.name,
    expiresAt: result.key.expiresAt,
  };
}

async function meter(key: ApiKeyInfo, cost: number, run: () => Promise<Response>): Promise<Response> {
  // Layered rate-limit check. Consume in order; refund earlier consumes
  // if a later limiter rejects. The race window is small and never grants
  // extra budget — it only briefly over-counts during contention.
  const perKey = await apiKeyLimiter.check(key.keyId, cost);
  if (perKey.limited) {
    const quota = await peekMonthly(key.userId);
    return finalize429(perKey.retryAfter, "Per-key rate limit exceeded", {
      cost,
      perKey: { limit: perKey.limit, remaining: perKey.remaining, retryAfter: perKey.retryAfter },
      perUser: { limit: 0, remaining: 0, retryAfter: 0 },
      quota,
    }, /*headersFromLimiter*/ true);
  }

  const perUser = await apiUserLimiter.check(key.userId, cost);
  if (perUser.limited) {
    await apiKeyLimiter.reward(key.keyId, cost);
    const quota = await peekMonthly(key.userId);
    return finalize429(perUser.retryAfter, "Per-user rate limit exceeded", {
      cost,
      perKey: { limit: perKey.limit, remaining: perKey.remaining + cost, retryAfter: perKey.retryAfter },
      perUser: { limit: perUser.limit, remaining: perUser.remaining, retryAfter: perUser.retryAfter },
      quota,
    }, true);
  }

  const quota = await consumeMonthly(key.userId, cost);
  if (!quota.ok) {
    await apiKeyLimiter.reward(key.keyId, cost);
    await apiUserLimiter.reward(key.userId, cost);
    const retryAfter = Math.max(
      1,
      Math.floor((quota.resetAt.getTime() - Date.now()) / 1000),
    );
    return finalize429(retryAfter, "Monthly quota exceeded", {
      cost,
      perKey: { limit: perKey.limit, remaining: perKey.remaining + cost, retryAfter: perKey.retryAfter },
      perUser: { limit: perUser.limit, remaining: perUser.remaining + cost, retryAfter: perUser.retryAfter },
      quota,
    }, true);
  }

  const state: RateState = {
    cost,
    perKey: { limit: perKey.limit, remaining: perKey.remaining, retryAfter: perKey.retryAfter },
    perUser: { limit: perUser.limit, remaining: perUser.remaining, retryAfter: perUser.retryAfter },
    quota,
  };

  let response: Response;
  try {
    response = await run();
  } catch (err) {
    // If the handler itself throws, refund — the request didn't succeed.
    await Promise.all([
      apiKeyLimiter.reward(key.keyId, cost),
      apiUserLimiter.reward(key.userId, cost),
      refundMonthly(key.userId, cost),
    ]);
    throw err;
  }
  return applyV1Headers(response, state);
}

function finalize429(
  retryAfter: number,
  message: string,
  state: RateState,
  setRetryAfter: boolean,
): Response {
  const res = Response.json({ error: message }, { status: 429 });
  applyV1Headers(res, state);
  if (setRetryAfter) {
    res.headers.set("Retry-After", String(Math.max(1, retryAfter)));
  }
  return res;
}
