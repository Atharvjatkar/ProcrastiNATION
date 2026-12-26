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
  ShieldAlert
} from 'lucide-react';
import { api } from '../api/client.js';

const PRESETS = [2, 15, 25, 50];

export function FocusView({
  tasks,
  selectedTask,
  launchPack = null,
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
      onNotify?.('Unblock micro-step ready.');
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
          ? 'Rescue plan ready — review below before confirming.'
          : 'Time warning: scope trimmed to an MVP — review before confirming.'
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
      const targetDur = Math.min(25, Math.max(2, rescueResult.budget_minutes || 25));
      setMinutes(targetDur);
      setSecondsLeft(targetDur * 60);
      setRunning(true);
      setRescueResult(null);
      onNotify?.(
        `Rescue approved. ${targetDur}m focus sprint started — completed steps kept.`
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-editorial text-4xl sm:text-5xl tracking-[0.02em] leading-[0.95] uppercase text-[#F5EFE6]">
            Focus
          </h1>
          <p className="text-xs sm:text-sm text-[#B6ACA0]">
            Timer, current task, unblock step, and Deadline Rescue on one screen.
          </p>
        </div>

        {launchPack?.two_minute_action && (
          <div className="pn-panel border-[#D9822B]/45 px-3.5 py-2 text-xs max-w-md">
            <span className="font-mono text-[10px] uppercase text-[#D9822B] block">
              2-Minute First Step
            </span>
            <p className="text-[#F5EFE6] font-medium">
              {launchPack.two_minute_action}
            </p>
          </div>
        )}
      </div>

      {/* Single-viewport 12-col layout: Timer + Current Task left, Stuck + Rescue right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Timer & Bound Task */}
        <section className="lg:col-span-6 pn-surface p-5 flex flex-col items-center space-y-4">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => choosePreset(m)}
                className={`rounded-sm px-3 py-1 font-mono text-xs font-semibold border transition ${
                  minutes === m
                    ? 'bg-[#D9822B] text-[#110F0D] border-[#D9822B]'
                    : 'bg-[#1A1714] text-[#B6ACA0] border-[#F5EFE6]/15 hover:text-[#F5EFE6]'
                }`}
              >
                {m === 2 ? '2m Start' : `${m}m`}
              </button>
            ))}
          </div>

          <div className="relative flex items-center justify-center w-40 h-40">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="52"
                stroke="rgba(245,239,230,0.1)"
                strokeWidth="5"
                fill="none"
              />
              <circle
                cx="60"
                cy="60"
                r="52"
                stroke="#D9822B"
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={326.7}
                strokeDashoffset={326.7 - (326.7 * pct) / 100}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-3xl font-bold tracking-tight text-[#F5EFE6]">
                {mm}:{ss}
              </span>
              <span className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-[#877D71]">
                {running ? 'ACTIVE' : 'READY'}
              </span>
            </div>
          </div>

          {/* Current Task Selector */}
          <div className="w-full space-y-2">
            <label
              htmlFor="focus-task-select"
              className="block font-mono text-[10px] uppercase text-[#B6ACA0]"
            >
              Current Task
            </label>
            <select
              id="focus-task-select"
              value={activeTaskObj?.id || ''}
              onChange={(e) => {
                const found = tasks.find((t) => t.id === e.target.value) || null;
                onSelectTask?.(found);
              }}
              className="pn-input w-full px-3 py-2 text-xs"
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
              <div className="pn-panel p-2.5 space-y-1 max-h-28 overflow-y-auto">
                {activeTaskObj.subtasks.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onToggleSubtask(activeTaskObj.id, sub)}
                    className="w-full flex items-center justify-between gap-2 text-left text-xs text-[#DFD7CA] hover:text-[#F5EFE6]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {sub.is_done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#8FA876] shrink-0" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 text-[#877D71] shrink-0" />
                      )}
                      <span
                        className={`truncate ${
                          sub.is_done ? 'line-through text-[#877D71]' : ''
                        }`}
                      >
                        {sub.title}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-[#877D71] shrink-0">
                      {sub.estimated_minutes || 15}m
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Session target note (optional)"
            className="pn-input w-full px-3 py-2 text-xs"
          />

          <div className="w-full flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="pn-btn-primary inline-flex items-center gap-1.5 text-xs px-5 py-2.5"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" /> Start Focus
                </>
              )}
            </button>
            <button
              type="button"
              onClick={reset}
              className="pn-btn-secondary inline-flex items-center gap-1.5 text-xs px-3 py-2.5"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={logDoneNow}
              className="pn-btn-secondary inline-flex items-center gap-1.5 text-xs px-3 py-2.5"
            >
              <Check className="h-3.5 w-3.5 text-[#8FA876]" /> Log Complete
            </button>
            <button
              type="button"
              disabled={rescueLoading}
              onClick={() => handleDeadlineRescue('replan')}
              className="pn-btn-secondary inline-flex items-center gap-1.5 border-[#E8846B]/40 text-[#E8846B] text-xs px-3 py-2.5 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Replan</span>
            </button>
          </div>
        </section>

        {/* Right: "I'm stuck" + Deadline Rescue */}
        <div className="lg:col-span-6 space-y-4">
          {/* I'm Stuck */}
          <section className="pn-surface p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
                <LifeBuoy className="h-4 w-4 text-[#D9822B]" />
                <span>I&apos;m Stuck — Unblock</span>
              </h2>
              <span className="font-mono text-[10px] text-[#877D71]">90s STEP</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={blockerNote}
                onChange={(e) => setBlockerNote(e.target.value)}
                placeholder="What feels unclear or heavy?"
                className="pn-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleStuck}
                disabled={stuckLoading}
                className="pn-btn-secondary shrink-0 px-3.5 py-2 text-xs disabled:opacity-50"
              >
                {stuckLoading ? 'Thinking...' : "I'm stuck"}
              </button>
            </div>

            {unblockCard && (
              <div className="pn-panel p-3 space-y-1.5 text-xs">
                <p className="text-[#B6ACA0]">{unblockCard.diagnosis}</p>
                <div className="border-l-2 border-[#D9822B] pl-2.5">
                  <span className="font-mono text-[10px] uppercase text-[#D9822B]">
                    90-Second Action
                  </span>
                  <p className="text-[#F5EFE6] font-semibold">
                    {unblockCard.micro_step}
                  </p>
                </div>
                {unblockCard.starter_hint && (
                  <p className="text-[11px] text-[#B6ACA0] whitespace-pre-wrap pt-1 border-t border-[#F5EFE6]/10">
                    {unblockCard.starter_hint}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Deadline Rescue */}
          <section className="pn-surface p-4 sm:p-5 space-y-3 border-[#D9822B]/35">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-sm font-semibold text-[#F5EFE6] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#D9822B]" />
                <span>Deadline Rescue</span>
              </h2>
              <span className="font-mono text-[10px] text-[#D9822B]">MVP PLAN</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={essentialDeliverables}
                onChange={(e) => setEssentialDeliverables(e.target.value)}
                placeholder="Essential deliverables only (e.g. core draft + test)"
                className="pn-input sm:col-span-8 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={5}
                max={480}
                placeholder="Min (auto)"
                value={rescueMinutes}
                onChange={(e) => setRescueMinutes(e.target.value)}
                aria-label="Time budget in minutes"
                className="pn-input sm:col-span-4 px-3 py-2 font-mono text-xs"
              />
            </div>

            <button
              type="button"
              onClick={() => handleDeadlineRescue('rescue')}
              disabled={rescueLoading}
              className="pn-btn-primary w-full inline-flex items-center justify-center gap-2 text-xs py-2.5 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>
                {rescueLoading
                  ? 'Building rescue schedule...'
                  : 'Activate Deadline Rescue'}
              </span>
            </button>

            {rescueResult && (
              <div className="pn-panel border-[#D9822B]/45 p-3.5 space-y-2.5 text-xs">
                <div
                  className={`rounded-sm p-2 border ${
                    rescueResult.is_realistic
                      ? 'bg-[#13110F] border-[#F5EFE6]/20 text-[#DFD7CA]'
                      : 'bg-[#3A1611] border-[#E8846B]/50 text-[#F5CFC6]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {rescueResult.deadline_status.replaceAll('_', ' ')} •{' '}
                      {rescueResult.budget_minutes}m budget
                    </span>
                  </div>
                  {rescueResult.unrealistic_reason && (
                    <p className="mt-1 text-[11px]">{rescueResult.unrealistic_reason}</p>
                  )}
                </div>

                <p className="font-semibold text-[#F5EFE6]">
                  {rescueResult.rescue_summary}
                </p>

                {rescueResult.two_minute_action && (
                  <div className="border-l-2 border-[#D9822B] pl-2.5">
                    <span className="font-mono text-[10px] uppercase text-[#D9822B]">
                      2-Minute Action
                    </span>
                    <p className="text-[#F5EFE6]">{rescueResult.two_minute_action}</p>
                  </div>
                )}

                {rescueResult.schedule?.length > 0 && (
                  <div className="space-y-1">
                    {rescueResult.schedule.map((slot, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 bg-[#0B0A09] px-2.5 py-1.5 rounded-sm"
                      >
                        <span className="text-[#DFD7CA]">{slot.title}</span>
                        <span className="shrink-0 font-mono text-[10px] text-[#D9822B] flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {slot.time_block}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {rescueResult.cut_items?.length > 0 && (
                  <p className="text-[11px] text-[#B6ACA0]">
                    <span className="font-mono uppercase text-[#E8846B] mr-1">
                      Cut:
                    </span>
                    {rescueResult.cut_items.join(' • ')}
                  </p>
                )}

                <button
                  type="button"
                  disabled={applyingRescue}
                  onClick={handleApplyRescue}
                  className="pn-btn-primary w-full text-xs py-2 disabled:opacity-50"
                >
                  {applyingRescue
                    ? 'Applying rescue...'
                    : 'Approve Rescue, Save Outline & Start Focus'}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
