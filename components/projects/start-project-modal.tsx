'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { InlineError } from '@/components/ui/inline-error';
import { useTabs } from '@/lib/tabs-context';
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_LABEL, formatMegabytes } from '@/lib/upload-limits';
import { DOCUMENT_ACCEPT, isDocumentFile } from '@/lib/file-types';

export function StartProjectModal({
  isOpen,
  onClose,
  onProjectCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onProjectCreated?: (project: any) => void;
}) {
  // ── State & Refs ──────────────────────────────────────────
  // Local state for project metadata, file attachments, and submission status.
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Set once POST /api/projects succeeds. If a file upload then fails, a
  // retry skips project creation (so no duplicate project is made) and only
  // re-uploads the files still left in `files`.
  const [createdProject, setCreatedProject] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // ── Hooks ──────────────────────────────────────────
  const router = useRouter();
  const { openTab } = useTabs();

  const resetForm = () => {
    setName('');
    setDescription('');
    setInstructions('');
    setFiles([]);
    setSubmitError(null);
    setCreatedProject(null);
  };

  /*
   * Project Creation Flow:
   * 1. Validates project name.
   * 2. POST to /api/projects (skipped on retry if the project already exists).
   * 3. Upload each attached file to /api/projects/[id]/libraries, dropping
   *    each one from `files` as it succeeds.
   * 4. Open the new project in a new workspace tab and navigate to it.
   */
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError(null);

    let project = createdProject;
    try {
      if (!project) {
        // → POST /api/projects — handled by app/api/projects/route.ts
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            description: description.trim(),
            emoji: '📓',
            instructions: instructions.trim(),
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.id) {
          throw new Error(data.error || `Failed to create project (HTTP ${res.status})`);
        }
        project = data;
        setCreatedProject(data);
      }

      // Upload attached files one at a time; remove each from the pending
      // list on success so a retry never re-uploads a file that already landed.
      for (const f of files) {
        const formData = new FormData();
        formData.append('file', f);
        formData.append('type', 'reference');
        // → POST /api/projects/[id]/libraries — handled by app/api/projects/[id]/libraries/route.ts
        const uploadRes = await fetch(`/api/projects/${project.id}/libraries`, {
          method: 'POST',
          body: formData,
        });
        if (!uploadRes.ok) {
          const errData = await uploadRes.json().catch(() => ({}));
          const reason = errData.error || `HTTP ${uploadRes.status}`;
          throw new Error(
            `Project created, but "${f.name}" failed to upload: ${reason}. Retry, or close to continue without it.`
          );
        }
        setFiles((prev) => prev.filter((pending) => pending !== f));
      }

      const data = project;
      onClose();
      resetForm();

      if (onProjectCreated) {
        onProjectCreated(data);
      }

      openTab({
        id: `/projects/${data.id}`,
        title: data.name,
        href: `/projects/${data.id}`,
      });
      router.push(`/projects/${data.id}`);
    } catch (err) {
      console.error('Failed to create project:', err);
      setSubmitError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── File Selection ──────────────────────────────────────────
  // Keeps readable files within the size limit and reports the rest, so a
  // bad file is caught before a project is ever created.
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const selected = Array.from(e.target.files);
    const unsupported = selected.filter((f) => !isDocumentFile(f.name, f.type));
    const supported = selected.filter((f) => isDocumentFile(f.name, f.type));
    const accepted = supported.filter((f) => f.size <= MAX_FILE_SIZE_BYTES);
    const rejected = supported.filter((f) => f.size > MAX_FILE_SIZE_BYTES);

    const errors: string[] = [];
    if (unsupported.length > 0) {
      errors.push(
        `${unsupported.map((f) => `"${f.name}"`).join(', ')} ${
          unsupported.length > 1 ? 'are not supported file types' : 'is not a supported file type'
        }. Upload a PDF, text, or code file.`
      );
    }
    if (rejected.length > 0) {
      errors.push(
        `${rejected
          .map((f) => `"${f.name}" (${formatMegabytes(f.size)})`)
          .join(', ')} ${rejected.length > 1 ? 'exceed' : 'exceeds'} the ${MAX_FILE_SIZE_LABEL} limit and ${
          rejected.length > 1 ? 'were' : 'was'
        } not added.`
      );
    }

    setFiles(accepted);
    setSubmitError(errors.length > 0 ? errors.join(' ') : null);
    // Clear the input so re-picking the same file fires onChange again
    e.target.value = '';
  };

  // Closing after a partial success (project created, an upload failed):
  // the project exists, so tell the parent and reset for next time.
  const handleClose = () => {
    if (isSubmitting) return;
    if (createdProject) {
      onProjectCreated?.(createdProject);
      resetForm();
    }
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-xl rounded-[16px] p-6 sm:p-8">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-xl font-bold tracking-tight">
            Start a project
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex flex-col gap-5">
          {/* Project Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Machine Learning"
              className="h-11 w-full rounded-[12px] border border-border/80 bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring"
            />
          </div>

          {/* Project Description */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of what this project accomplishes..."
              className="w-full resize-none rounded-[12px] border border-border/80 bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring"
            />
          </div>

          {/* Instructions */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Instructions
            </label>
            <textarea
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Project-level rules inherited by every thread in this project..."
              className="w-full resize-none rounded-[12px] border border-border/80 bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring"
            />
          </div>

          {/* Add Files */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Add Files
            </label>
            <input
              type="file"
              multiple
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept={DOCUMENT_ACCEPT}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-border/80 bg-background text-xs font-semibold tracking-wider text-muted-foreground uppercase transition-colors hover:border-border hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Plus className="h-3.5 w-3.5" />
              {files.length > 0
                ? `${files.length} file${files.length > 1 ? 's' : ''} selected`
                : 'Attach files here'}
            </button>
            <p className="text-[12px] text-muted-foreground">
              Up to {MAX_FILE_SIZE_LABEL} per file
            </p>
          </div>

          {submitError && (
            <InlineError
              message={submitError}
              onDismiss={() => setSubmitError(null)}
            />
          )}

          {/* Submit Action (Figma Node 722:2316) */}
          <div className="mt-2 flex justify-end">
            <button
              type="submit"
              disabled={!name.trim() || isSubmitting}
              className="inline-flex items-center justify-center gap-[8px] rounded-[8px] bg-[#111827] dark:bg-neutral-100 px-[16px] py-[10px] text-[14px] font-medium text-white dark:text-neutral-900 transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 cursor-pointer select-none shadow-xs"
            >
              <Plus className="h-4 w-4 stroke-[2]" />
              {isSubmitting
                ? createdProject ? 'Uploading...' : 'Creating...'
                : createdProject ? 'Retry Upload' : 'Create Project'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
