'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import type { UIMessage } from 'ai';
import { useEffect, useRef, useState, useCallback, useMemo, memo } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Markdown } from '@/components/markdown';
import { StagedFiles, AttachmentBadges, type AttachmentInfo } from '@/components/file-chips';
import { InlineError } from '@/components/ui/inline-error';
import { ChevronDown, Paperclip, Plus, ArrowUp, ArrowDown, Sparkles, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import { composerAccept } from '@/lib/file-types';
import { useOllamaModels } from '@/components/composer/use-ollama-models';
import { useComposerFiles } from '@/components/composer/use-composer-files';

type ChatProps = {
  id: string;
  initialMessages?: UIMessage[];
  initialModel?: string;
  projectId?: string | null;
  projectName?: string | null;
  initialAttachments?: Record<string, AttachmentInfo[]>;
};


export function Chat({ id, initialMessages, initialModel, projectId, projectName, initialAttachments }: ChatProps) {
  // ── State & Refs ────────────────────────────────────────────────
  // Installed models + vision support, and staged attachments (shared with the
  // Home page and project Threads tab). The conversation's model is preferred.
  const {
    models,
    selectedModel: model,
    setSelectedModel: setModel,
    loadingModels,
    modelsError,
    fetchModels,
    visionSupported,
  } = useOllamaModels(initialModel ?? '');
  const { stagedFiles, setStagedFiles, uploadError, setUploadError, handleFileSelect, removeStagedFile } =
    useComposerFiles(visionSupported);
  const [input, setInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [messageAttachments, setMessageAttachments] = useState<Record<string, AttachmentInfo[]>>(
    initialAttachments ?? {},
  );
  
  // Track pending attachment IDs that need to be linked to a message
  const pendingAttachmentIds = useRef<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 300)}px`;
    }
  }, [input]);

  const modelRef = useRef(model);
  modelRef.current = model;
  
  /*
   * ── useChat Integration ────────────────────────────────────────
   * Uses ai-sdk's useChat to handle real-time streaming of messages.
   * → POST /api/chat
   */
  const transport = useMemo(() => new DefaultChatTransport({
    api: '/api/chat',
    body: () => ({
      model: modelRef.current,
      conversationId: id,
      pendingAttachmentIds: pendingAttachmentIds.current,
    }),
  }), [id]); // `id` never changes while mounted (the page renders <Chat key={id}>)

  const { messages, sendMessage, status, stop, error } = useChat({
    id,
    messages: initialMessages,
    transport,
  });

  const hasDispatchedPendingRef = useRef(false);
  useEffect(() => {
    if (!id || hasDispatchedPendingRef.current) return;
    const promptKey = `pending_prompt_${id}`;
    const attachmentsKey = `pending_attachments_${id}`;
    
    const pending = sessionStorage.getItem(promptKey);
    const pendingAttachments = sessionStorage.getItem(attachmentsKey);
    
    if (pending || pendingAttachments) {
      hasDispatchedPendingRef.current = true;
      if (pending) sessionStorage.removeItem(promptKey);
      if (pendingAttachments) {
        sessionStorage.removeItem(attachmentsKey);
        try {
          pendingAttachmentIds.current = JSON.parse(pendingAttachments);
        } catch (e) {
          console.error('Failed to parse pending attachments', e);
        }
      }
      sendMessage({ text: pending || '(see attached files)' });
    }
  }, [id, sendMessage]);

  /*
   * ── Hybrid Background Title Generation (Option C) ──────────────
   * After the first exchange completes (status transitions from streaming -> ready),
   * requests a concise 3–6 word title from the local model in the background.
   */
  const titleGeneratedForRef = useRef<string | null>(
    initialMessages && initialMessages.length >= 2 ? id : null,
  );
  const prevStatusRef = useRef(status);

  useEffect(() => {
    const wasBusy =
      prevStatusRef.current === 'streaming' || prevStatusRef.current === 'submitted';
    prevStatusRef.current = status;

    const activeConvId = id;
    if (
      wasBusy &&
      status === 'ready' &&
      activeConvId &&
      titleGeneratedForRef.current !== activeConvId &&
      messages.length >= 2
    ) {
      const firstUser = messages.find((m) => m.role === 'user');
      const firstAssistant = messages.find((m) => m.role === 'assistant');
      const userText = firstUser?.parts
        .map((p) => (p.type === 'text' ? p.text : ''))
        .join('')
        .trim();
      const assistantText = firstAssistant?.parts
        .map((p) => (p.type === 'text' ? p.text : ''))
        .join('')
        .trim();

      if (userText && assistantText) {
        titleGeneratedForRef.current = activeConvId;
        fetch(`/api/conversations/${activeConvId}/title`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userText,
            assistantText,
            model: modelRef.current,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { ok?: boolean; title?: string } | null) => {
            if (data?.ok && data.title) {
              window.dispatchEvent(
                new CustomEvent('conversation-title-updated', {
                  detail: { id: activeConvId, title: data.title },
                }),
              );
              window.dispatchEvent(new CustomEvent('conversations-changed'));
            }
          })
          .catch(() => {});
      }
    }
  }, [status, messages]);

  /*
   * ── Intent-Based Auto-Scroll & "Jump to Latest" Pill ───────────
   * Immediately disengages auto-follow on upward wheel, touch drag, or
   * keyboard navigation so programmatic scrolls never fight trackpad momentum.
   * Batches programmatic scrolls to at most once per animation frame (RAF).
   */
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const rafScrollRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);

  const cancelPendingScroll = useCallback(() => {
    if (rafScrollRef.current !== null) {
      cancelAnimationFrame(rafScrollRef.current);
      rafScrollRef.current = null;
    }
  }, []);

  const disengageAutoScroll = useCallback(() => {
    isAtBottomRef.current = false;
    cancelPendingScroll();
    setShowJumpToBottom(true);
  }, [cancelPendingScroll]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.deltaY < 0) {
        disengageAutoScroll();
      }
    },
    [disengageAutoScroll],
  );

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length > 0) {
      touchStartYRef.current = e.touches[0].clientY;
    }
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (touchStartYRef.current === null || e.touches.length === 0) return;
      const deltaY = e.touches[0].clientY - touchStartYRef.current;
      // Finger dragging downward means scrolling upward toward older messages
      if (deltaY > 6) {
        disengageAutoScroll();
      }
    },
    [disengageAutoScroll],
  );

  const handleScrollKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'PageUp' || e.key === 'ArrowUp' || e.key === 'Home') {
        disengageAutoScroll();
      }
    },
    [disengageAutoScroll],
  );

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Tight 24px threshold to re-engage auto-scroll when the user reaches the bottom
    if (distanceFromBottom <= 24) {
      isAtBottomRef.current = true;
      setShowJumpToBottom(false);
    } else if (!isAtBottomRef.current) {
      setShowJumpToBottom(true);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    isAtBottomRef.current = true;
    setShowJumpToBottom(false);
    cancelPendingScroll();
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [cancelPendingScroll]);

  useEffect(() => {
    if (!isAtBottomRef.current) return;
    if (rafScrollRef.current !== null) return;
    rafScrollRef.current = requestAnimationFrame(() => {
      rafScrollRef.current = null;
      if (isAtBottomRef.current && scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, [messages, status]);

  useEffect(() => {
    return () => {
      if (rafScrollRef.current !== null) {
        cancelAnimationFrame(rafScrollRef.current);
      }
    };
  }, []);

  /*
   * ── Message & File Submission ──────────────────────────────────
   * Uploads any staged files, then dispatches the message to useChat.
   * The conversation always exists already: <Chat> is only rendered by
   * /c/[id], and new chats are created by the Home page or Threads tab.
   * -> POST /api/upload (if files are attached)
   */
  const submit = useCallback(async () => {
    const text = input.trim();
    if ((!text && stagedFiles.length === 0) || !model || status !== 'ready' || uploading) return;
    setInput('');
    setUploadError(null);

    // Upload files if any
    let uploadedAttachments: AttachmentInfo[] = [];
    if (stagedFiles.length > 0) {
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('conversationId', id);
        for (const { file } of stagedFiles) {
          formData.append('files', file);
        }
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Failed to upload files (HTTP ${res.status})`);
        uploadedAttachments = data.attachments;
        // Store attachment IDs so the chat API can link them to the message
        pendingAttachmentIds.current = uploadedAttachments.map((a: AttachmentInfo) => a.id);
        setStagedFiles([]);
      } catch (e) {
        console.error('failed to upload files', e);
        // Show the server's reason (e.g. "Upload too large (77.0 MB)…") when there is one
        setUploadError(e instanceof Error && e.message ? e.message : 'Failed to upload files. Please try again.');
        setUploading(false);
        setInput(text);
        return;
      }
      setUploading(false);
    } else {
      pendingAttachmentIds.current = [];
    }

    // Force scroll to bottom on user input
    isAtBottomRef.current = true;
    setShowJumpToBottom(false);

    // Send the message
    sendMessage({ text: text || '(see attached files)' });

    // Optimistically show attachment badges on the next user message
    if (uploadedAttachments.length > 0) {
      // We'll use a temporary key; it gets reconciled when the message appears
      setMessageAttachments((prev) => ({
        ...prev,
        ['__pending__']: uploadedAttachments,
      }));
    }
  }, [input, model, status, uploading, sendMessage, stagedFiles, id]);

  // When messages change, reconcile pending attachments with actual message IDs
  useEffect(() => {
    if (messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg.role === 'user' && pendingAttachmentIds.current.length > 0) {
      setMessageAttachments((prev) => {
        if (!prev['__pending__']) return prev; // bail out if nothing to reconcile
        const newMap = { ...prev };
        newMap[lastMsg.id] = newMap['__pending__'];
        delete newMap['__pending__'];
        pendingAttachmentIds.current = [];
        return newMap;
      });
    }
  }, [messages]);

  const busy = status === 'streaming' || status === 'submitted';
  const isEmpty = messages.length === 0;
  const hasContent = input.trim() || stagedFiles.length > 0;

  const ACCEPTED_TYPES = composerAccept(visionSupported);

  // ── Input & Attachment Components ──────────────────────────────
  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept={ACCEPTED_TYPES}
      onChange={handleFileSelect}
      className="hidden"
    />
  );

  const attachButton = (
    <button
      type="button"
      onClick={() => fileInputRef.current?.click()}
      disabled={!model || stagedFiles.length >= 5}
      aria-label="Attach files"
      className="bg-[#ededed] flex items-center justify-center rounded-full size-[32px] text-[#111827] hover:bg-[#e0e0e0] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      title={visionSupported ? 'Attach files or images' : 'Attach files (this model can’t read images)'}
    >
      <Plus className="size-[14px]" />
    </button>
  );

  const modelPicker = (
    <div className="flex items-center gap-[10px]">
      <div className="relative flex items-center gap-[4px] px-[10px] py-[6px] rounded-full hover:bg-neutral-100 transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-ring/50">
        <Sparkles className="size-[12px] text-[#4b5563]" />
        <select
          value={model}
          onChange={(e) => setModel(e.target.value)}
          disabled={loadingModels || models.length === 0}
          aria-label="Select AI Model"
          className="appearance-none bg-transparent pr-4 text-[12px] font-medium text-[#111827] outline-none cursor-pointer disabled:opacity-50"
        >
          {models.map((m) => (
            <option key={m} value={m} className="text-[#111827]">
              {m}
            </option>
          ))}
          {models.length === 0 && (
            <option value="" className="text-[#111827]">
              {loadingModels ? 'Loading...' : 'No models'}
            </option>
          )}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1 size-[10px] text-[#6b7280]" />
      </div>
      {(modelsError || models.length === 0) && !loadingModels && (
        <button
          type="button"
          onClick={fetchModels}
          className="text-[11px] font-medium text-amber-700 hover:underline cursor-pointer rounded-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Retry
        </button>
      )}
    </div>
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submit();
  };

  const composerContent = (
    <div className="bg-white border border-neutral-200/80 shadow-[0px_4px_16px_rgba(0,0,0,0.03)] flex flex-col gap-[16px] min-h-[124px] items-start p-[16px] rounded-[16px] w-[768px] max-w-full justify-between transition-all mx-auto focus-within:ring-2 focus-within:ring-ring/50">
      <div className="flex flex-col w-full gap-2">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 300)}px`;
          }}
          onKeyDown={onKeyDown}
          placeholder={
            loadingModels
              ? 'Loading models…'
              : modelsError
              ? 'Cannot send message: check Ollama connection'
              : model
              ? 'Write a Message'
              : 'Pick a model first'
          }
          disabled={!model || loadingModels}
          rows={isEmpty ? 3 : 1}
          className="w-full resize-none bg-transparent text-[14px] font-medium text-[#111827] placeholder:text-[#6b7280] outline-none border-0 shadow-none focus-visible:ring-0 p-0 max-h-[300px] overflow-y-auto"
        />
        <StagedFiles files={stagedFiles} onRemove={removeStagedFile} />
        {uploadError && (
          <InlineError message={uploadError} onDismiss={() => setUploadError(null)} />
        )}
      </div>

      <div className="flex items-end justify-between w-full">
        <div className="flex items-center gap-[8px]">
          {attachButton}
          {projectId && (
            <div className="bg-[#ededed] flex h-[32px] items-center px-[10px] py-[6px] rounded-full">
              <span className="text-[12px] font-medium text-[#111827] whitespace-nowrap">
                {projectName || 'Project Workspace'}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-[10px]">
          {modelPicker}
          {busy ? (
            <button
              type="button"
              onClick={() => stop()}
              aria-label="Stop generating"
              className="bg-[#111827] text-white flex items-center justify-center rounded-full size-[34px] hover:opacity-90 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title="Stop generating"
            >
              <Square className="size-[12px]" fill="currentColor" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!hasContent || !model || uploading}
              aria-label="Send Message"
              className="bg-[#111827] text-white flex items-center justify-center rounded-full size-[34px] hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              title="Send Message"
            >
              <ArrowUp className="size-[14px]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  // ── JSX Return (Empty vs Populated Chat) ────────────────────────
  if (isEmpty) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-4">
        {fileInput}
        <div className="w-full max-w-2xl">
          <h1 className="mb-8 text-center text-2xl font-medium text-foreground">
            What can I help with?
          </h1>
          {modelsError && (
            <div className="mb-6 rounded-[12px] border border-amber-500/20 bg-amber-500/5 p-4 text-[14px] text-amber-700">
              <div className="flex items-center gap-2 font-medium mb-1.5">
                <span>⚠️ Ollama Connection Issue</span>
              </div>
              <p className="text-[#4b5563] text-[12px] leading-relaxed">
                {modelsError}
              </p>
              <p className="text-[#4b5563] text-[12px] leading-relaxed mt-1">
                Start Ollama with <code>ollama serve</code> if it isn&apos;t running, or download a model with <code>ollama pull qwen3.5:latest</code> if you don&apos;t have one yet.
              </p>
            </div>
          )}
          <form onSubmit={onSubmit}>
            {composerContent}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {fileInput}
      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onWheel={handleWheel}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onKeyDown={handleScrollKeyDown}
          tabIndex={-1}
          className="h-full overflow-y-auto"
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
            {messages.map((m, i) => (
              <MessageBubble
                key={m.id}
                message={m}
                isThinking={busy && i === messages.length - 1 && m.role === 'assistant'}
                attachments={messageAttachments[m.id]}
                isProjectThread={!!projectId}
              />
            ))}
            {status === 'submitted' && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className="inline-flex gap-1">
                  <span className="size-1.5 rounded-full bg-muted-foreground/40 animate-bounce [animation-delay:0ms]" />
                  <span className="size-1.5 rounded-full bg-muted-foreground/40 animate-bounce [animation-delay:150ms]" />
                  <span className="size-1.5 rounded-full bg-muted-foreground/40 animate-bounce [animation-delay:300ms]" />
                </span>
                <span>Thinking…</span>
              </div>
            )}
            {error && (
              <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[14px] text-[#dc2626]">
                <p className="font-medium mb-1">Failed to get a response</p>
                <p className="text-[12px] text-[#b91c1c] leading-relaxed">
                  {error.message || 'The model did not return a response. This can happen if the model is too slow, ran out of memory, or is not running.'}
                </p>
                <p className="text-[12px] text-[#4b5563] mt-2">
                  Try sending your message again, or switch to a smaller/faster model.
                </p>
              </div>
            )}
          </div>
        </div>

        {showJumpToBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Jump to latest message"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-[#111827] shadow-md backdrop-blur-xs hover:bg-neutral-50 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <ArrowDown className="size-3.5" />
            <span>Jump to latest</span>
          </button>
        )}
      </div>

      <form className={cn("shrink-0 px-4 py-3", !projectId && "bg-background")} onSubmit={onSubmit}>
        <div className="mx-auto max-w-3xl">
          {modelsError && (
            <div className="mb-2 rounded-[12px] border border-amber-500/20 bg-amber-500/5 p-3 text-[12px] text-amber-700">
              <span className="font-semibold mr-1">⚠️ Connection Issue:</span>
              <span className="text-[#4b5563]">{modelsError}</span>
            </div>
          )}
          {composerContent}
        </div>
      </form>
    </div>
  );
}

type MessageType = ReturnType<typeof useChat>['messages'][number];

const MessageBubble = memo(function MessageBubble({
  message,
  isThinking,
  attachments,
  isProjectThread,
}: {
  message: MessageType;
  isThinking: boolean;
  attachments?: AttachmentInfo[];
  isProjectThread?: boolean;
}) {
  const isUser = message.role === 'user';
  const text = message.parts
    .map((p) => (p.type === 'text' ? p.text : ''))
    .join('');
  const reasoning = message.parts
    .filter((p) => p.type === 'reasoning')
    .map((p) => (p as { type: 'reasoning'; text: string }).text)
    .join('');

  if (isProjectThread) {
    if (isUser) {
      return (
        <div className="flex justify-end w-full mb-2">
          <div className="bg-gradient-to-l from-[rgba(249,241,242,0.51)] to-[#f1f6f9] px-[16px] py-[14px] xl:p-[20px] rounded-[12px] max-w-[75%] xl:max-w-[85%]">
            {attachments && attachments.length > 0 && (
              <div className="mb-3">
                <AttachmentBadges attachments={attachments} />
              </div>
            )}
            <div className="whitespace-pre-wrap text-[16px] font-medium text-black tracking-[0.64px] leading-normal">
              {text}
            </div>
          </div>
        </div>
      );
    } else {
      return (
        <div className="flex justify-start w-full">
          <div className="px-[16px] py-[14px] xl:p-[20px] w-full text-[16px] font-medium text-black dark:text-white tracking-[0.64px] leading-normal">
            {reasoning && <ThinkingBlock text={reasoning} active={isThinking} />}
            <Markdown content={text} className="text-[16px] text-black dark:text-white tracking-[0.64px] font-medium leading-[normal]" />
          </div>
        </div>
      );
    }
  }

  // Fallback / Quick Chat UI
  return (
    <div className={isUser ? 'flex justify-end' : 'flex justify-start'}>
      <div
        className={
          isUser
            ? 'max-w-[75%] xl:max-w-[85%] rounded-[16px] bg-primary px-4 py-2 text-primary-foreground'
            : 'max-w-[85%] rounded-[16px] bg-muted px-4 py-2 text-foreground'
        }
      >
        {isUser && attachments && attachments.length > 0 && (
          <AttachmentBadges attachments={attachments} />
        )}
        {!isUser && reasoning && <ThinkingBlock text={reasoning} active={isThinking} />}
        {isUser ? (
          <div className="whitespace-pre-wrap text-sm">{text}</div>
        ) : (
          <Markdown content={text} />
        )}
      </div>
    </div>
  );
});

function ChipIcon({ animate, className }: { animate?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className={className}
    >
      <style>{`
        @keyframes signal-flow {
          0% { stroke-dashoffset: 8; }
          100% { stroke-dashoffset: 0; }
        }
        .chip-wire { stroke-dasharray: none; }
        .chip-wire-animate {
          stroke-dasharray: 2 2;
          animation: signal-flow 0.6s linear infinite;
        }
      `}</style>
      {/* Chip body */}
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
      {/* Inner die */}
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.5" strokeWidth="1" />
      {/* Top pins */}
      <line x1="10" y1="3" x2="10" y2="7" className={animate ? 'chip-wire-animate' : 'chip-wire'} />
      <line x1="14" y1="3" x2="14" y2="7" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.15s' }} />
      {/* Bottom pins */}
      <line x1="10" y1="17" x2="10" y2="21" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.3s' }} />
      <line x1="14" y1="17" x2="14" y2="21" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.45s' }} />
      {/* Left pins */}
      <line x1="3" y1="10" x2="7" y2="10" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.1s' }} />
      <line x1="3" y1="14" x2="7" y2="14" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.25s' }} />
      {/* Right pins */}
      <line x1="17" y1="10" x2="22" y2="10" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.4s' }} />
      <line x1="17" y1="14" x2="22" y2="14" className={animate ? 'chip-wire-animate' : 'chip-wire'} style={{ animationDelay: '0.55s' }} />
    </svg>
  );
}

function ThinkingBlock({ text, active }: { text: string; active: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-4">
      <button
        type="button"
        className="flex items-center gap-2.5 py-1 text-xs text-muted-foreground/70 hover:text-muted-foreground transition-colors"
        onClick={() => setOpen((o) => !o)}
      >
        <ChipIcon animate={active} className="h-4 w-4" />
        <span className="font-medium">Thinking</span>
        <ChevronDown className={`h-3 w-3 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-2.5 ml-6.5 text-xs leading-relaxed text-muted-foreground/70 whitespace-pre-wrap">
          {text}
        </div>
      )}
    </div>
  );
}
