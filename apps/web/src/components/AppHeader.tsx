"use client";

import type { UserDto } from "@virallens/shared";
import { useState, type JSX } from "react";

export type AppTab = "chat" | "documents";

interface IAppHeaderProps {
  user: UserDto;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onLogout: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function AppHeader({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  onDeleteAccount
}: IAppHeaderProps): JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5">
          <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold tracking-wide text-white">
            ViralLens
          </span>
          <span className="text-sm font-semibold text-slate-900">Document Intelligence</span>
        </div>

        <nav className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => onSelectTab("chat")}
            className={`rounded-md px-3 py-1.5 transition ${
              activeTab === "chat"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Chat
          </button>
          <button
            type="button"
            onClick={() => onSelectTab("documents")}
            className={`rounded-md px-3 py-1.5 transition ${
              activeTab === "documents"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Documents
          </button>
        </nav>
      </div>

      <div className="relative flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => void onLogout()}
          className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 transition hover:bg-slate-100"
        >
          Sign out
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
          aria-expanded={menuOpen}
        >
          <span className="max-w-[160px] truncate">{user.email}</span>
          <span className="text-slate-400">▾</span>
        </button>

        {menuOpen && (
          <div className="absolute top-full right-0 z-20 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
            <div className="border-b border-slate-100 px-2.5 py-1.5 text-[11px] text-slate-500">
              Signed in as <span className="font-medium text-slate-800">{user.email}</span>
            </div>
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
              className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-700 transition hover:bg-red-50"
            >
              Delete account...
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
