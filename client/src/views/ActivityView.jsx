import { Activity, Brain, Trash2, CheckCircle2, Wrench, AlertCircle, Gauge } from 'lucide-react';

export function ActivityView({
  activities = [],
  toolCalls = [],
  calibration = null,
  memories = [],
  onDeleteMemory,
  onClearMemories
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Activity &amp; AI Memory
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Every action your agent executed, estimation calibration, and everything
          it remembers—under your full control.
        </p>
      </div>

      {calibration && (
        <section className="card-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Gauge className="h-4 w-4 text-blue-cyber" />
              Time &amp; Snooze Calibration
            </h2>
            <span className="font-mono text-xs text-lime-neon">
              Multiplier: {calibration.timeMultiplier}x
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
            <div className="card-panel p-3">
              <p className="text-[11px] text-slate-400">Tracked Tasks</p>
              <p className="font-mono text-lg font-bold text-white">
                {calibration.sampleSize}
              </p>
            </div>
            <div className="card-panel p-3">
              <p className="text-[11px] text-slate-400">Estimated</p>
              <p className="font-mono text-lg font-bold text-slate-200">
                {calibration.totalEstimatedMinutes}m
              </p>
            </div>
            <div className="card-panel p-3">
              <p className="text-[11px] text-slate-400">Actual Focus</p>
              <p className="font-mono text-lg font-bold text-blue-cyber">
                {calibration.totalActualMinutes}m
              </p>
            </div>
            <div className="card-panel p-3">
              <p className="text-[11px] text-slate-400">Total Snoozes</p>
              <p className="font-mono text-lg font-bold text-pink-pulse">
                {calibration.totalSnoozes}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-400">{calibration.guidanceText}</p>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Execution History */}
        <section className="lg:col-span-7 card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-lime-neon" />
              Execution Feed
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              {activities.length} EVENTS
            </span>
          </div>

          {activities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
              Complete a task, run a focus sprint, or approve an agent plan to
              see your execution log.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
              {activities.map((item) => (
                <div
                  key={item.id}
                  className="card-panel px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2 className="h-4 w-4 text-lime-neon mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase text-purple-glow">
                        {item.action_type}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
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
        <section className="lg:col-span-5 card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Brain className="h-4 w-4 text-blue-cyber" />
              AI Memory Vault
            </h2>
            {memories.length > 0 && onClearMemories && (
              <button
                onClick={onClearMemories}
                className="text-[11px] font-semibold text-pink-pulse hover:underline"
              >
                Wipe All
              </button>
            )}
          </div>

          {memories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
              No saved preferences or context yet. As you work with the agent,
              useful context (like study style or schedule preferences) appears
              here for review or deletion.
            </div>
          ) : (
            <div className="space-y-2.5">
              {memories.map((mem) => (
                <div
                  key={mem.id}
                  className="card-panel p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] uppercase text-blue-cyber">
                      {mem.category} • {mem.key}
                    </span>
                    <p className="mt-1 text-xs text-slate-200">{mem.value}</p>
                  </div>
                  <button
                    onClick={() => onDeleteMemory(mem.id)}
                    title="Delete memory"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-pink-pulse hover:bg-white/5 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Tool Calls Audit Log */}
      <section className="card-surface p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Wrench className="h-4 w-4 text-purple-glow" />
            Agent Tool-Call Log
          </h2>
          <span className="font-mono text-[11px] text-slate-400">
            {toolCalls.length} CALLS
          </span>
        </div>

        {toolCalls.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
            No tool executions yet. Approve an AI plan to inspect every{' '}
            <code className="text-slate-200">create_task</code>,{' '}
            <code className="text-slate-200">update_task</code>,{' '}
            <code className="text-slate-200">generate_draft</code>, and{' '}
            <code className="text-slate-200">start_focus</code> call here.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto pr-1">
            {toolCalls.map((tc) => {
              const ok = tc.status === 'executed';
              return (
                <div
                  key={tc.id}
                  className="card-panel p-3.5 space-y-1.5 border border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-purple-electric/20 text-purple-glow border border-purple-electric/35">
                      {tc.tool_name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-[10px] uppercase ${
                        ok ? 'text-lime-neon' : 'text-pink-pulse'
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
                  <p className="text-xs text-slate-200">
                    {tc.result?.summary || tc.error_message || 'Executed'}
                  </p>
                  <p className="font-mono text-[10px] text-slate-500 truncate">
                    Args: {JSON.stringify(tc.arguments)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
