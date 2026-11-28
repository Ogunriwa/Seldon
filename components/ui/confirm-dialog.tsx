'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

/**
 * Shared confirmation modal for destructive actions (CS-8).
 *
 * Controlled: the parent owns `open`, `isBusy`, and `error`. While `isBusy`
 * is true, Escape / backdrop / Cancel cannot close the dialog, so the user
 * always sees the outcome of an in-flight request. On failure the parent sets
 * `error` and the dialog stays open, letting the user retry or cancel.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  busyLabel = 'Deleting…',
  isBusy = false,
  error = null,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  busyLabel?: string;
  isBusy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isBusy) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-[400px] rounded-[16px] p-[24px]">
        <DialogHeader className="flex flex-col gap-[8px] text-left">
          <DialogTitle className="text-[18px] font-semibold text-[#111827]">
            {title}
          </DialogTitle>
          <DialogDescription className="text-[14px] leading-[1.5] text-[#4b5563] [overflow-wrap:anywhere]">
            {description}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="mt-[12px] text-[13px] font-medium text-[#dc2626]">
            {error}
          </p>
        )}
        <div className="mt-[20px] flex items-center justify-end gap-[8px]">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="rounded-[8px] border border-[#e5e7eb] px-[16px] py-[8px] text-[13px] font-medium text-[#374151] hover:bg-[#f3f4f6] transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onConfirm}
            className="rounded-[8px] bg-[#dc2626] px-[16px] py-[8px] text-[13px] font-medium text-white hover:bg-[#b91c1c] active:scale-95 transition-all cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {isBusy ? busyLabel : confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
