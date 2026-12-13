import { describe, expect, it } from "vitest";
import { difficultyToCode } from "./maimai/codes";
import { formatGameLevel } from "./presentation";

describe("formatGameLevel", () => {
  it("keeps the published UTAGE level when the constant is unknown", () => {
    const utage = difficultyToCode("utage");
    expect(formatGameLevel("maimai", 146, utage, "14+")).toBe("14+");
    expect(formatGameLevel("maimai", 140, utage, "14")).toBe("14");
    expect(formatGameLevel("maimai", 146, utage)).toBe("14.?");
  });

  it("shows the precise decimal on charts with a known constant", () => {
    expect(formatGameLevel("maimai", 148, difficultyToCode("master"), "14+")).toBe("14.8");
  });
});
