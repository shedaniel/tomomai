import { describe, expect, it } from "vitest";
import { serializeJsonLd } from "./seo";

describe("serializeJsonLd", () => {
  it("escapes HTML-significant characters and line separators", () => {
    const out = serializeJsonLd({
      name: "</script><img src=x onerror=alert(1)>&\u2028\u2029",
    });
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
    expect(out).not.toContain("&");
    expect(out).not.toContain("\u2028");
    expect(out).not.toContain("\u2029");
    expect(JSON.parse(out)).toEqual({
      name: "</script><img src=x onerror=alert(1)>&\u2028\u2029",
    });
  });
});
