import { Zap } from 'lucide-react';

export function BrandMark({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-electric/20 border border-purple-electric/40 shadow-glow-purple">
        <Zap className="h-4 w-4 text-lime-neon fill-lime-neon" />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-lime-neon" />
      </div>
      <div className="flex flex-col leading-none">
        <div className="font-display text-lg font-bold tracking-tight">
          <span className="text-slate-200">Procrasti</span>
          <span className="ml-0.5 rounded bg-lime-neon px-1.5 py-0.5 text-void font-bold tracking-wider">
            NATION
          </span>
        </div>
        {!compact && (
          <span className="mt-1 text-[11px] font-medium tracking-wide text-slate-400">
            Stop scrolling. Start doing.
          </span>
        )}
      </div>
    </div>
  );
}
