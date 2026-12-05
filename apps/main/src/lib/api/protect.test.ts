import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";

const { rows, verifyJwsAccessToken } = vi.hoisted(() => ({
  rows: [] as unknown[][],
  verifyJwsAccessToken: vi.fn(),
}));

vi.mock("better-auth/oauth2", () => ({ verifyJwsAccessToken }));
vi.mock("@/lib/auth", () => ({ auth: { api: { verifyApiKey: vi.fn() } } }));
vi.mock("@/lib/db", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "from", "innerJoin", "leftJoin", "where"]) chain[m] = () => chain;
  chain.limit = async () => rows.shift() ?? [];
  return { db: chain };
});
vi.mock("@/lib/request-logger", () => ({
  withRequestLogContext: (_route: unknown, handler: (request: unknown, context: object) => Promise<Response>) =>
    (request: unknown, context: object) => handler(request, { ...context, requestId: "protect-test" }),
}));
vi.mock("@/lib/security/redis-rate-limit", () => {
  const limiter = { check: async () => ({ limited: false, limit: 10, remaining: 9, retryAfter: 0 }), reward: async () => {} };
  return { apiKeyLimiter: limiter, apiUserLimiter: limiter };
});
vi.mock("@/lib/api/quota", () => ({
  consumeMonthly: async () => ({ ok: true, limit: 100, used: 1, resetAt: new Date() }),
  peekMonthly: async () => ({ limit: 100, used: 1, resetAt: new Date() }),
  refundMonthly: async () => {},
}));

import { withApiKey } from "./protect";
import { defineRoute } from "./registry";
import type { ScopeKey } from "./scopes";

function keyedSpec(scope: Exclude<ScopeKey, "public">) {
  return defineRoute({
    method: "GET",
    path: `/api/v1/protect-test/${scope}`,
    tag: "Test",
    summary: "Protect test",
    scope,
    cost: 1,
    response: z.object({ userId: z.string() }),
  });
}

const handler = withApiKey(keyedSpec("user:metadata:read"), async (_req, key) => Response.json({ userId: key.userId }));

const readyHandler = withApiKey(keyedSpec("ready"), async (_req, key) => Response.json({ userId: key.userId }));

function call(token: string, route = handler) {
  const req = new NextRequest("https://example.test/api/v1/me", { headers: { authorization: `Bearer ${token}` } });
  return route(req, { params: Promise.resolve({}) });
}

const jwt = "header.payload.signature";
const future = new Date(Date.now() + 60_000);

beforeEach(() => {
  rows.length = 0;
  verifyJwsAccessToken.mockReset();
  verifyJwsAccessToken.mockResolvedValue({ sub: "user-1", azp: "client-1", scope: "user:metadata:read" });
});

describe("OAuth access tokens", () => {
  it.each([
    ["consent is present", [{ disabled: false, skipConsent: false, consentId: "c1" }], 200],
    ["consent was revoked", [{ disabled: false, skipConsent: false, consentId: null }], 403],
    ["client is disabled", [{ disabled: true, skipConsent: false, consentId: "c1" }], 403],
    ["client was deleted", [], 403],
  ])("JWT is served only while the grant is active: %s", async (_name, grant, status) => {
    rows.push(grant);
    expect((await call(jwt)).status).toBe(status);
  });

  it.each([
    [false, 200],
    [true, 403],
  ])("opaque token with clientDisabled=%s returns %i", async (clientDisabled, status) => {
    rows.push([{ id: "t1", userId: "user-1", scopes: ["user:metadata:read"], expiresAt: future, clientDisabled }]);
    expect((await call("opaque-token")).status).toBe(status);
  });

  it("never lets an OAuth token use an internal scope, even one stored on the client", async () => {
    const submitHandler = withApiKey(keyedSpec("snapshot:submit"), async () => Response.json({}));
    rows.push([{ id: "t1", userId: "user-1", scopes: ["snapshot:submit"], expiresAt: future, clientDisabled: false }]);
    expect((await call("opaque-token", submitHandler)).status).toBe(403);
  });

  it("grants the ready scope to tokens whose app did not request it", async () => {
    rows.push([{ id: "t1", userId: "user-1", scopes: ["user:metadata:read"], expiresAt: future, clientDisabled: false }]);
    expect((await call("opaque-token", readyHandler)).status).toBe(200);
  });
});

describe("official-only scopes", () => {
  const tokenWriteHandler = withApiKey(keyedSpec("fetch:token:write"), async (_req, key) => Response.json({ userId: key.userId }));

  it.each([
    [{ official: true }, 200],
    [{ official: false }, 403],
    [null, 403],
  ])("serves a JWT only for an official client: metadata %j", async (metadata, status) => {
    verifyJwsAccessToken.mockResolvedValue({ sub: "user-1", azp: "client-1", scope: "fetch:token:write" });
    rows.push([{ disabled: false, skipConsent: false, metadata, consentId: "c1" }]);
    expect((await call(jwt, tokenWriteHandler)).status).toBe(status);
  });

  it.each([
    [{ official: true }, 200],
    [JSON.stringify({ official: true }), 200],
    [{}, 403],
  ])("serves an opaque token only for an official client: metadata %j", async (clientMetadata, status) => {
    rows.push([{ id: "t1", userId: "user-1", scopes: ["fetch:token:write"], expiresAt: future, clientDisabled: false, clientMetadata }]);
    expect((await call("opaque-token", tokenWriteHandler)).status).toBe(status);
  });

  it("refuses API keys", async () => {
    expect((await call("tmk_key", tokenWriteHandler)).status).toBe(403);
  });
});
