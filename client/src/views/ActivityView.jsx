import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Gauge,
  Trash2,
  Wrench
} from 'lucide-react';

export function ActivityView({
  activities = [],
  toolCalls = [],
  calibration = null,
  memories = [],
  onDeleteMemory,
  onClearMemories
}) {
  const [toolsExpanded, setToolsExpanded] = useState(false);

  const showCalibration = Boolean(calibration && calibration.sampleSize > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-4xl sm:text-5xl tracking-[0.02em] uppercase text-[#F5EFE6]">
          Activity &amp; Memory
        </h1>
        <p className="text-xs sm:text-sm text-[#B6ACA0]">
          Audit trail of approved actions and saved AI memory items — delete or
          clear any entry anytime.
        </p>
      </div>

      {/* Calibration Strip (hidden until tracked tasks exist) */}
      {showCalibration && (
        <section className="pn-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
              <Gauge className="h-4 w-4 text-[#D9822B]" />
              <span>Time &amp; Snooze Calibration</span>
            </h2>
            <span className="font-mono text-xs text-[#D9822B]">
              Multiplier: {calibration.timeMultiplier}x
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
            <div className="pn-panel p-3">
              <p className="text-[11px] text-[#877D71]">Tracked Tasks</p>
              <p className="font-mono text-lg font-bold text-[#F5EFE6]">
                {calibration.sampleSize}
              </p>
            </div>
            <div className="pn-panel p-3">
              <p className="text-[11px] text-[#877D71]">Estimated</p>
              <p className="font-mono text-lg font-bold text-[#DFD7CA]">
                {calibration.totalEstimatedMinutes}m
              </p>
            </div>
            <div className="pn-panel p-3">
              <p className="text-[11px] text-[#877D71]">Actual Focus</p>
              <p className="font-mono text-lg font-bold text-[#D9822B]">
                {calibration.totalActualMinutes}m
              </p>
            </div>
            <div className="pn-panel p-3">
              <p className="text-[11px] text-[#877D71]">Snoozes</p>
              <p className="font-mono text-lg font-bold text-[#E8846B]">
                {calibration.totalSnoozes}
              </p>
            </div>
          </div>
          <p className="text-xs text-[#B6ACA0]">{calibration.guidanceText}</p>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Execution History */}
        <section className="lg:col-span-7 pn-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#D9822B]" />
              <span>Execution Feed</span>
            </h2>
            {activities.length > 0 && (
              <span className="font-mono text-[11px] text-[#877D71]">
                {activities.length} EVENTS
              </span>
            )}
          </div>

          {activities.length === 0 ? (
            <div className="rounded-sm border border-[#F5EFE6]/12 p-8 text-center text-xs text-[#877D71]">
              Complete a task, finish a focus sprint, or approve a plan to log
              history here.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
              {activities.map((item) => (
                <div
                  key={item.id}
                  className="pn-panel px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2 className="h-4 w-4 text-[#8FA876] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F5EFE6]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase text-[#877D71]">
                        {item.action_type}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#877D71]">
                    {new Date(item.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AI Memory Vault */}
        <section className="lg:col-span-5 pn-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
              <Brain className="h-4 w-4 text-[#D9822B]" />
              <span>AI Memory</span>
            </h2>
            {memories.length > 0 && onClearMemories && (
              <button
                type="button"
                onClick={onClearMemories}
                className="text-[11px] font-medium text-[#E8846B] hover:underline"
              >
                Delete All
              </button>
            )}
          </div>

          {memories.length === 0 ? (
            <div className="rounded-sm border border-[#F5EFE6]/12 p-8 text-center text-xs text-[#877D71]">
              No saved preferences or context yet. Useful patterns appear here
              for review or deletion.
            </div>
          ) : (
            <div className="space-y-2.5">
              {memories.map((mem) => (
                <div
                  key={mem.id}
                  className="pn-panel p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] uppercase text-[#D9822B]">
                      {mem.category} • {mem.key}
                    </span>
                    <p className="mt-1 text-xs text-[#DFD7CA]">{mem.value}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(mem.id)}
                    title="Delete memory"
                    aria-label={`Delete memory ${mem.key}`}
                    className="p-1.5 rounded-sm text-[#877D71] hover:text-[#E8846B] transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Collapsed Agent Tool-Call Audit Log */}
      <section className="pn-surface">
        <button
          type="button"
          onClick={() => setToolsExpanded((v) => !v)}
          aria-expanded={toolsExpanded}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#1A1714] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B]"
        >
          <span className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#D9822B]" />
            <span>Agent Tool-Call Log</span>
            <span className="font-mono text-[11px] font-normal text-[#877D71]">
              ({toolCalls.length})
            </span>
          </span>
          {toolsExpanded ? (
            <ChevronDown className="h-4 w-4 text-[#B6ACA0]" />
          ) : (
            <ChevronRight className="h-4 w-4 text-[#B6ACA0]" />
          )}
        </button>

        {toolsExpanded && (
          <div className="px-5 pb-5 pt-2 border-t border-[#F5EFE6]/10">
            {toolCalls.length === 0 ? (
              <p className="text-xs text-[#877D71] py-4">
                No tool executions recorded yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                {toolCalls.map((tc) => {
                  const ok = tc.status === 'executed';
                  return (
                    <div key={tc.id} className="pn-panel p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-sm bg-[#231F1B] text-[#DFD7CA] border border-[#F5EFE6]/15">
                          {tc.tool_name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase ${
                            ok ? 'text-[#8FA876]' : 'text-[#E8846B]'
                          }`}
                        >
                          {ok ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {tc.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#F5EFE6]">
                        {tc.result?.summary || tc.error_message || 'Executed'}
                      </p>
                      <p className="font-mono text-[10px] text-[#877D71] truncate">
                        Args: {JSON.stringify(tc.arguments)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
