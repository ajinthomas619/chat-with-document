import { describe, expect, it } from "vitest";
import { buildStructureAwareChunks } from "../src/ingestion/chunker.js";

describe("buildStructureAwareChunks", () => {
  it("never splits inside a table row and repeats table headers on split chunks", () => {
    const rows = Array.from(
      { length: 80 },
      (_, idx) => `| Item-${idx + 1} | Description for contract line item number ${idx + 1} | $${(idx + 1) * 100} |`
    );
    const markdownTable = [
      "| Item | Description | Amount |",
      "| --- | --- | --- |",
      ...rows
    ].join("\n");

    const chunks = buildStructureAwareChunks("Master Services Agreement", [
      {
        pageStart: 4,
        pageEnd: 4,
        sectionPath: "Pricing",
        kind: "table",
        extraction: "text",
        content: markdownTable
      }
    ]);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.kind).toBe("table");
      expect(chunk.content).toContain("Table from Master Services Agreement, page 4");
      expect(chunk.content).toContain("| Item | Description | Amount |");
      expect(chunk.embeddedText).toContain("Document: Master Services Agreement | Section: Pricing | Page: 4");
    }
  });
});
