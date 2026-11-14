'use client';

import React, { useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { InlineError } from '@/components/ui/inline-error';

export function InstructionsTab({
  projectId,
  initialInstructions,
  onSaveSuccess,
}: {
  projectId: string;
  initialInstructions: string;
  onSaveSuccess?: (instructions: string) => void;
}) {
  // ── State ──────────────────────────────────────────
  const [instructions, setInstructions] = useState(initialInstructions);
  const [draft, setDraft] = useState(initialInstructions);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Fetch fresh data on mount to ensure we don't show stale initialInstructions
  useEffect(() => {
    fetch(`/api/projects/${projectId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.project?.instructions !== undefined) {
          setInstructions(data.project.instructions);
          setDraft(data.project.instructions);
        }
      })
      .catch((err) => console.error('Failed to refresh instructions:', err));
  }, [projectId]);

  /*
   * Instructions Update:
   * Saves the global instructions text to the project.
   * → PATCH /api/projects/[id] — handled by app/api/projects/[id]/route.ts
   */
  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instructions: draft }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Failed to save instructions (HTTP ${res.status})`);
      }
      setInstructions(draft);
      setIsEditing(false);
      if (onSaveSuccess) onSaveSuccess(draft);
    } catch (err) {
      console.error('Failed to save instructions:', err);
      setSaveError(err instanceof Error ? err.message : 'Failed to save instructions.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = () => {
    setSaveError(null);
    setDraft(instructions);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setSaveError(null);
    setDraft(instructions);
    setIsEditing(false);
  };

  // ── Shared inner content for the text box ──────────
  const textBoxContent = (
    <div className="flex items-start overflow-auto px-[20px] py-[10px] rounded-[20px] w-full flex-1 min-h-0">
      {isEditing ? (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Add detailed instructions for how Seldon helps you with this project\n\ne.g.\nRole\nYou are a hands-on machine learning tutor...\n\nLearner Profile\nPrefers building over watching/reading...`}
          className="flex-1 min-w-0 font-medium leading-normal text-[12px] text-[#111827] placeholder:text-[#6b7280] bg-transparent outline-none resize-none w-full h-full whitespace-pre-wrap"
        />
      ) : (
        <div className="flex-1 min-w-0 font-medium leading-normal text-[12px] text-[#111827] whitespace-pre-wrap">
          {instructions || (
            <span className="text-[#6b7280] italic">
              No instructions set. Click Edit to add project instructions.
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-[17px] flex flex-col items-start relative size-full">
      {/* Header — compact 16px Medium at 768px (Figma 859:3620 / 859:3491), 20px Bold + subtitle on Desktop */}
      <div className="bg-white dark:bg-neutral-900 flex items-center justify-between pb-[10px] xl:pb-[20px] pt-[40px] px-[20px] xl:px-[24px] w-full shrink-0 rounded-t-[17px]">
        <div className="flex flex-col gap-[6px] items-start shrink-0">
          <p className="font-medium xl:font-bold text-[#111827] text-[16px] xl:text-[20px] m-0">
            Project Instructions
          </p>
          <p className="hidden xl:block font-normal text-[#4b5563] text-[14px] m-0">
            Define how Seldon assists you across all threads in this project
          </p>
        </div>
      </div>

      {/* Instructions Content Area */}
      <div className="flex flex-col items-start px-[20px] xl:px-[24px] pb-[40px] w-full flex-1 min-h-0">
        <div className="flex flex-col gap-[10px] items-start w-full flex-1 min-h-0">
          {saveError && (
            <InlineError
              message={saveError}
              onDismiss={() => setSaveError(null)}
              className="w-full"
            />
          )}

          {/* Text Box — gradient border when editing, plain border when viewing */}
          {isEditing ? (
            <div className="rounded-[16px] p-[0.75px] bg-gradient-to-br from-[#EE6055] to-[#57C4E5] w-full flex-1 min-h-0 flex flex-col">
              <div className="bg-white dark:bg-neutral-900 rounded-[15.25px] flex flex-col items-start overflow-clip py-[10px] w-full flex-1 min-h-0">
                {textBoxContent}
              </div>
            </div>
          ) : (
            <div className="border border-solid border-[#e5e7eb] rounded-[16px] flex flex-col items-start overflow-clip py-[10px] w-full flex-1 min-h-0">
              {textBoxContent}
            </div>
          )}
        </div>
      </div>

      {/* Action Buttons Area */}
      <div className="flex gap-[10px] h-[85px] items-end justify-end overflow-clip pr-[20px] py-[10px] w-full shrink-0">
        {isEditing ? (
          <>
            {/* Cancel Button */}
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSaving}
              className="bg-white border border-[#e5e7eb] flex items-center justify-center overflow-clip px-[24px] py-[12px] rounded-[8px] shrink-0 hover:bg-neutral-50 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <span className="font-semibold leading-normal text-[16px] text-[#111827] whitespace-nowrap">
                Cancel
              </span>
            </button>

            {/* Save Button */}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="bg-[#111827] flex items-center justify-center overflow-clip px-[24px] py-[12px] rounded-[8px] shrink-0 hover:opacity-90 transition-opacity disabled:opacity-50 min-w-[90px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <span className="font-semibold leading-normal text-[16px] text-white whitespace-nowrap">
                  Save
                </span>
              )}
            </button>
          </>
        ) : (
          /* Edit Button */
          <button
            type="button"
            onClick={handleEdit}
            className="bg-[#111827] flex items-center justify-center overflow-clip px-[24px] py-[12px] rounded-[8px] shrink-0 hover:opacity-90 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="font-semibold leading-normal text-[16px] text-white whitespace-nowrap">
              Edit
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
