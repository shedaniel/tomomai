import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { z } from "zod";

const { rows } = vi.hoisted(() => ({ rows: [] as unknown[][] }));

vi.mock("@/lib/auth", () => ({ auth: { api: { verifyApiKey: vi.fn() } } }));
vi.mock("@/lib/db", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "from", "innerJoin", "leftJoin", "where"]) chain[m] = () => chain;
  chain.limit = async () => rows.shift() ?? [];
  return { db: chain };
});
vi.mock("@/lib/request-logger", () => ({
  withRequestLogContext: (_route: unknown, handler: (request: unknown, context: object) => Promise<Response>) =>
    (request: unknown, context: object) => handler(request, { ...context, requestId: "protect-jwks-test" }),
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

const BASE_URL = "https://jwks.test";
const ISSUER = `${BASE_URL}/api/auth`;

const handler = withApiKey(
  defineRoute({
    method: "GET",
    path: "/api/v1/protect-jwks-test",
    tag: "Test",
    summary: "Protect JWKS test",
    scope: "user:metadata:read",
    cost: 1,
    response: z.object({ userId: z.string() }),
  }),
  async (_req, key) => Response.json({ userId: key.userId }),
);

function call(token: string) {
  const req = new NextRequest(`${BASE_URL}/api/v1/me`, { headers: { authorization: `Bearer ${token}` } });
  return handler(req, { params: Promise.resolve({}) });
}

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function signJwt(privateKey: KeyObject, kid: string, claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64url({ alg: "EdDSA", kid })}.${b64url({
    iss: ISSUER,
    aud: BASE_URL,
    sub: "user-1",
    azp: "client-1",
    scope: "user:metadata:read",
    iat: now,
    exp: now + 600,
    ...claims,
  })}`;
  return `${body}.${sign(null, Buffer.from(body), privateKey).toString("base64url")}`;
}

// better-auth caches the last JWKS per process, so every test uses its own kid to force a fetch.
let kidSeq = 0;
function freshKey() {
  const kid = `kid-${++kidSeq}`;
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const jwks = { keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" }] };
  return { kid, privateKey, jwks };
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  rows.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BETTER_AUTH_URL", BASE_URL);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("JWT verification against our JWKS", () => {
  it("serves a valid JWT", async () => {
    const { kid, privateKey, jwks } = freshKey();
    fetchMock.mockResolvedValue(Response.json(jwks));
    rows.push([{ disabled: false, skipConsent: false, consentId: "c1" }]);
    const res = await call(signJwt(privateKey, kid));
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(`${ISSUER}/jwks`, expect.anything());
  });

  it.each([
    ["the fetch fails", () => Promise.reject(new TypeError("fetch failed"))],
    ["the fetch times out", () => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"))],
    ["the JWKS answers 502", () => Promise.resolve(new Response("bad gateway", { status: 502 }))],
    ["the JWKS body is not a key set", () => Promise.resolve(Response.json({ nope: true }))],
  ])("answers 503 AUTH_UNAVAILABLE, not an invalid token, when %s", async (_name, impl) => {
    const { kid, privateKey } = freshKey();
    fetchMock.mockImplementation(impl);
    const res = await call(signJwt(privateKey, kid));
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(await res.json()).toEqual({ error: expect.any(String), code: "AUTH_UNAVAILABLE" });
  });

  it.each([
    ["is signed by another key", (kid: string) => signJwt(generateKeyPairSync("ed25519").privateKey, kid)],
    ["has expired", (kid: string, key: KeyObject) => signJwt(key, kid, { exp: Math.floor(Date.now() / 1000) - 60 })],
    ["names another audience", (kid: string, key: KeyObject) => signJwt(key, kid, { aud: "https://elsewhere.test" })],
    ["names another issuer", (kid: string, key: KeyObject) => signJwt(key, kid, { iss: "https://elsewhere.test/api/auth" })],
    ["lacks the route's scope", (kid: string, key: KeyObject) => signJwt(key, kid, { scope: "stats:read" })],
  ])("refuses a JWT that %s with 403", async (_name, makeToken) => {
    const { kid, privateKey, jwks } = freshKey();
    fetchMock.mockResolvedValue(Response.json(jwks));
    rows.push([{ disabled: false, skipConsent: false, consentId: "c1" }]);
    expect((await call(makeToken(kid, privateKey))).status).toBe(403);
  });

  it("never fetches the JWKS for an opaque token", async () => {
    rows.push([{ id: "t1", userId: "user-1", scopes: ["user:metadata:read"], expiresAt: new Date(Date.now() + 60_000), clientDisabled: false }]);
    expect((await call("opaque-token")).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
