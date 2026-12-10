import type { IExtractedBlock } from "./extractor.js";

export interface IChunkRecordInput {
  ordinal: number;
  pageStart: number;
  pageEnd: number;
  sectionPath: string | null;
  kind: "text" | "table";
  extraction: "text" | "vision";
  content: string;
  embeddedText: string;
  tokenCount: number;
}

const TARGET_MIN_TOKENS = 500;
const TARGET_MAX_TOKENS = 800;
const OVERLAP_RATIO = 0.15;

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function formatEmbeddedPrefix(
  documentTitle: string,
  sectionPath: string | null,
  pageStart: number,
  content: string
): string {
  const section = sectionPath ?? "General";
  return `Document: ${documentTitle} | Section: ${section} | Page: ${pageStart}\n${content}`;
}

function chunkTableBlock(
  documentTitle: string,
  block: IExtractedBlock,
  startOrdinal: number
): IChunkRecordInput[] {
  const lines = block.content
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length <= 2) {
    const content = `Table from ${documentTitle}, page ${block.pageStart}\n${block.content}`;
    return [
      {
        ordinal: startOrdinal,
        pageStart: block.pageStart,
        pageEnd: block.pageEnd,
        sectionPath: block.sectionPath,
        kind: "table",
        extraction: block.extraction,
        content,
        embeddedText: formatEmbeddedPrefix(
          documentTitle,
          block.sectionPath,
          block.pageStart,
          content
        ),
        tokenCount: estimateTokens(content)
      }
    ];
  }

  const headerLine = lines[0] ?? "";
  const separatorLine = lines[1] ?? "";
  const dataRows = lines.slice(2);
  const chunks: IChunkRecordInput[] = [];
  let currentRows: string[] = [];
  let currentTokens = estimateTokens(`${headerLine}\n${separatorLine}`);
  let ordinal = startOrdinal;

  const flushGroup = (): void => {
    if (currentRows.length === 0) {
      return;
    }
    const tableBody = [headerLine, separatorLine, ...currentRows].join("\n");
    const content = `Table from ${documentTitle}, page ${block.pageStart}\n${tableBody}`;
    chunks.push({
      ordinal,
      pageStart: block.pageStart,
      pageEnd: block.pageEnd,
      sectionPath: block.sectionPath,
      kind: "table",
      extraction: block.extraction,
      content,
      embeddedText: formatEmbeddedPrefix(
        documentTitle,
        block.sectionPath,
        block.pageStart,
        content
      ),
      tokenCount: estimateTokens(content)
    });
    ordinal += 1;
    currentRows = [];
    currentTokens = estimateTokens(`${headerLine}\n${separatorLine}`);
  };

  for (const row of dataRows) {
    const rowTokens = estimateTokens(row);
    if (currentRows.length > 0 && currentTokens + rowTokens > TARGET_MAX_TOKENS) {
      flushGroup();
    }
    currentRows.push(row);
    currentTokens += rowTokens;
  }

  flushGroup();
  return chunks;
}

function chunkTextBlock(
  documentTitle: string,
  block: IExtractedBlock,
  startOrdinal: number
): IChunkRecordInput[] {
  const paragraphs = block.content
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const chunks: IChunkRecordInput[] = [];
  let buffer: string[] = [];
  let bufferTokens = 0;
  let ordinal = startOrdinal;

  const pushChunk = (rawText: string): void => {
    const clean = rawText.trim();
    if (clean.length === 0) {
      return;
    }
    chunks.push({
      ordinal,
      pageStart: block.pageStart,
      pageEnd: block.pageEnd,
      sectionPath: block.sectionPath,
      kind: "text",
      extraction: block.extraction,
      content: clean,
      embeddedText: formatEmbeddedPrefix(
        documentTitle,
        block.sectionPath,
        block.pageStart,
        clean
      ),
      tokenCount: estimateTokens(clean)
    });
    ordinal += 1;
  };

  for (const paragraph of paragraphs) {
    const paraTokens = estimateTokens(paragraph);
    if (paraTokens > TARGET_MAX_TOKENS) {
      if (buffer.length > 0) {
        pushChunk(buffer.join("\n\n"));
        buffer = [];
        bufferTokens = 0;
      }

      const maxChars = TARGET_MAX_TOKENS * 4;
      const overlapChars = Math.floor(maxChars * OVERLAP_RATIO);
      let start = 0;
      while (start < paragraph.length) {
        const end = Math.min(start + maxChars, paragraph.length);
        pushChunk(paragraph.slice(start, end));
        if (end >= paragraph.length) {
          break;
        }
        start = Math.max(start + 1, end - overlapChars);
      }
      continue;
    }

    if (bufferTokens + paraTokens > TARGET_MAX_TOKENS && bufferTokens >= TARGET_MIN_TOKENS) {
      const joined = buffer.join("\n\n");
      pushChunk(joined);

      const overlapChars = Math.floor(joined.length * OVERLAP_RATIO);
      const tail = overlapChars > 0 ? joined.slice(-overlapChars).trim() : "";
      buffer = tail.length > 0 ? [tail, paragraph] : [paragraph];
      bufferTokens = estimateTokens(buffer.join("\n\n"));
    } else {
      buffer.push(paragraph);
      bufferTokens += paraTokens;
    }
  }

  if (buffer.length > 0) {
    pushChunk(buffer.join("\n\n"));
  }

  return chunks;
}

export function buildStructureAwareChunks(
  documentTitle: string,
  blocks: ReadonlyArray<IExtractedBlock>
): IChunkRecordInput[] {
  const allChunks: IChunkRecordInput[] = [];
  let ordinal = 0;

  for (const block of blocks) {
    const produced =
      block.kind === "table"
        ? chunkTableBlock(documentTitle, block, ordinal)
        : chunkTextBlock(documentTitle, block, ordinal);
    allChunks.push(...produced);
    ordinal += produced.length;
  }

  return allChunks;
}
