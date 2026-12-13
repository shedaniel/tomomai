import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { limited } = vi.hoisted(() => ({ limited: { value: false } }));

vi.mock("./redis-rate-limit", () => {
  const limiter = {
    checkRequest: async () =>
      limited.value
        ? { limited: true, headers: { "X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "30", "Retry-After": "30" } }
        : { limited: false },
  };
  return { apiLimiter: limiter, authLimiter: limiter, songDetailLimiter: limiter, clientIp: () => "203.0.113.1" };
});

import { CORS_CONFIG } from "./config";
import { securityMiddleware } from "./middleware";

const origin = CORS_CONFIG.allowedOrigins[0];

function apiRequest() {
  return new NextRequest("https://example.test/api/v1/me", { headers: { origin } });
}

function expectCors(res: NextResponse) {
  expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
  expect(res.headers.get("Access-Control-Allow-Methods")).toBe(CORS_CONFIG.allowedMethods.join(", "));
  expect(res.headers.get("Access-Control-Allow-Headers")).toBe(CORS_CONFIG.allowedHeaders.join(", "));
  const exposed = res.headers.get("Access-Control-Expose-Headers")?.split(", ") ?? [];
  expect(exposed).toEqual(expect.arrayContaining([
    "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "X-Quota-Limit", "X-Quota-Remaining",
    "X-Quota-Reset", "Retry-After", "x-request-id",
  ]));
}

beforeEach(() => {
  limited.value = false;
});

describe("API CORS headers", () => {
  it("come from CORS_CONFIG and expose the rate limit, quota and request id headers", async () => {
    expectCors(await securityMiddleware(apiRequest()));
  });

  it("are set on the rate limiter's 429 so a browser can read Retry-After", async () => {
    limited.value = true;
    const res = await securityMiddleware(apiRequest());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expectCors(res);
  });

  it("are not set outside /api", async () => {
    const res = await securityMiddleware(new NextRequest("https://example.test/en", { headers: { origin } }));
    expect(res.headers.get("Access-Control-Expose-Headers")).toBeNull();
  });
});
