import { describe, expect, it } from "vitest";
import { chunithmVersionTable } from "./versions";

const jst = (instant: string) => new Date(`${instant}+09:00`);

describe("chunithmVersionTable", () => {
  it("moves International to Mate on its own release day", () => {
    expect(chunithmVersionTable.current("intl", jst("2026-10-22T06:59:59"))).toBe(8);
    expect(chunithmVersionTable.current("intl", jst("2026-10-22T07:00:00"))).toBe(9);
    expect(chunithmVersionTable.current("jp", jst("2026-10-22T06:59:59"))).toBe(9);
  });

  it("moves Japan alone to Mate PLUS at the release boundary", () => {
    const release = jst("2026-12-10T07:00:00");
    expect(chunithmVersionTable.current("jp", jst("2026-12-10T06:59:59"))).toBe(9);
    expect(chunithmVersionTable.current("jp", release)).toBe(10);
    expect(chunithmVersionTable.current("intl", release)).toBe(9);
    expect(chunithmVersionTable.byName("Mate Plus")?.id).toBe(10);
  });
});
