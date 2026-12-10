"use client";

import type { UserDto } from "@virallens/shared";
import { useState, type JSX } from "react";

export type AppTab = "chat" | "documents";

interface IAppHeaderProps {
  user: UserDto;
  documentCount: number;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onLogout: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AppHeader({
  user,
  documentCount,
  activeTab,
  onSelectTab,
  onLogout,
  onDeleteAccount
}: IAppHeaderProps): JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const avatarLetter = (user.email[0] ?? "U").toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-3 text-white shadow-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 shadow-sm ring-1 ring-white/20">
              <svg
                className="h-5 w-5 text-white"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
                />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-white">
                  ViralLens
                </span>
                <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-200">
                  RAG v1
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Private Document Intelligence</p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => onSelectTab("chat")}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 transition ${
                activeTab === "chat"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"
                />
              </svg>
              Chat
            </button>
            <button
              type="button"
              onClick={() => onSelectTab("documents")}
              className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 transition ${
                activeTab === "documents"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z"
                />
              </svg>
              Documents
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  activeTab === "documents"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {documentCount}
              </span>
            </button>
          </nav>
        </div>

        <div className="relative flex items-center gap-3 text-xs">
          <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 md:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            RLS Isolated
          </div>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            Sign out
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            aria-expanded={menuOpen}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500/30 font-mono text-[11px] font-semibold text-indigo-200 ring-1 ring-indigo-400/40">
              {avatarLetter}
            </span>
            <span className="hidden max-w-[150px] truncate font-mono text-[11px] sm:inline">
              {user.email}
            </span>
            <span className="text-slate-400">▾</span>
          </button>

          {menuOpen && (
            <div className="absolute top-full right-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-xl">
              <div className="border-b border-slate-100 px-3 py-2 text-[11px] text-slate-500">
                Signed in as
                <p className="truncate font-mono font-semibold text-slate-900">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void onLogout();
                }}
                className="mt-1 w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Sign out
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (
                    window.confirm(
                      "Permanently delete your account, all uploaded documents, chunks, and chat history?"
                    )
                  ) {
                    void onDeleteAccount();
                  }
                }}
                className="mt-0.5 w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium text-red-700 transition hover:bg-red-50"
              >
                Delete account...
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
