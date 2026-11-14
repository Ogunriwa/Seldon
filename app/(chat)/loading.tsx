export default function ChatLoading() {
  return (
    <div className="flex flex-1 flex-col gap-[24px] px-[24px] py-[40px] max-w-[960px] w-full mx-auto">
      <div className="flex flex-col gap-[10px]">
        <div className="h-[28px] w-[220px] rounded-[8px] bg-[#f3f4f6] animate-pulse" />
        <div className="h-[16px] w-[360px] max-w-full rounded-[6px] bg-[#f3f4f6] animate-pulse" />
      </div>
      <div className="flex flex-col gap-[12px] mt-[8px]">
        <div className="h-[72px] w-full rounded-[12px] bg-[#f3f4f6] animate-pulse" />
        <div className="h-[72px] w-full rounded-[12px] bg-[#f3f4f6] animate-pulse" />
        <div className="h-[72px] w-full rounded-[12px] bg-[#f3f4f6] animate-pulse" />
      </div>
    </div>
  );
}
