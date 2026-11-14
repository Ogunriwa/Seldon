'use client';

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

export type ComingSoonFeature =
  | 'Agents'
  | 'Playground'
  | 'Artifacts'
  | 'Settings';

const FEATURE_DESCRIPTIONS: Record<ComingSoonFeature, string> = {
  Agents: 'Custom multi-step agents and workflow orchestration are planned for a future release.',
  Playground: 'Side-by-side model comparison and parameter tuning are planned for a future release.',
  Artifacts: 'Dedicated artifact browsing and versioned outputs are planned for a future release.',
  Settings: 'Workspace preferences and local model configuration are planned for a future release.',
};

export function ComingSoonDialog({
  feature,
  onClose,
}: {
  feature: ComingSoonFeature | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={feature !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-sm rounded-[16px] p-[24px] text-center">
        <DialogHeader className="flex flex-col items-center gap-[8px]">
          <div className="flex h-[48px] w-[48px] items-center justify-center rounded-full bg-gradient-to-r from-[rgba(238,96,85,0.15)] to-[rgba(87,196,229,0.18)] text-[#111827]">
            <span className="text-[20px]">✨</span>
          </div>
          <DialogTitle className="text-[18px] font-semibold text-[#111827] text-center">
            {feature ? `${feature} coming soon` : ''}
          </DialogTitle>
          <DialogDescription className="text-[14px] text-[#4b5563] text-center leading-[1.5]">
            {feature ? FEATURE_DESCRIPTIONS[feature] : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-[16px] flex justify-center">
          <button
            type="button"
            onClick={onClose}
            className="px-[20px] py-[8px] rounded-[8px] bg-[#111827] text-white hover:opacity-90 active:scale-95 transition-all text-[13px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            Close
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
