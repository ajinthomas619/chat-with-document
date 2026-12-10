import { describe, expect, it } from "vitest";
import { HealthResponseSchema } from "@virallens/shared";

describe("web shared contract", () => {
  it("parses HealthResponseSchema from @virallens/shared", () => {
    const parsed = HealthResponseSchema.parse({
      status: "ok",
      database: "connected",
      service: "api",
      timestamp: new Date().toISOString()
    });
    expect(parsed.database).toBe("connected");
  });
});
