"use client";

import type { CitationDto } from "@virallens/shared";
import type { JSX } from "react";
import { apiClient } from "@/services/api-client";

interface ICitationDrawerProps {
  citation: CitationDto | null;
  onClose: () => void;
}

export function CitationDrawer({ citation, onClose }: ICitationDrawerProps): JSX.Element | null {
  if (!citation) {
    return null;
  }

  const pageUrl =
    citation.documentId && citation.snippet
      ? apiClient.getDownloadUrl(citation.documentId, citation.pageStart)
      : null;

  return (
    <aside className="flex w-full flex-col border-t border-slate-200 bg-white lg:w-[440px] lg:border-t-0 lg:border-l">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
            [{citation.marker}]
          </span>
          <h3 className="text-sm font-semibold text-slate-900">Source Inspector</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Provenance
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {citation.documentTitle ?? "Deleted document"}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600">
            <span className="rounded bg-white px-2 py-0.5 shadow-2xs">
              {citation.versionNo !== null ? `v${citation.versionNo}` : "v—"}
            </span>
            <span className="rounded bg-white px-2 py-0.5 shadow-2xs">
              Page {citation.pageStart ?? "—"}
              {citation.pageEnd !== null &&
              citation.pageStart !== null &&
              citation.pageEnd !== citation.pageStart
                ? `–${citation.pageEnd}`
                : ""}
            </span>
          </div>
        </div>

        <div>
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Highlighted Passage
          </p>
          {citation.snippet ? (
            <blockquote className="mt-1.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 whitespace-pre-wrap leading-relaxed text-slate-900">
              <mark className="rounded bg-amber-200/70 px-0.5 text-slate-950">
                {citation.snippet}
              </mark>
            </blockquote>
          ) : (
            <p className="mt-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-amber-800">
              Source deleted — snippet permanently removed.
            </p>
          )}
        </div>

        {pageUrl && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Document Page Preview
              </p>
              <a
                href={pageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-indigo-600 hover:underline"
              >
                Open in new tab ↗
              </a>
            </div>
            <iframe
              src={pageUrl}
              title={`Source ${citation.marker} preview`}
              className="h-72 w-full rounded-xl border border-slate-200 bg-slate-100"
            />
          </div>
        )}
      </div>
    </aside>
  );
}
