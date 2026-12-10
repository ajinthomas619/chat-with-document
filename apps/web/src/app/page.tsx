"use client";

import type { DocumentDto, UserDto } from "@virallens/shared";
import { useCallback, useEffect, useState, type JSX } from "react";
import { AppHeader, type AppTab } from "@/components/AppHeader";
import { AuthScreen } from "@/components/AuthScreen";
import { ChatWorkspace, type IPendingQuestion } from "@/components/ChatWorkspace";
import { DocumentsManager } from "@/components/DocumentsManager";
import { apiClient } from "@/services/api-client";

export default function HomePage(): JSX.Element {
  const [user, setUser] = useState<UserDto | null>(null);
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>("chat");
  const [pendingQuestion, setPendingQuestion] = useState<IPendingQuestion | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshDocuments = useCallback(async (): Promise<void> => {
    try {
      const docs = await apiClient.listDocuments();
      setDocuments(docs);
    } catch {
      setDocuments([]);
    }
  }, []);

  useEffect(() => {
    apiClient.setOnUnauthorizedHandler(() => {
      setUser(null);
      setDocuments([]);
      setActiveTab("chat");
    });

    apiClient
      .me()
      .then(async (currentUser) => {
        setUser(currentUser);
        await refreshDocuments();
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setIsLoading(false);
      });

    return () => {
      apiClient.setOnUnauthorizedHandler(null);
    };
  }, [refreshDocuments]);

  async function handleAuthenticated(loggedInUser: UserDto): Promise<void> {
    setUser(loggedInUser);
    await refreshDocuments();
  }

  async function handleLogout(): Promise<void> {
    try {
      await apiClient.logout();
    } finally {
      setUser(null);
      setDocuments([]);
    }
  }

  async function handleDeleteAccount(): Promise<void> {
    try {
      await apiClient.deleteAccount();
    } finally {
      setUser(null);
      setDocuments([]);
    }
  }

  function handleAskStarterQuestion(documentId: string, starterQuestion: string): void {
    setPendingQuestion({ documentId, question: starterQuestion });
    setActiveTab("chat");
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => void handleAuthenticated(u)} />;
  }

  return (
    <div className="flex h-screen flex-col bg-[#F7F7F5]">
      <AppHeader
        user={user}
        documentCount={documents.length}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteAccount}
      />

      {activeTab === "chat" ? (
        <ChatWorkspace
          documents={documents}
          pendingQuestion={pendingQuestion}
          onConsumePendingQuestion={() => setPendingQuestion(null)}
        />
      ) : (
        <main className="flex-1 overflow-y-auto">
          <DocumentsManager
            documents={documents}
            onRefresh={refreshDocuments}
            onAskStarterQuestion={handleAskStarterQuestion}
          />
        </main>
      )}
    </div>
  );
}
