import { describe, expect, it } from "vitest";
import { HealthResponseSchema, RegisterInputSchema } from "../src/schemas.js";

describe("@virallens/shared schemas", () => {
  it("validates a health response payload", () => {
    const parsed = HealthResponseSchema.parse({
      status: "ok",
      database: "connected",
      service: "api",
      timestamp: "2026-12-10T00:00:00.000Z"
    });
    expect(parsed.status).toBe("ok");
  });

  it("rejects passwords without letters and numbers in RegisterInputSchema", () => {
    expect(
      RegisterInputSchema.safeParse({
        email: "user@example.com",
        password: "123"
      }).success
    ).toBe(false);

    expect(
      RegisterInputSchema.safeParse({
        email: "user@example.com",
        password: "onlyletters"
      }).success
    ).toBe(false);

    expect(
      RegisterInputSchema.safeParse({
        email: "user@example.com",
        password: "validPass1"
      }).success
    ).toBe(true);
  });
});
