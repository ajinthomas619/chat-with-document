"use client";

import type { UserDto } from "@virallens/shared";
import type { JSX } from "react";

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

      <div className="flex items-center gap-3 text-xs text-slate-600">
        <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
          {user.email}
        </span>
        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(
                "Permanently delete your account, all uploaded documents, chunks, and chat history?"
              )
            ) {
              void onDeleteAccount();
            }
          }}
          className="rounded-md border border-red-200 px-2.5 py-1 font-medium text-red-700 transition hover:bg-red-50"
        >
          Delete account
        </button>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
