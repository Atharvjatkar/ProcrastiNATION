import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  FileUp,
  Mic,
  MicOff,
  Play,
  ShieldAlert,
  Square,
  Volume2
} from 'lucide-react';
import { api } from '../api/client.js';
import { HorizonCanvas } from './HorizonCanvas.jsx';
import { formatDeadline } from './PriorityBadge.jsx';

const STARTER_PROMPTS = [
  'Reply to the message I have been putting off for three days',
  'Outline slides for my presentation',
  'Organize messy notes into a clear checklist'
];

export function TaskHorizonScreen({
  user = null,
  tasks = [],
  focusMinutesToday = 0,
  onOpenSignIn,
  onLogout,
  onEnsureGuest,
  onNavigate,
  onStartSomethingNew,
  onPlanWithDeadline,
  onOpenRescueWithMinutes,
  onUploadPdf,
  onStartForMe,
  onOpenFocus,
  onSpeakDailyBrief,
  isSpeaking = false,
  isUploadingPdf = false,
  startingTaskId = null
}) {
  const [taskInput, setTaskInput] = useState('');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [deadlineMode, setDeadlineMode] = useState('minutes'); // 'datetime' | 'minutes'
  const [deadlineLocal, setDeadlineLocal] = useState('');
  const [minutesLeftInput, setMinutesLeftInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Mic capture state for "What's your task?"
  const [micRecording, setMicRecording] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  // Dev-only preview slider state (stripped in production builds)
  const [devPreviewMinutes, setDevPreviewMinutes] = useState(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('previewMinutes');
    if (raw === null || raw === '') return null;
    if (raw === 'morning') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  });
  const [useDevOverride, setUseDevOverride] = useState(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).has('previewMinutes');
  });

  // Sort active tasks so returning users see their nearest deadline first
  const activeTasks = useMemo(() => {
    const priorityRank = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...tasks]
      .filter((t) => t.status !== 'done')
      .sort((a, b) => {
        const aTime = a.due_at ? new Date(a.due_at).getTime() : Infinity;
        const bTime = b.due_at ? new Date(b.due_at).getTime() : Infinity;
        if (aTime !== bTime) return aTime - bTime;
        return (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
      });
  }, [tasks]);

  const nearestTask = activeTasks[0] || null;
  const completedCount = tasks.filter((t) => t.status === 'done').length;

  // Determine minutes left for the dynamic WebGL sky
  const liveMinutesLeft = useMemo(() => {
    if (hasDeadline) {
      if (deadlineMode === 'minutes' && minutesLeftInput !== '') {
        const n = Number(minutesLeftInput);
        if (Number.isFinite(n)) return n;
      }
      if (deadlineMode === 'datetime' && deadlineLocal) {
        const ts = new Date(deadlineLocal).getTime();
        if (!Number.isNaN(ts)) return Math.round((ts - Date.now()) / 60000);
      }
    }
    const nearestTimed = activeTasks.find((t) => Boolean(t.due_at));
    if (!nearestTimed) return null; // Morning sky when no deadline
    const diff = (new Date(nearestTimed.due_at).getTime() - Date.now()) / 60000;
    return Math.round(diff);
  }, [activeTasks, deadlineLocal, deadlineMode, hasDeadline, minutesLeftInput]);

  const skyMinutesLeft =
    import.meta.env.DEV && useDevOverride ? devPreviewMinutes : liveMinutesLeft;

  const isShortDeadline = useMemo(() => {
    if (!hasDeadline) return false;
    if (deadlineMode === 'minutes' && minutesLeftInput !== '') {
      const n = Number(minutesLeftInput);
      return Number.isFinite(n) && n <= 180;
    }
    if (deadlineMode === 'datetime' && deadlineLocal) {
      const ts = new Date(deadlineLocal).getTime();
      return !Number.isNaN(ts) && (ts - Date.now()) / 60000 <= 180;
    }
    return false;
  }, [deadlineLocal, deadlineMode, hasDeadline, minutesLeftInput]);

  const cleanupMic = () => {
    clearInterval(timerRef.current);
    timerRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => cleanupMic(), []);

  const stopMic = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setMicRecording(false);
  };

  const startMic = async () => {
    if (micRecording || micBusy) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone is not supported in this browser. Type your task instead.');
      return;
    }
    setErrorMsg('');
    try {
      await onEnsureGuest?.();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4'
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      setMicSeconds(0);
      setMicRecording(true);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        cleanupMic();
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        if (blob.size < 350) {
          setErrorMsg('Recording was silent or too short. Hold/speak clearly or type below.');
          return;
        }
        setMicBusy(true);
        try {
          const ext = finalMime.includes('mp4') ? 'm4a' : finalMime.includes('ogg') ? 'ogg' : 'webm';
          const res = await api.transcribeAudio(blob, `task.${ext}`, 'unknown', 'transcribe');
          if (res?.transcript?.trim()) {
            setTaskInput(res.transcript.trim());
          } else {
            setErrorMsg('No speech detected. Try speaking closer or type below.');
          }
        } catch (err) {
          setErrorMsg(err.message || 'Voice transcription failed.');
        } finally {
          setMicBusy(false);
        }
      };

      recorder.start(250);
      timerRef.current = setInterval(() => {
        setMicSeconds((s) => {
          if (s >= 27) {
            stopMic();
            return 28;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupMic();
      setMicRecording(false);
      const denied =
        err?.name === 'NotAllowedError' ||
        err?.name === 'PermissionDeniedError' ||
        /denied|permission/i.test(err?.message || '');
      setErrorMsg(
        denied
          ? 'Microphone access denied. Allow permission or type your task below.'
          : err.message || 'Could not access microphone.'
      );
    }
  };

  const resolveInputDueIso = () => {
    if (!hasDeadline) return null;
    if (deadlineMode === 'minutes' && minutesLeftInput !== '') {
      const m = Number(minutesLeftInput);
      if (Number.isFinite(m)) {
        return new Date(Date.now() + m * 60000).toISOString();
      }
    }
    if (deadlineMode === 'datetime' && deadlineLocal) {
      const d = new Date(deadlineLocal);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    return null;
  };

  const handlePrimarySubmit = async (e, overrideText = null) => {
    e?.preventDefault?.();
    const title = (overrideText ?? taskInput).trim();
    if (!title || submitting) return;

    setErrorMsg('');
    setSubmitting(true);
    try {
      await onEnsureGuest?.();
      if (!hasDeadline) {
        // Flow 4: "Start something new" creates task, gives 2-minute first step, opens Focus
        await onStartSomethingNew?.(title);
        setTaskInput('');
      } else {
        const dueIso = resolveInputDueIso();
        const deadlineContext =
          deadlineMode === 'minutes' && minutesLeftInput !== ''
            ? `${minutesLeftInput} minutes left`
            : dueIso
            ? `deadline ${new Date(dueIso).toLocaleString()}`
            : '';
        await onPlanWithDeadline?.({
          title,
          dueIso,
          deadlineContext,
          minutesLeft:
            deadlineMode === 'minutes' && minutesLeftInput !== ''
              ? Number(minutesLeftInput)
              : null
        });
        setTaskInput('');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Could not process your task right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRescue = async () => {
    if (submitting) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onEnsureGuest?.();
      const mins =
        deadlineMode === 'minutes' && minutesLeftInput !== ''
          ? Number(minutesLeftInput)
          : isShortDeadline && deadlineLocal
          ? Math.max(5, Math.round((new Date(deadlineLocal).getTime() - Date.now()) / 60000))
          : null;
      await onOpenRescueWithMinutes?.(taskInput.trim() || null, mins);
    } catch (err) {
      setErrorMsg(err.message || 'Could not open Deadline Rescue.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePdfPick = async (file) => {
    if (!file || isUploadingPdf) return;
    setErrorMsg('');
    try {
      await onEnsureGuest?.();
      await onUploadPdf?.(file);
    } catch (err) {
      setErrorMsg(err.message || 'PDF upload failed.');
    }
  };

  const nearestUrgencyMs = nearestTask?.due_at
    ? new Date(nearestTask.due_at).getTime() - Date.now()
    : null;
  const nearestIsTight =
    nearestUrgencyMs !== null && nearestUrgencyMs <= 3 * 3600 * 1000;

  return (
    <div className="relative min-h-screen w-full max-w-full bg-[#0B0A09] text-[#F5EFE6] overflow-x-hidden">
      {/* Dynamic WebGL Sky & Perspective Sea */}
      <div className="relative min-h-screen w-full flex flex-col">
        <HorizonCanvas minutesLeft={skyMinutesLeft} />

        {/* Readability Scrim: leaves upper/right open sky clear while backing text cleanly */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0A09]/40 via-[#0B0A09]/20 to-[#0B0A09]/95 lg:bg-gradient-to-r lg:from-[#0B0A09]/82 lg:via-[#0B0A09]/45 lg:to-transparent"
        />

        {/* Minimal Top Header */}
        <header className="relative z-10 max-w-6xl w-full mx-auto px-5 sm:px-8 pt-5 pb-3 flex items-center justify-between gap-4">
          <div className="font-sans text-lg sm:text-xl tracking-tight">
            <span className="text-[#D6CEC2]">Procrasti</span>
            <span className="font-bold tracking-wide text-[#F5EFE6]">NATION</span>
          </div>

          <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-3">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate?.('tasks')}
                  className="text-xs font-medium text-[#DFD7CA] hover:text-[#F5EFE6] px-2.5 py-1.5 rounded-sm bg-[#0B0A09]/55 border border-[#F5EFE6]/15 transition"
                >
                  Tasks{activeTasks.length > 0 ? ` (${activeTasks.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.('agent')}
                  className="text-xs font-medium text-[#DFD7CA] hover:text-[#F5EFE6] px-2.5 py-1.5 rounded-sm bg-[#0B0A09]/55 border border-[#F5EFE6]/15 transition"
                >
                  Agent
                </button>
                <button
                  type="button"
                  onClick={() => onOpenFocus?.(nearestTask)}
                  className="text-xs font-medium text-[#F5EFE6] px-2.5 py-1.5 rounded-sm bg-[#0B0A09]/55 border border-[#D9822B]/55 hover:border-[#D9822B] transition"
                >
                  Focus
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.('activity')}
                  className="hidden sm:inline-flex text-xs font-medium text-[#B6ACA0] hover:text-[#F5EFE6] px-2 py-1.5"
                >
                  Activity
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="text-xs text-[#B6ACA0] hover:text-[#F5EFE6] px-2 py-1.5"
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenSignIn}
                className="rounded-sm border border-[#F5EFE6]/30 bg-[#0B0A09]/65 hover:bg-[#1A1714] px-4 py-1.5 text-xs font-medium text-[#F5EFE6] transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B]"
              >
                Sign in
              </button>
            )}
          </nav>
        </header>

        {/* Main Left-Aligned / Mobile-Below-Horizon Column (keeps open sky completely clear of text) */}
        <main className="relative z-10 max-w-6xl w-full min-w-0 mx-auto px-4 sm:px-8 pt-[265px] lg:pt-10 pb-28 sm:pb-14 flex-1 flex flex-col justify-start lg:justify-center">
          <div className="lg:max-w-[590px] w-full min-w-0 max-w-full space-y-4 sm:space-y-5">
            <div>
              <h1 className="font-editorial text-[2.6rem] sm:text-[5rem] leading-[0.9] tracking-[0.02em] text-[#F5EFE6] uppercase drop-shadow-[0_2px_14px_rgba(11,10,9,0.9)]">
                What&apos;s your task?
              </h1>
              <p className="mt-1.5 sm:mt-2 font-sans text-base sm:text-lg text-[#E4DDD2] drop-shadow-[0_1px_10px_rgba(11,10,9,0.9)]">
                Stop scrolling. Start doing.
              </p>
            </div>

            {/* Step 2 Task Input Card */}
            <section
              aria-label="Task entry"
              className="w-full min-w-0 max-w-full overflow-hidden bg-[#F3ECE1] text-[#141210] p-4 sm:p-6 border border-[#F5EFE6]/90 space-y-4"
            >
              {/* Deadline Mode Switcher */}
              <div
                role="group"
                aria-label="Task timing"
                className="grid grid-cols-2 w-full min-w-0 border border-[#141210]/20 rounded-sm overflow-hidden text-[11px] sm:text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setHasDeadline(false);
                    setErrorMsg('');
                  }}
                  className={`min-w-0 whitespace-normal text-center py-2 px-2 sm:px-3 font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                    !hasDeadline
                      ? 'bg-[#141210] text-[#F5EFE6]'
                      : 'bg-[#EDE3D4] text-[#4A433C] hover:text-[#141210]'
                  }`}
                >
                  Start something new
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHasDeadline(true);
                    setErrorMsg('');
                  }}
                  className={`min-w-0 whitespace-normal text-center py-2 px-2 sm:px-3 font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                    hasDeadline
                      ? 'bg-[#141210] text-[#F5EFE6]'
                      : 'bg-[#EDE3D4] text-[#4A433C] hover:text-[#141210]'
                  }`}
                >
                  Has a deadline
                </button>
              </div>

              <form onSubmit={handlePrimarySubmit} className="space-y-3">
                <div className="relative flex items-center">
                  <label htmlFor="whats-your-task-input" className="sr-only">
                    What is your task?
                  </label>
                  <input
                    id="whats-your-task-input"
                    type="text"
                    value={taskInput}
                    onChange={(e) => setTaskInput(e.target.value)}
                    placeholder={
                      hasDeadline
                        ? 'Task, assignment, or presentation with a deadline...'
                        : 'Anything you have been avoiding — email, task, or project...'
                    }
                    className="w-full rounded-sm bg-[#FFFDF9] border border-[#141210]/20 focus:border-[#D9822B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] px-3.5 py-3 pr-12 text-sm text-[#141210] placeholder:text-[#7D7469]"
                  />
                  <button
                    type="button"
                    onClick={() => (micRecording ? stopMic() : startMic())}
                    disabled={micBusy || submitting}
                    aria-label={micRecording ? 'Stop speaking' : 'Speak your task'}
                    title="Speak your task via Sarvam Saaras"
                    className={`absolute right-1.5 p-2 rounded-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9822B] ${
                      micRecording
                        ? 'bg-[#A63A2B] text-[#F5EFE6]'
                        : 'text-[#4A433C] hover:bg-[#141210]/10 hover:text-[#141210]'
                    }`}
                  >
                    {micRecording ? (
                      <Square className="h-4 w-4 fill-current" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Deadline Inputs when "Has a deadline" is active */}
                {hasDeadline && (
                  <div className="rounded-sm bg-[#EAE0D0] border border-[#141210]/15 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#141210]">
                        When is it due?
                      </span>
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDeadlineMode('minutes')}
                          className={`px-2 py-0.5 rounded-sm text-[11px] font-medium ${
                            deadlineMode === 'minutes'
                              ? 'bg-[#141210] text-[#F5EFE6]'
                              : 'bg-white/60 text-[#4A433C]'
                          }`}
                        >
                          Minutes left
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeadlineMode('datetime')}
                          className={`px-2 py-0.5 rounded-sm text-[11px] font-medium ${
                            deadlineMode === 'datetime'
                              ? 'bg-[#141210] text-[#F5EFE6]'
                              : 'bg-white/60 text-[#4A433C]'
                          }`}
                        >
                          Date &amp; time
                        </button>
                      </div>
                    </div>

                    {deadlineMode === 'minutes' ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min={-120}
                          max={10080}
                          placeholder="Minutes (e.g. 60)"
                          value={minutesLeftInput}
                          onChange={(e) => setMinutesLeftInput(e.target.value)}
                          className="w-36 rounded-sm bg-[#FFFDF9] border border-[#141210]/20 px-2.5 py-1.5 text-xs text-[#141210] focus:border-[#D9822B] focus:outline-none"
                        />
                        {[15, 60, 360, 1440].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMinutesLeftInput(String(m))}
                            className={`px-2 py-1 rounded-sm text-[11px] font-mono border ${
                              minutesLeftInput === String(m)
                                ? 'bg-[#D9822B] text-[#110F0D] border-[#D9822B] font-semibold'
                                : 'bg-[#FFFDF9] text-[#4A433C] border-[#141210]/15'
                            }`}
                          >
                            {m < 60 ? `${m}m` : `${m / 60}h`}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="datetime-local"
                        value={deadlineLocal}
                        onChange={(e) => setDeadlineLocal(e.target.value)}
                        className="w-full rounded-sm bg-[#FFFDF9] border border-[#141210]/20 px-2.5 py-1.5 text-xs text-[#141210] focus:border-[#D9822B] focus:outline-none"
                      />
                    )}
                  </div>
                )}

                {micRecording && (
                  <p className="text-xs font-medium text-[#8F281B]">
                    Recording ({micSeconds}s) — tap stop when finished.
                  </p>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#8F281B]"
                  >
                    <MicOff className="h-3.5 w-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={submitting || micBusy || !taskInput.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#D9822B] hover:bg-[#E5923C] text-[#110F0D] font-semibold text-sm px-5 py-2.5 transition disabled:opacity-75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141210]"
                  >
                    <span>
                      {submitting
                        ? hasDeadline
                          ? 'Building plan...'
                          : 'Getting first step & opening Focus...'
                        : hasDeadline
                        ? 'Plan & review steps'
                        : 'Start something new'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {hasDeadline && isShortDeadline && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleQuickRescue}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#141210] hover:bg-[#292420] text-[#F5EFE6] text-xs font-semibold px-3.5 py-2.5 transition"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 text-[#D9822B]" />
                      <span>Deadline Rescue</span>
                    </button>
                  )}

                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-sm border border-[#141210]/25 hover:border-[#141210] bg-[#FFFDF9] px-3.5 py-2.5 text-xs font-semibold text-[#141210] transition focus-within:ring-2 focus-within:ring-[#D9822B]">
                    <FileUp className="h-3.5 w-3.5 text-[#D9822B]" />
                    <span>{isUploadingPdf ? 'Reading PDF...' : 'Upload PDF'}</span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      disabled={isUploadingPdf}
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePdfPick(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </form>

              {/* Quick starters when in "Start something new" */}
              {!hasDeadline && (
                <div className="pt-2 border-t border-[#141210]/10 space-y-1.5">
                  <p className="text-[11px] uppercase tracking-wider font-mono text-[#6A5E52]">
                    Quick start
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {STARTER_PROMPTS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        disabled={submitting}
                        onClick={() => handlePrimarySubmit(null, sample)}
                        className="text-left whitespace-normal max-w-full text-[11px] text-[#3B352F] hover:text-[#141210] bg-[#E8DFD0] hover:bg-[#DDD1BF] px-2.5 py-1 rounded-sm transition"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Returning User: Nearest Deadline First (hidden when queue is empty) */}
            {nearestTask && (
              <section
                aria-label="Up next"
                className="bg-[#13110F]/90 border border-[#F5EFE6]/20 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[#D9822B]">
                    Up Next • Nearest Deadline First
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[#B6ACA0]">
                    {activeTasks.length > 0 && <span>{activeTasks.length} active</span>}
                    {completedCount > 0 && <span>{completedCount} done</span>}
                    {focusMinutesToday > 0 && <span>{focusMinutesToday}m focus</span>}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-sans text-base font-semibold text-[#F5EFE6] truncate">
                      {nearestTask.title}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs font-mono text-[#B6ACA0]">
                      <Clock className="h-3.5 w-3.5 text-[#D9822B]" />
                      <span>{formatDeadline(nearestTask.due_at)}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={startingTaskId === nearestTask.id}
                      onClick={() => onStartForMe?.(nearestTask)}
                      className="rounded-sm bg-[#D9822B] hover:bg-[#E5923C] text-[#110F0D] font-semibold text-xs px-3.5 py-2 transition disabled:opacity-50"
                    >
                      {startingTaskId === nearestTask.id
                        ? 'Drafting...'
                        : 'Start for me'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFocus?.(nearestTask)}
                      className="inline-flex items-center gap-1 rounded-sm border border-[#F5EFE6]/25 hover:border-[#D9822B] bg-[#1A1714] text-[#F5EFE6] text-xs font-medium px-3 py-2 transition"
                    >
                      <Play className="h-3 w-3 text-[#D9822B]" />
                      <span>Focus</span>
                    </button>
                    {nearestIsTight && (
                      <button
                        type="button"
                        onClick={() => onOpenFocus?.(nearestTask)}
                        className="rounded-sm border border-[#E8846B]/50 text-[#E8846B] text-xs font-medium px-2.5 py-2 hover:bg-[#E8846B]/10 transition"
                      >
                        Rescue
                      </button>
                    )}
                    {onSpeakDailyBrief && (
                      <button
                        type="button"
                        disabled={isSpeaking}
                        onClick={onSpeakDailyBrief}
                        title="Hear daily brief via Sarvam Bulbul"
                        className="inline-flex items-center gap-1 rounded-sm border border-[#F5EFE6]/15 text-[#B6ACA0] hover:text-[#F5EFE6] text-xs px-2.5 py-2 transition disabled:opacity-45"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Brief</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        </main>

        {/* Quiet Footer */}
        <footer className="relative z-10 max-w-6xl w-full mx-auto px-5 sm:px-8 py-4 flex items-center justify-between text-xs text-[#877D71]">
          <span>Powered by Sarvam AI</span>
          {user && <span>Signed in as {user.display_name || user.username}</span>}
        </footer>
      </div>

      {/* Dev-only Time Stage Slider (completely stripped in production builds) */}
      {import.meta.env.DEV && (
        <div
          aria-label="Development horizon preview controls"
          className="fixed bottom-2 right-2 sm:bottom-3 sm:right-3 z-50 w-[calc(100vw-16px)] sm:w-72 rounded-sm bg-[#13110F]/95 border border-[#F5EFE6]/25 p-2.5 sm:p-3 text-[11px] text-[#F5EFE6] space-y-1.5 sm:space-y-2 shadow-lg"
        >
          <div className="flex items-center justify-between font-mono">
            <span className="text-[#D9822B]">DEV TIME PREVIEW</span>
            <span>
              {!useDevOverride
                ? 'Live'
                : devPreviewMinutes === null
                ? 'Morning'
                : devPreviewMinutes < 0
                ? 'Overdue'
                : devPreviewMinutes >= 60
                ? `${Math.round(devPreviewMinutes / 60)}h left`
                : `${devPreviewMinutes}m left`}
            </span>
          </div>
          <input
            type="range"
            min={-60}
            max={1500}
            step={5}
            value={devPreviewMinutes ?? 480}
            onChange={(e) => {
              setUseDevOverride(true);
              setDevPreviewMinutes(Number(e.target.value));
            }}
            className="w-full accent-[#D9822B]"
          />
          <div className="flex flex-wrap gap-1 font-mono text-[10px]">
            {[
              { label: 'Live', v: 'live' },
              { label: '24h', v: 1440 },
              { label: '6h', v: 360 },
              { label: '1h', v: 60 },
              { label: '15m', v: 15 },
              { label: 'Overdue', v: -30 },
              { label: 'Morning', v: null }
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  if (p.v === 'live') {
                    setUseDevOverride(false);
                  } else {
                    setUseDevOverride(true);
                    setDevPreviewMinutes(p.v);
                  }
                }}
                className="px-1.5 py-0.5 rounded-sm border border-[#F5EFE6]/20 hover:border-[#D9822B] bg-[#1A1714]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
