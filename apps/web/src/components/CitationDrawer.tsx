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

  return (
    <aside className="flex w-full flex-col border-t border-slate-200 bg-white lg:w-96 lg:border-t-0 lg:border-l">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-900">Source [{citation.marker}]</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          Close
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
        <div>
          <p className="font-medium text-slate-500 uppercase">Document</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {citation.documentTitle ?? "Deleted document"}
          </p>
          <p className="mt-0.5 text-slate-600">
            {citation.versionNo !== null ? `Version v${citation.versionNo}` : "Version unavailable"}
            {` · Page ${citation.pageStart}${
              citation.pageEnd !== citation.pageStart ? `–${citation.pageEnd}` : ""
            }`}
          </p>
        </div>

        <div>
          <p className="font-medium text-slate-500 uppercase">Excerpt</p>
          {citation.snippet ? (
            <blockquote className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 whitespace-pre-wrap leading-relaxed text-slate-800">
              {citation.snippet}
            </blockquote>
          ) : (
            <p className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
              Source deleted — snippet permanently removed.
            </p>
          )}
        </div>

        {citation.documentId && citation.snippet && (
          <a
            href={apiClient.getDownloadUrl(citation.documentId, citation.pageStart)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-700"
          >
            View page {citation.pageStart}
          </a>
        )}
      </div>
    </aside>
  );
}
