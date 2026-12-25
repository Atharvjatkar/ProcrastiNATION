import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  LifeBuoy,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Timer
} from 'lucide-react';
import { api } from '../api/client.js';

const PRESETS = [2, 15, 25, 50];

export function FocusView({
  tasks,
  selectedTask,
  onSelectTask,
  onToggleSubtask,
  onCompleteFocusSession,
  onApproveRescuePlan,
  onNotify
}) {
  const [minutes, setMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [notes, setNotes] = useState('');

  // "I'm stuck" state
  const [blockerNote, setBlockerNote] = useState('');
  const [stuckLoading, setStuckLoading] = useState(false);
  const [unblockCard, setUnblockCard] = useState(null);

  // Deadline Rescue & Replan state
  const [rescueMinutes, setRescueMinutes] = useState('');
  const [essentialDeliverables, setEssentialDeliverables] = useState('');
  const [rescueLoading, setRescueLoading] = useState(false);
  const [rescueResult, setRescueResult] = useState(null);
  const [applyingRescue, setApplyingRescue] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          onCompleteFocusSession?.({
            task_id: selectedTask?.id || null,
            duration_minutes: minutes,
            notes
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, minutes, selectedTask, notes, onCompleteFocusSession]);

  const choosePreset = (m) => {
    setRunning(false);
    setMinutes(m);
    setSecondsLeft(m * 60);
  };

  const reset = () => {
    setRunning(false);
    setSecondsLeft(minutes * 60);
  };

  const logDoneNow = () => {
    const elapsedMinutes = Math.max(
      1,
      Math.round((minutes * 60 - secondsLeft) / 60) || minutes
    );
    setRunning(false);
    onCompleteFocusSession?.({
      task_id: selectedTask?.id || null,
      duration_minutes: elapsedMinutes,
      notes
    });
    setSecondsLeft(minutes * 60);
    setNotes('');
  };

  const handleStuck = async () => {
    setStuckLoading(true);
    try {
      const res = await api.stuckHelp({
        task_id: selectedTask?.id || null,
        blocker_note: blockerNote
      });
      setUnblockCard(res);
      onNotify?.('Unblock micro-step ready!');
    } catch (err) {
      onNotify?.(err.message || 'Could not reach Sarvam for unblock help', 'error');
    } finally {
      setStuckLoading(false);
    }
  };

  const handleDeadlineRescue = async (mode = 'rescue') => {
    setRescueLoading(true);
    try {
      const parsedMin = Number(rescueMinutes);
      const res = await api.deadlineRescue({
        task_id: selectedTask?.id || null,
        available_minutes:
          rescueMinutes !== '' && Number.isFinite(parsedMin) && parsedMin > 0
            ? parsedMin
            : mode === 'replan'
            ? Math.max(5, Math.ceil(secondsLeft / 60))
            : null,
        essential_deliverables: essentialDeliverables,
        mode
      });
      setRescueResult(res);
      onNotify?.(
        res.is_realistic
          ? 'MVP Deadline Rescue ready for approval.'
          : 'Deadline warning: scope cut to an MVP — review before approving.'
      );
    } catch (err) {
      onNotify?.(err.message || 'Deadline Rescue failed', 'error');
    } finally {
      setRescueLoading(false);
    }
  };

  const handleApplyRescue = async () => {
    if (!rescueResult?.plan?.id) return;
    setApplyingRescue(true);
    try {
      await onApproveRescuePlan?.(rescueResult.plan.id);
      const targetDur = Math.min(
        25,
        Math.max(2, rescueResult.budget_minutes || 25)
      );
      setMinutes(targetDur);
      setSecondsLeft(targetDur * 60);
      setRunning(true);
      setRescueResult(null);
      onNotify?.(
        `Rescue approved! ${targetDur}m focus sprint started — completed steps preserved.`
      );
    } catch (err) {
      onNotify?.(err.message || 'Failed to apply rescue plan', 'error');
    } finally {
      setApplyingRescue(false);
    }
  };

  const activeTaskObj = selectedTask
    ? tasks.find((t) => t.id === selectedTask.id) || selectedTask
    : null;

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const totalSec = minutes * 60;
  const pct = totalSec > 0 ? ((totalSec - secondsLeft) / totalSec) * 100 : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-cyber/10 border border-blue-cyber/30 px-3 py-1 font-mono text-[11px] text-blue-cyber">
          <Timer className="h-3.5 w-3.5" />
          LOCK-IN PROTOCOL
        </span>
        <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
          Focus Mode
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-400">
          Zero feeds, zero tabs. Use &ldquo;I&apos;m stuck&rdquo; or Deadline
          Rescue whenever friction or time crunch hits.
        </p>
      </div>

      <div className="card-surface p-6 sm:p-8 flex flex-col items-center space-y-6">
        {/* Preset Selector */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {PRESETS.map((m) => (
            <button
              key={m}
              onClick={() => choosePreset(m)}
              className={`rounded-xl px-4 py-1.5 font-mono text-xs font-semibold border transition ${
                minutes === m
                  ? 'bg-purple-electric/25 text-white border-purple-electric/50'
                  : 'bg-panel text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              {m === 2 ? '2m Start' : `${m}m`}
            </button>
          ))}
        </div>

        {/* Circular Timer Display */}
        <div className="relative flex items-center justify-center w-52 h-52 sm:w-56 sm:h-56">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="6"
              fill="none"
            />
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke="#B8FF2E"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={326.7}
              strokeDashoffset={326.7 - (326.7 * pct) / 100}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-4xl sm:text-5xl font-bold tracking-tight text-white">
              {mm}:{ss}
            </span>
            <span className="mt-1 font-mono text-[11px] uppercase tracking-widest text-slate-400">
              {running ? 'LOCKED IN' : 'READY'}
            </span>
          </div>
        </div>

        {/* Bound Task Selector */}
        <div className="w-full space-y-2">
          <label className="block font-mono text-[11px] uppercase text-slate-400">
            Active Target Task
          </label>
          <select
            value={activeTaskObj?.id || ''}
            onChange={(e) => {
              const found = tasks.find((t) => t.id === e.target.value) || null;
              onSelectTask?.(found);
            }}
            className="w-full rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
          >
            <option value="">Free Focus Sprint (No specific task)</option>
            {tasks
              .filter((t) => t.status !== 'done')
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
          </select>

          {activeTaskObj?.subtasks?.length > 0 && onToggleSubtask && (
            <div className="rounded-xl bg-void/70 border border-white/10 p-3 space-y-1.5">
              <p className="font-mono text-[10px] uppercase text-slate-400">
                Subtasks Checklist (completed steps stay safe on replan)
              </p>
              {activeTaskObj.subtasks.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onToggleSubtask(activeTaskObj.id, sub)}
                  className="w-full flex items-center justify-between gap-2 text-left text-xs text-slate-200 hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    {sub.is_done ? (
                      <CheckCircle2 className="h-4 w-4 text-lime-neon shrink-0" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-500 shrink-0" />
                    )}
                    <span className={sub.is_done ? 'line-through text-slate-500' : ''}>
                      {sub.title}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {sub.estimated_minutes || 15}m
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Sprint win note (what will be true when this timer ends?)"
          className="w-full rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-purple-electric focus:outline-none"
        />

        {/* Timer Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-2 rounded-xl bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-sm px-6 py-3 shadow-glow-lime transition"
          >
            {running ? (
              <>
                <Pause className="h-4 w-4" /> Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" /> Start Focus
              </>
            )}
          </button>
          <button
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-xl bg-panel hover:bg-elevated border border-white/10 text-slate-300 text-xs font-semibold px-4 py-3 transition"
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
          <button
            onClick={logDoneNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-electric/20 hover:bg-purple-electric/35 border border-purple-electric/40 text-purple-glow text-xs font-semibold px-4 py-3 transition"
          >
            <Check className="h-4 w-4" /> Log Complete
          </button>
          <button
            type="button"
            disabled={rescueLoading}
            onClick={() => handleDeadlineRescue('replan')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-pulse/15 hover:bg-pink-pulse/25 border border-pink-pulse/35 text-pink-pulse text-xs font-semibold px-4 py-3 transition disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>I Fell Behind — Replan</span>
          </button>
        </div>
      </div>

      {/* Anti-Freeze & Deadline Rescue Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* I'm Stuck Card */}
        <div className="card-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-blue-cyber" />
              Hit a Wall?
            </h2>
            <span className="font-mono text-[10px] text-blue-cyber">90s UNBLOCK</span>
          </div>
          <input
            type="text"
            value={blockerNote}
            onChange={(e) => setBlockerNote(e.target.value)}
            placeholder="Optional: what feels hard or unclear?"
            className="w-full rounded-xl bg-void border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-blue-cyber focus:outline-none"
          />
          <button
            type="button"
            onClick={handleStuck}
            disabled={stuckLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-cyber/20 hover:bg-blue-cyber/30 border border-blue-cyber/40 text-blue-cyber font-semibold text-xs py-2.5 transition disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            <span>{stuckLoading ? 'Diagnosing...' : "I'm Stuck — Unblock Me"}</span>
          </button>

          {unblockCard && (
            <div className="rounded-xl bg-void/80 border border-blue-cyber/35 p-3.5 space-y-2 text-xs">
              <p className="text-slate-300">{unblockCard.diagnosis}</p>
              <div className="rounded-lg bg-lime-neon/10 border border-lime-neon/35 p-2.5">
                <span className="font-mono text-[10px] uppercase text-lime-neon font-bold">
                  Do this 90s step now
                </span>
                <p className="text-white font-semibold mt-0.5">
                  {unblockCard.micro_step}
                </p>
              </div>
              {unblockCard.starter_hint && (
                <p className="text-[11px] text-slate-300 whitespace-pre-wrap border-t border-white/10 pt-2">
                  {unblockCard.starter_hint}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Deadline Rescue Card */}
        <div className="card-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-pink-pulse" />
              Deadline Rescue
            </h2>
            <span className="font-mono text-[10px] text-pink-pulse">MVP CUTTER</span>
          </div>
          <input
            type="text"
            value={essentialDeliverables}
            onChange={(e) => setEssentialDeliverables(e.target.value)}
            placeholder="Essential deliverables (e.g. working API + README)"
            className="w-full rounded-xl bg-void border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-pink-pulse focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <label className="text-xs text-slate-400">
              Time budget (min, blank = auto from deadline):
            </label>
            <input
              type="number"
              min={5}
              max={480}
              placeholder="Auto"
              value={rescueMinutes}
              onChange={(e) => setRescueMinutes(e.target.value)}
              className="w-20 rounded-lg bg-void border border-white/15 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => handleDeadlineRescue('rescue')}
            disabled={rescueLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-pink-pulse/20 hover:bg-pink-pulse/30 border border-pink-pulse/40 text-pink-pulse font-semibold text-xs py-2.5 transition disabled:opacity-50"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>
              {rescueLoading
                ? 'Computing IST timeline & MVP cut...'
                : 'Activate Deadline Rescue'}
            </span>
          </button>

          {rescueResult && (
            <div className="rounded-xl bg-void/90 border border-pink-pulse/40 p-3.5 space-y-3 text-xs">
              {/* Feasibility & Time Budget Alert */}
              <div
                className={`rounded-lg p-2.5 border ${
                  rescueResult.is_realistic
                    ? 'bg-blue-cyber/10 border-blue-cyber/30 text-blue-cyber'
                    : 'bg-pink-pulse/15 border-pink-pulse/40 text-pink-pulse'
                }`}
              >
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {rescueResult.deadline_status.replaceAll('_', ' ')} • Budget:{' '}
                    {rescueResult.budget_minutes}m
                  </span>
                </div>
                {rescueResult.unrealistic_reason && (
                  <p className="mt-1 text-[11px] text-white">
                    {rescueResult.unrealistic_reason}
                  </p>
                )}
              </div>

              <p className="font-semibold text-white">{rescueResult.rescue_summary}</p>

              {/* 2-Minute Action */}
              {rescueResult.two_minute_action && (
                <div className="rounded-lg bg-lime-neon/10 border border-lime-neon/35 p-2.5">
                  <span className="font-mono text-[10px] uppercase text-lime-neon font-bold">
                    Next 2-Minute Action
                  </span>
                  <p className="text-white font-semibold mt-0.5">
                    {rescueResult.two_minute_action}
                  </p>
                </div>
              )}

              {/* Preserved Completed Steps */}
              {rescueResult.completed_steps_kept?.length > 0 && (
                <div>
                  <span className="font-mono text-[10px] text-lime-neon uppercase">
                    Completed Steps Kept ({rescueResult.completed_steps_kept.length}):
                  </span>
                  <ul className="mt-1 list-disc list-inside text-slate-400">
                    {rescueResult.completed_steps_kept.map((c, i) => (
                      <li key={i} className="line-through">
                        {c.title}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Backend-Computed Schedule */}
              {rescueResult.schedule?.length > 0 && (
                <div>
                  <span className="font-mono text-[10px] text-blue-cyber uppercase">
                    Backend Schedule (IST):
                  </span>
                  <div className="mt-1 space-y-1">
                    {rescueResult.schedule.map((slot, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 rounded bg-panel px-2.5 py-1.5"
                      >
                        <span className="text-slate-100">{slot.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-blue-cyber flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {slot.time_block}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cut Items */}
              {rescueResult.cut_items?.length > 0 && (
                <div>
                  <span className="font-mono text-[10px] text-pink-pulse uppercase">
                    Cut / Deferred to Fit Budget:
                  </span>
                  <ul className="mt-1 list-disc list-inside text-slate-400 space-y-0.5">
                    {rescueResult.cut_items.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Starter Outline Preview */}
              {rescueResult.starter_outline?.content_markdown && (
                <div className="rounded-lg bg-panel/80 border border-white/10 p-2.5 max-h-36 overflow-y-auto">
                  <span className="font-mono text-[10px] text-purple-glow uppercase">
                    {rescueResult.starter_outline.title}
                  </span>
                  <p className="mt-1 text-[11px] text-slate-300 whitespace-pre-wrap">
                    {rescueResult.starter_outline.content_markdown}
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={applyingRescue}
                onClick={handleApplyRescue}
                className="w-full rounded-lg bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-xs py-2.5 transition disabled:opacity-50"
              >
                {applyingRescue
                  ? 'Applying rescue & launching focus...'
                  : 'Approve Rescue, Save Outline & Start Focus'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
