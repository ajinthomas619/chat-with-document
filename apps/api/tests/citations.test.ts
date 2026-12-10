import { describe, expect, it } from "vitest";
import { validateAndStripCitationMarkers } from "../src/services/chat.service.js";

describe("validateAndStripCitationMarkers", () => {
  it("keeps valid markers and strips hallucinated markers", () => {
    const result = validateAndStripCitationMarkers(
      "The fee is $500 [1]. The term is 12 months [99].",
      new Set([1, 2])
    );

    expect(result.hasInvalidMarker).toBe(true);
    expect(result.usedMarkers).toEqual([1]);
    expect(result.cleanedText).toBe("The fee is $500 [1]. The term is 12 months .");
  });
});
