import Link from 'next/link';

export default function ChatNotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-[24px] py-[48px]">
      <div className="flex flex-col items-center gap-[12px] text-center max-w-[420px] w-full">
        <h2 className="text-[18px] font-semibold text-[#111827] leading-[1.3]">
          Workspace not found
        </h2>
        <p className="text-[14px] text-[#4b5563] leading-[1.5]">
          The conversation or project you are looking for doesn&apos;t exist or may have been deleted.
        </p>
        <Link
          href="/"
          className="mt-[8px] rounded-[8px] bg-[#111827] px-[16px] py-[10px] text-[14px] font-medium text-white hover:bg-[#1f2937] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Return Home
        </Link>
      </div>
    </div>
  );
}
