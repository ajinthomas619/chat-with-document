import mammoth from "mammoth";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

export interface IExtractedBlock {
  pageStart: number;
  pageEnd: number;
  sectionPath: string | null;
  kind: "text" | "table";
  extraction: "text" | "vision";
  content: string;
}

export interface IExtractionResult {
  pageCount: number;
  blocks: IExtractedBlock[];
}

interface IPdfTextItemRaw {
  str?: string;
  transform?: number[];
}

interface IPositionedToken {
  text: string;
  x: number;
  y: number;
}

function groupPdfTokensIntoLines(tokens: ReadonlyArray<IPositionedToken>): IPositionedToken[][] {
  const sorted = [...tokens].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: IPositionedToken[][] = [];
  const yTolerance = 3;

  for (const token of sorted) {
    const lastLine = lines[lines.length - 1];
    const firstToken = lastLine?.[0];
    if (lastLine && firstToken && Math.abs(firstToken.y - token.y) <= yTolerance) {
      lastLine.push(token);
    } else {
      lines.push([token]);
    }
  }

  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
  }

  return lines;
}

function splitLineIntoColumns(line: ReadonlyArray<IPositionedToken>): string[] {
  const columns: string[] = [];
  let currentCol = "";
  let prevX: number | null = null;
  const columnGapThreshold = 28;

  for (const token of line) {
    if (prevX !== null && token.x - prevX > columnGapThreshold) {
      if (currentCol.trim().length > 0) {
        columns.push(currentCol.trim());
      }
      currentCol = token.text;
    } else {
      currentCol = currentCol.length > 0 ? `${currentCol} ${token.text}` : token.text;
    }
    prevX = token.x + token.text.length * 4;
  }

  if (currentCol.trim().length > 0) {
    columns.push(currentCol.trim());
  }
  return columns;
}

function buildMarkdownTable(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  if (rows.length === 0) {
    return "";
  }
  const colCount = Math.max(...rows.map((r) => r.length));
  const normalizeRow = (row: ReadonlyArray<string>): string => {
    const padded = Array.from({ length: colCount }, (_, i) => (row[i] ?? "").replace(/\|/g, "\\|"));
    return `| ${padded.join(" | ")} |`;
  };

  const header = rows[0] ?? [];
  const separator = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const body = rows.slice(1).map(normalizeRow);

  return [normalizeRow(header), separator, ...body].join("\n");
}

function extractBlocksFromPageLines(
  lines: ReadonlyArray<IPositionedToken[]>,
  pageNumber: number
): IExtractedBlock[] {
  const blocks: IExtractedBlock[] = [];
  let textBuffer: string[] = [];
  let tableRows: string[][] = [];

  const flushText = (): void => {
    const joined = textBuffer.join("\n").trim();
    if (joined.length > 0) {
      blocks.push({
        pageStart: pageNumber,
        pageEnd: pageNumber,
        sectionPath: null,
        kind: "text",
        extraction: "text",
        content: joined
      });
    }
    textBuffer = [];
  };

  const flushTable = (): void => {
    if (tableRows.length >= 2) {
      blocks.push({
        pageStart: pageNumber,
        pageEnd: pageNumber,
        sectionPath: null,
        kind: "table",
        extraction: "text",
        content: buildMarkdownTable(tableRows)
      });
    } else if (tableRows.length === 1) {
      const single = tableRows[0]?.join(" ") ?? "";
      if (single.trim().length > 0) {
        textBuffer.push(single);
      }
    }
    tableRows = [];
  };

  for (const line of lines) {
    const columns = splitLineIntoColumns(line);
    if (columns.length >= 3) {
      flushText();
      tableRows.push(columns);
    } else {
      flushTable();
      const lineText = line
        .map((t) => t.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (lineText.length > 0) {
        textBuffer.push(lineText);
      }
    }
  }

  flushTable();
  flushText();
  return blocks;
}

function htmlToMarkdownBlocks(html: string): IExtractedBlock[] {
  const blocks: IExtractedBlock[] = [];
  let currentSection: string | null = null;

  const cleanText = (raw: string): string =>
    raw
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const tokenRegex = /<(h[1-6]|p|li|table)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null = tokenRegex.exec(html);

  while (match !== null) {
    const tag = (match[1] ?? "").toLowerCase();
    const inner = match[2] ?? "";

    if (tag.startsWith("h")) {
      const headingText = cleanText(inner);
      if (headingText.length > 0) {
        currentSection = headingText;
        blocks.push({
          pageStart: 1,
          pageEnd: 1,
          sectionPath: currentSection,
          kind: "text",
          extraction: "text",
          content: `## ${headingText}`
        });
      }
    } else if (tag === "table") {
      const rowMatches = [...inner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      const parsedRows = rowMatches.map((rowMatch) => {
        const cellMatches = [...(rowMatch[1] ?? "").matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)];
        return cellMatches.map((cell) => cleanText(cell[1] ?? ""));
      });
      const nonEmptyRows = parsedRows.filter((r) => r.length > 0);
      if (nonEmptyRows.length > 0) {
        blocks.push({
          pageStart: 1,
          pageEnd: 1,
          sectionPath: currentSection,
          kind: "table",
          extraction: "text",
          content: buildMarkdownTable(nonEmptyRows)
        });
      }
    } else {
      const paragraphText = cleanText(inner);
      if (paragraphText.length > 0) {
        blocks.push({
          pageStart: 1,
          pageEnd: 1,
          sectionPath: currentSection,
          kind: "text",
          extraction: "text",
          content: paragraphText
        });
      }
    }

    match = tokenRegex.exec(html);
  }

  return blocks;
}

export async function extractDocumentBlocks(
  mime: string,
  buffer: Buffer,
  onProgress?: (pagesDone: number, totalPages: number) => Promise<void>
): Promise<IExtractionResult> {
  if (mime === "application/pdf") {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0
    });
    const pdfDoc = await loadingTask.promise;
    const blocks: IExtractedBlock[] = [];

    if (onProgress) {
      await onProgress(0, pdfDoc.numPages);
    }

    for (let pageNo = 1; pageNo <= pdfDoc.numPages; pageNo += 1) {
      const page = await pdfDoc.getPage(pageNo);
      const textContent = await page.getTextContent();
      const tokens: IPositionedToken[] = [];

      for (const rawItem of textContent.items) {
        const item = rawItem as IPdfTextItemRaw;
        const text = item.str?.trim() ?? "";
        const transform = item.transform;
        if (text.length > 0 && transform && transform.length >= 6) {
          tokens.push({
            text,
            x: transform[4] ?? 0,
            y: transform[5] ?? 0
          });
        }
      }

      const lines = groupPdfTokensIntoLines(tokens);
      blocks.push(...extractBlocksFromPageLines(lines, pageNo));

      if (onProgress && (pageNo % 5 === 0 || pageNo === pdfDoc.numPages)) {
        await onProgress(pageNo, pdfDoc.numPages);
      }
    }

    return {
      pageCount: pdfDoc.numPages,
      blocks
    };
  }

  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.convertToHtml({ buffer });
    const blocks = htmlToMarkdownBlocks(result.value);
    return {
      pageCount: 1,
      blocks
    };
  }

  const rawText = buffer.toString("utf-8").trim();
  if (rawText.length === 0) {
    return { pageCount: 1, blocks: [] };
  }

  return {
    pageCount: 1,
    blocks: [
      {
        pageStart: 1,
        pageEnd: 1,
        sectionPath: null,
        kind: "text",
        extraction: "text",
        content: rawText
      }
    ]
  };
}
