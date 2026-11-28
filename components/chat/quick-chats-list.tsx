'use client';

// ── Imports ──────────────────────────────────────────────────────────
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, MessageSquare, Trash2, Clock } from 'lucide-react';
import { useTabs } from '@/lib/tabs-context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export type QuickChatItem = {
  id: string;
  title: string;
  model: string;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export function QuickChatsList({
  initialChats,
}: {
  initialChats: QuickChatItem[];
}) {
  // ── State & Context ────────────────────────────────────────────────
  // `chats` stores the list locally so deletes update without a refetch.
  // `pendingDeleteChat` drives the confirmation dialog (null = closed).
  // `useTabs` integrates this with the global layout's tab bar.
  const [chats, setChats] = useState<QuickChatItem[]>(initialChats);
  const [pendingDeleteChat, setPendingDeleteChat] = useState<QuickChatItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const router = useRouter();
  const { openTab, closeTab } = useTabs();

  // ── Event Handlers ─────────────────────────────────────────────────
  // The row's <Link> does the navigation; this just registers the workspace
  // tab. Modifier clicks (Cmd/Ctrl/Shift) open a new browser tab instead, so
  // they shouldn't add an app tab.
  const handleOpenChat = (e: React.MouseEvent, chat: QuickChatItem) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    openTab({
      id: `/c/${chat.id}`,
      title: chat.title,
      href: `/c/${chat.id}`,
    });
  };

  const requestDelete = (e: React.MouseEvent, chat: QuickChatItem) => {
    // Don't let the click reach the row's link, which would open the chat.
    e.preventDefault();
    e.stopPropagation();
    setDeleteError(null);
    setPendingDeleteChat(chat);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteChat || isDeleting) return;
    const chatId = pendingDeleteChat.id;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/conversations/${chatId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      closeTab(`/c/${chatId}`);
      // Tell the SideNav Quick Chats accordion to re-fetch
      window.dispatchEvent(new CustomEvent('conversations-changed'));
      setPendingDeleteChat(null);
    } catch (err) {
      console.error('Failed to delete chat:', err);
      setDeleteError('Failed to delete chat. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  // ── JSX Return ─────────────────────────────────────────────────────
  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-8 lg:px-14">
      <div className="mx-auto w-full max-w-4xl">
        {/* Top Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Chats
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              History of direct quick chats started from your Home Screen
            </p>
          </div>

          <button
            onClick={() => router.push('/')}
            className="flex h-9 items-center gap-2 rounded-[8px] bg-foreground px-4 text-xs font-semibold text-background shadow-xs transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            New Chat
          </button>
        </div>

        {/* Chats List */}
        {chats.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-border/80 py-24 text-center">
            <MessageSquare className="h-8 w-8 text-muted-foreground/50 mb-2" />
            <h3 className="text-base font-semibold text-foreground">No quick chats yet</h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm">
              Type any thought or prompt into the composer on the Home Screen to start a chat.
            </p>
            <button
              onClick={() => router.push('/')}
              className="mt-4 flex h-8 items-center gap-1.5 rounded-[8px] bg-foreground px-3.5 text-xs font-semibold text-background"
            >
              <Plus className="h-3.5 w-3.5" />
              Start a Chat
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {chats.map((chat) => (
              <div
                key={chat.id}
                className="group relative flex items-center justify-between rounded-[12px] border border-border/70 bg-card px-4 py-3.5 text-sm shadow-2xs transition-all hover:border-border hover:bg-muted/20 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/50"
              >
                <div className="flex items-center gap-3 truncate">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-muted text-muted-foreground group-hover:text-foreground">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div className="truncate">
                    <h4 className="font-semibold text-foreground text-xs truncate">
                      {/* Stretched link: its ::after layer covers the whole row, so the
                          row is clickable and keyboard-focusable as one real link. */}
                      <Link
                        href={`/c/${chat.id}`}
                        onClick={(e) => handleOpenChat(e, chat)}
                        className="after:absolute after:inset-0 after:rounded-[12px] after:content-[''] focus-visible:outline-none"
                      >
                        {chat.title}
                      </Link>
                    </h4>
                    <span className="text-[10px] text-muted-foreground">
                      {chat.model}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {new Date(chat.updatedAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => requestDelete(e, chat)}
                    className="relative z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 rounded-[8px] p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    title="Delete Chat"
                    aria-label={`Delete ${chat.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingDeleteChat !== null}
        title="Delete chat?"
        description={
          <>
            This will permanently delete{' '}
            <span className="font-medium text-[#111827]">
              &ldquo;{pendingDeleteChat?.title}&rdquo;
            </span>{' '}
            and all of its messages.
          </>
        }
        isBusy={isDeleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteChat(null)}
      />
    </div>
  );
}
