export function BrandMark({ compact = false }) {
  return (
    <div className="flex flex-col leading-none select-none">
      <div className="font-sans text-lg font-normal tracking-tight">
        <span className="text-[#C8BEB2]">Procrasti</span>
        <span className="font-bold tracking-wide text-[#F5EFE6]">NATION</span>
      </div>
      {!compact && (
        <span className="mt-1 text-[11px] font-normal tracking-wide text-[#877D71]">
          Stop scrolling. Start doing.
        </span>
      )}
    </div>
  );
}
