import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveBaseUrlFromHeaders } from "./base-url";

describe("resolveBaseUrlFromHeaders", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("allows subdomains of the configured site apex", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://tomomai.lol");
    const headers = new Headers({
      "x-forwarded-host": "cn.tomomai.lol",
      "x-forwarded-proto": "https",
    });
    expect(resolveBaseUrlFromHeaders(headers)).toBe("https://cn.tomomai.lol");
  });

  it("rejects untrusted x-forwarded-host and falls back to resolveBaseUrl", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://tomomai.lol");
    const headers = new Headers({
      "x-forwarded-host": "evil.example.com",
      "x-forwarded-proto": "https",
    });
    expect(resolveBaseUrlFromHeaders(headers)).toBe("https://tomomai.lol");
  });

  it("sanitizes invalid x-forwarded-proto values", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://tomomai.lol");
    const headers = new Headers({
      "x-forwarded-host": "cn.tomomai.lol",
      "x-forwarded-proto": "javascript://alert(1)",
    });
    expect(resolveBaseUrlFromHeaders(headers)).toBe("https://cn.tomomai.lol");
  });

  it("accepts hosts listed in TRUSTED_ORIGINS", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://tomomai.lol");
    vi.stubEnv("TRUSTED_ORIGINS", "https://mirror.example.org");
    const headers = new Headers({
      "x-forwarded-host": "mirror.example.org",
      "x-forwarded-proto": "https",
    });
    expect(resolveBaseUrlFromHeaders(headers)).toBe("https://mirror.example.org");
  });
});
