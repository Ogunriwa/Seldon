'use client';

import React from 'react';
import { X } from 'lucide-react';

export function InlineError({
  message,
  onDismiss,
  className = '',
}: {
  message: string;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex items-center gap-[8px] rounded-[8px] border border-[#fecaca] bg-[#fef2f2] px-[12px] py-[8px] text-[12px] font-medium text-[#dc2626] ${className}`}
    >
      <span className="flex-1 min-w-0 leading-[1.4]">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="ml-auto shrink-0 rounded-[4px] p-[2px] text-[#dc2626] hover:bg-[#fee2e2] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <X className="size-[12px]" />
        </button>
      )}
    </div>
  );
}
