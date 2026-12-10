import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { IDatabaseHealthChecker } from "../src/db/pool.js";

class StubDbHealth implements IDatabaseHealthChecker {
  public constructor(private readonly healthy: boolean) {}

  public async checkHealth(): Promise<boolean> {
    return this.healthy;
  }

  public async close(): Promise<void> {
    return;
  }
}

describe("createApp health check", () => {
  it("constructs Express app with stubbed database health checker", () => {
    const app = createApp({
      corsOrigin: "http://localhost:3000",
      dbHealth: new StubDbHealth(true)
    });
    expect(app).toBeDefined();
  });
});
