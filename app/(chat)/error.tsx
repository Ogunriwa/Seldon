'use client';

export default function ChatError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-[24px] py-[48px]">
      <div className="flex flex-col items-center gap-[12px] text-center max-w-[420px] w-full">
        <h2 className="text-[18px] font-semibold text-[#111827] leading-[1.3]">
          Something went wrong
        </h2>
        <p className="text-[14px] text-[#4b5563] leading-[1.5]">
          {error.message || 'An unexpected error occurred while loading this workspace.'}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-[8px] rounded-[8px] bg-[#111827] px-[16px] py-[10px] text-[14px] font-medium text-white hover:bg-[#1f2937] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
