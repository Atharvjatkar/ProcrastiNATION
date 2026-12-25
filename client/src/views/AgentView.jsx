import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  Languages,
  Mail,
  Mic,
  MicOff,
  Pencil,
  Plus,
  Presentation,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X
} from 'lucide-react';
import { PriorityBadge } from '../components/PriorityBadge.jsx';

const SAMPLE_VOICE_COMMANDS = [
  'What should I do next?',
  'Help me start',
  'Move this task to tomorrow',
  'I have only two hours',
  'Summarise my pending assignments',
  'आगे क्या करूं?',
  'हे काम उद्यावर ढकल'
];

export function AgentView({
  tasks = [],
  messages = [],
  activePlan = null,
  artifacts = [],
  isPlanning = false,
  isUploadingPdf = false,
  isExecuting = false,
  isRecording = false,
  isTranscribing = false,
  isSpeaking = false,
  recordingSeconds = 0,
  micDenied = false,
  isRunningVoiceCommand = false,
  voiceCommandResult = null,
  voiceLanguage = 'unknown',
  onVoiceLanguageChange,
  voiceMode = 'transcribe',
  onVoiceModeChange,
  voiceSpeaker = 'shubh',
  onVoiceSpeakerChange,
  selectedModel = 'sarvam-105b',
  onSelectedModelChange,
  availableChatModels = [],
  availableSpeakers = [],
  sarvamConfigured = false,
  onSendPrompt,
  onUploadPdf,
  onApprovePlan,
  onRejectPlan,
  onStartRecording,
  onStopRecording,
  onStartVoiceCommandRecording,
  onRunVoiceCommandText,
  onClearVoiceCommand,
  onReplayVoiceAudio,
  onSpeakText,
  onStopSpeaking,
  onApproveArtifactEmail,
  onTranslateArtifact
}) {
  const [input, setInput] = useState('');
  const [voiceFallbackText, setVoiceFallbackText] = useState('');
  const [voiceContextTaskId, setVoiceContextTaskId] = useState('');
  const [pttHolding, setPttHolding] = useState(false);
  const voiceFallbackInputRef = useRef(null);
  const [selectedArtifact, setSelectedArtifact] = useState(null);

  useEffect(() => {
    if (!pttHolding) return;
    const release = () => {
      setPttHolding(false);
      onStopRecording?.();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [pttHolding, onStopRecording]);

  useEffect(() => {
    if (micDenied) {
      voiceFallbackInputRef.current?.focus();
    }
  }, [micDenied]);
  const [copiedId, setCopiedId] = useState(null);
  const [translateTarget, setTranslateTarget] = useState('hi-IN');
  const [translating, setTranslating] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState([]);
  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState(null);

  useEffect(() => {
    if (activePlan?.proposed_actions) {
      setSelectedIndices(activePlan.proposed_actions.map((_, idx) => idx));
      setDraftPlan(JSON.parse(JSON.stringify(activePlan)));
      setIsEditingPlan(false);
    } else {
      setSelectedIndices([]);
      setDraftPlan(null);
      setIsEditingPlan(false);
    }
  }, [activePlan]);

  const updateActionField = (idx, field, value) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = prev.proposed_actions.map((act, i) =>
        i === idx ? { ...act, [field]: value } : act
      );
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const updateActionParam = (idx, paramKey, value) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = prev.proposed_actions.map((act, i) => {
        if (i !== idx) return act;
        const nextParams = { ...(act.params || {}), [paramKey]: value };
        return {
          ...act,
          description: paramKey === 'title' ? value : act.description,
          params: nextParams
        };
      });
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const updateSubtask = (actIdx, subIdx, field, value) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = prev.proposed_actions.map((act, i) => {
        if (i !== actIdx) return act;
        const subs = Array.isArray(act.params?.subtasks) ? [...act.params.subtasks] : [];
        const current = typeof subs[subIdx] === 'string'
          ? { title: subs[subIdx], estimated_minutes: 15 }
          : { ...(subs[subIdx] || { title: '', estimated_minutes: 15 }) };
        current[field] = value;
        subs[subIdx] = current;
        return { ...act, params: { ...(act.params || {}), subtasks: subs } };
      });
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const addSubtask = (actIdx) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = prev.proposed_actions.map((act, i) => {
        if (i !== actIdx) return act;
        const subs = Array.isArray(act.params?.subtasks) ? [...act.params.subtasks] : [];
        subs.push({ title: 'Next small step', estimated_minutes: 10 });
        return { ...act, params: { ...(act.params || {}), subtasks: subs } };
      });
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const removeSubtask = (actIdx, subIdx) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = prev.proposed_actions.map((act, i) => {
        if (i !== actIdx) return act;
        const subs = (act.params?.subtasks || []).filter((_, sIdx) => sIdx !== subIdx);
        return { ...act, params: { ...(act.params || {}), subtasks: subs } };
      });
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const toggleActionIndex = (idx) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isPlanning) return;
    onSendPrompt(text);
    setInput('');
  };

  const handleCopy = async (artifact) => {
    try {
      await navigator.clipboard.writeText(
        artifact.content_markdown || JSON.stringify(artifact.content_json, null, 2)
      );
      setCopiedId(artifact.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const artifactIcon = (type) => {
    if (type === 'presentation_outline') return Presentation;
    if (type === 'email_draft') return Mail;
    return FileText;
  };

  const activeArtifact =
    selectedArtifact || (artifacts.length > 0 ? artifacts[0] : null);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Bot className="h-6 w-6 text-lime-neon" />
            AI Execution Agent
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Powered by Sarvam 105B reasoning, Saaras v4 voice input & Bulbul v3
            voice updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedModel}
            onChange={(e) => onSelectedModelChange?.(e.target.value)}
            aria-label="Sarvam reasoning model"
            className="rounded-xl bg-panel border border-purple-electric/35 px-3 py-1.5 text-xs text-purple-glow font-medium focus:outline-none"
          >
            {(availableChatModels.length > 0
              ? availableChatModels
              : [
                  { id: 'sarvam-105b', label: 'Sarvam 105B' },
                  { id: 'glm5.3-flash', label: 'GLM 5.3 Flash' },
                  { id: 'gemma4', label: 'Gemma 4 31B' }
                ]
            ).map((m) => (
              <option key={m.id} value={m.id}>
                Model: {m.label}
              </option>
            ))}
          </select>

          <select
            value={voiceLanguage}
            onChange={(e) => onVoiceLanguageChange?.(e.target.value)}
            aria-label="Voice language"
            className="rounded-xl bg-panel border border-white/15 px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="unknown">Voice: Auto-Detect</option>
            <option value="en-IN">Voice: English</option>
            <option value="hi-IN">Voice: Hindi</option>
            <option value="mr-IN">Voice: Marathi</option>
            <option value="hinglish">Voice: Hinglish</option>
          </select>

          <select
            value={voiceMode}
            onChange={(e) => onVoiceModeChange?.(e.target.value)}
            aria-label="Saaras STT mode"
            className="rounded-xl bg-panel border border-white/15 px-3 py-1.5 text-xs text-slate-200 focus:outline-none"
          >
            <option value="transcribe">Mic: Transcribe</option>
            <option value="translate">Mic: Translate → EN</option>
            <option value="codemix">Mic: Code-Mix</option>
          </select>

          <select
            value={voiceSpeaker}
            onChange={(e) => onVoiceSpeakerChange?.(e.target.value)}
            aria-label="Bulbul voice speaker"
            className="rounded-xl bg-panel border border-white/15 px-3 py-1.5 text-xs text-slate-200 capitalize focus:outline-none"
          >
            {(availableSpeakers.length > 0
              ? availableSpeakers
              : ['shubh', 'priya', 'ritu', 'rahul', 'kavya', 'dev']
            ).map((sp) => (
              <option key={sp} value={sp}>
                Speaker: {sp}
              </option>
            ))}
          </select>

          {isSpeaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-cyber/20 border border-blue-cyber/40 px-3 py-1.5 text-xs font-semibold text-blue-cyber"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop Voice
            </button>
          )}

          {!sarvamConfigured && (
            <div className="inline-flex items-center gap-2 rounded-xl bg-pink-pulse/10 border border-pink-pulse/30 px-3 py-2 text-xs text-pink-pulse">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Set SARVAM_API_KEY in .env for live Sarvam AI calls</span>
            </div>
          )}
        </div>
      </div>

      {/* Phase 3: Push-to-Talk Voice Commands + Text Fallback */}
      <div className="card-surface p-4 sm:p-5 space-y-3 border border-purple-electric/30">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isRunningVoiceCommand}
              onPointerDown={() => {
                if (isRecording || isRunningVoiceCommand) return;
                setPttHolding(true);
                onStartVoiceCommandRecording?.(voiceContextTaskId || null);
              }}
              onKeyDown={(e) => {
                if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                  e.preventDefault();
                  if (isRecording) {
                    setPttHolding(false);
                    onStopRecording?.();
                  } else {
                    onStartVoiceCommandRecording?.(voiceContextTaskId || null);
                  }
                }
              }}
              className={`select-none inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition border ${
                isRecording
                  ? 'bg-pink-pulse text-white border-pink-pulse shadow-glow-lime animate-pulse'
                  : 'bg-purple-electric/25 hover:bg-purple-electric/40 text-white border-purple-electric/50'
              } disabled:opacity-50`}
              title="Hold to speak a command in English, Hindi, or Marathi — release to run"
            >
              {isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Listening ({recordingSeconds}s) • Release to Send</span>
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4 text-lime-neon" />
                  <span>Hold to Talk (Voice Command)</span>
                </>
              )}
            </button>

            {isRecording && (
              <button
                type="button"
                onClick={() => {
                  setPttHolding(false);
                  onStopRecording?.();
                }}
                className="rounded-xl bg-panel border border-pink-pulse/40 px-3 py-2 text-[11px] font-semibold text-pink-pulse"
              >
                Stop &amp; Run
              </button>
            )}

            <select
              value={voiceContextTaskId}
              onChange={(e) => setVoiceContextTaskId(e.target.value)}
              aria-label="Target task for this task voice commands"
              className="rounded-xl bg-void border border-white/15 px-3 py-2 text-xs text-slate-200 max-w-[220px] focus:outline-none"
            >
              <option value="">Target Task: Auto (Ask if unclear)</option>
              {tasks
                .filter((t) => t.status !== 'done')
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!voiceFallbackText.trim() || isRunningVoiceCommand) return;
              onRunVoiceCommandText?.(voiceFallbackText, {
                contextTaskId: voiceContextTaskId || null
              });
            }}
            className="flex-1 flex items-center gap-2"
          >
            <input
              ref={voiceFallbackInputRef}
              type="text"
              value={voiceFallbackText}
              onChange={(e) => setVoiceFallbackText(e.target.value)}
              placeholder='Text fallback: e.g. "Move this task to tomorrow" or "I have only two hours"'
              className="flex-1 rounded-xl bg-void border border-white/15 focus:border-lime-neon focus:outline-none px-3.5 py-2 text-xs text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={isRunningVoiceCommand || !voiceFallbackText.trim()}
              className="shrink-0 rounded-xl bg-lime-neon hover:brightness-110 text-void font-bold text-xs px-3.5 py-2 transition disabled:opacity-40"
            >
              {isRunningVoiceCommand ? 'Running...' : 'Run Command'}
            </button>
          </form>
        </div>

        {/* Sample Voice Command Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] uppercase text-slate-400 mr-1">
            Try:
          </span>
          {SAMPLE_VOICE_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={isRunningVoiceCommand}
              onClick={() => {
                setVoiceFallbackText(cmd);
                onRunVoiceCommandText?.(cmd, {
                  contextTaskId: voiceContextTaskId || null
                });
              }}
              className="rounded-lg bg-panel hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 transition disabled:opacity-40"
            >
              {cmd}
            </button>
          ))}
        </div>

        {/* Mic Permission Denied Alert */}
        {micDenied && (
          <div className="rounded-xl bg-pink-pulse/15 border border-pink-pulse/40 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-pink-pulse">
            <MicOff className="h-4 w-4 shrink-0" />
            <span>
              Microphone permission denied — allow mic access in browser settings or type your command in the text fallback box above.
            </span>
          </div>
        )}

        {/* Voice Command Transcript + Spoken Reply + Clarification / Confirmation */}
        {isRunningVoiceCommand && (
          <div className="rounded-xl bg-void/70 border border-blue-cyber/30 px-3.5 py-2.5 text-xs font-mono text-blue-cyber">
            Processing via Sarvam Saaras + Sarvam 105B + Bulbul...
          </div>
        )}

        {voiceCommandResult && !isRunningVoiceCommand && (
          <div className="rounded-xl bg-void/80 border border-white/15 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-purple-electric/20 text-purple-glow border border-purple-electric/30 uppercase">
                  {voiceCommandResult.input_mode === 'audio' ? 'Saaras Voice' : 'Text Fallback'}
                </span>
                {voiceCommandResult.language_code && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-cyber/15 text-blue-cyber border border-blue-cyber/30">
                    {voiceCommandResult.language_code}
                  </span>
                )}
                {voiceCommandResult.intent && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/10 text-slate-300">
                    {voiceCommandResult.intent}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {voiceCommandResult.audioBase64 && (
                  <button
                    type="button"
                    onClick={() =>
                      onReplayVoiceAudio?.(
                        voiceCommandResult.audioBase64,
                        voiceCommandResult.mimeType || 'audio/wav'
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-lime-neon/15 border border-lime-neon/40 px-2.5 py-1 text-[11px] font-semibold text-lime-neon"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Replay Voice
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClearVoiceCommand}
                  className="text-slate-400 hover:text-white p-1"
                  title="Dismiss voice command card"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {voiceCommandResult.transcript && (
              <div className="text-xs text-slate-200">
                <span className="font-mono text-[10px] uppercase text-slate-400 mr-1.5">
                  Transcript:
                </span>
                <span className="font-semibold text-white">
                  &ldquo;{voiceCommandResult.transcript}&rdquo;
                </span>
              </div>
            )}

            {voiceCommandResult.status === 'silence' && (
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{voiceCommandResult.spoken_reply}</span>
              </div>
            )}

            {voiceCommandResult.status === 'error' && (
              <div className="flex items-center gap-2 text-xs text-pink-pulse">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{voiceCommandResult.error || 'Voice command failed. Try again or use text fallback.'}</span>
              </div>
            )}

            {voiceCommandResult.spoken_reply && voiceCommandResult.status !== 'silence' && (
              <p className="text-xs text-slate-200 bg-panel/80 border border-white/10 rounded-lg px-3 py-2">
                {voiceCommandResult.spoken_reply}
              </p>
            )}

            {voiceCommandResult.tts_warning && (
              <p className="font-mono text-[11px] text-amber-300">
                Audio note: {voiceCommandResult.tts_warning}
              </p>
            )}

            {voiceCommandResult.recommended_task && (
              <div className="rounded-lg bg-lime-neon/10 border border-lime-neon/35 px-3 py-2 text-xs text-slate-100">
                <span className="font-mono text-[10px] uppercase text-lime-neon block">
                  Recommended Next • {voiceCommandResult.recommended_task.priority}
                </span>
                <p className="font-semibold">{voiceCommandResult.recommended_task.title}</p>
                {voiceCommandResult.two_minute_action && (
                  <p className="text-slate-300 mt-0.5">
                    2-Min Start: {voiceCommandResult.two_minute_action}
                  </p>
                )}
              </div>
            )}

            {Array.isArray(voiceCommandResult.pending_tasks) &&
              voiceCommandResult.pending_tasks.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {voiceCommandResult.pending_tasks.map((pt) => (
                    <div
                      key={pt.id}
                      className="rounded-lg bg-panel border border-white/10 px-3 py-2 text-xs"
                    >
                      <p className="font-semibold text-white truncate">{pt.title}</p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {pt.priority} • {pt.due_display} • ~{pt.estimated_minutes}m
                      </p>
                    </div>
                  ))}
                </div>
              )}

            {voiceCommandResult.needs_clarification &&
              Array.isArray(voiceCommandResult.candidate_tasks) && (
                <div className="space-y-1.5 pt-1">
                  <p className="font-mono text-[10px] uppercase text-pink-pulse">
                    Clarify which task — click to continue:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {voiceCommandResult.candidate_tasks.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() =>
                          onRunVoiceCommandText?.(voiceCommandResult.transcript, {
                            clarifyTaskId: cand.id
                          })
                        }
                        className="rounded-lg bg-pink-pulse/15 hover:bg-pink-pulse/30 border border-pink-pulse/40 px-3 py-1.5 text-xs font-semibold text-white transition"
                      >
                        {cand.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {voiceCommandResult.requires_confirmation &&
              voiceCommandResult.status === 'pending_confirmation' && (
                <div className="rounded-lg bg-lime-neon/10 border border-lime-neon/40 px-3 py-2 text-xs text-lime-neon font-medium">
                  No tasks were modified yet — review and approve the Action Plan below to confirm this change.
                </div>
              )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left/Main Column: Conversation + Approval Plan + Input */}
        <div className="xl:col-span-7 flex flex-col card-surface overflow-hidden min-h-[540px]">
          {/* Messages Feed */}
          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[480px]">
            {messages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-6 text-center my-8">
                <Sparkles className="h-7 w-7 text-purple-glow mx-auto mb-2.5" />
                <p className="font-display text-base font-bold text-white">
                  What are we knocking out today?
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
                  Type or speak a messy brain dump. I&apos;ll extract tasks,
                  set priorities, propose tools (notes, slides, emails), and wait
                  for your green light before executing.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-purple-electric/25 border border-purple-electric/40 text-white'
                        : 'bg-panel border border-white/10 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        {msg.role === 'user' ? 'You' : 'ProcrastiNATION Agent'}
                      </span>
                      {msg.role !== 'user' && (
                        <button
                          type="button"
                          onClick={() => onSpeakText(msg.content)}
                          disabled={isSpeaking}
                          className="text-slate-400 hover:text-lime-neon transition disabled:opacity-40"
                          title="Read aloud with Sarvam Bulbul"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              ))
            )}

            {/* Pending Plan Approval Card */}
            {activePlan && activePlan.status === 'pending_approval' && draftPlan && (
              <div className="rounded-2xl bg-elevated/90 border border-lime-neon/40 p-4 sm:p-5 space-y-4 shadow-glow-lime">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-lime-neon">
                      ACTION PLAN • AWAITING APPROVAL
                    </span>
                    {isEditingPlan ? (
                      <input
                        type="text"
                        value={draftPlan.summary}
                        onChange={(e) =>
                          setDraftPlan((p) => ({ ...p, summary: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg bg-void border border-white/20 px-3 py-1.5 text-sm font-bold text-white focus:border-lime-neon focus:outline-none"
                      />
                    ) : (
                      <h3 className="font-display text-base font-bold text-white mt-0.5">
                        {draftPlan.summary}
                      </h3>
                    )}
                    {activePlan.calibration_note && (
                      <p className="mt-1 font-mono text-[11px] text-blue-cyber">
                        Calibrated: {activePlan.calibration_note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditingPlan((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-panel hover:bg-white/10 border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition"
                  >
                    <Pencil className="h-3 w-3 text-blue-cyber" />
                    <span>{isEditingPlan ? 'Done Editing' : 'Edit Plan'}</span>
                  </button>
                </div>

                {/* Proposed Schedule */}
                {draftPlan.suggested_schedule?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-mono uppercase text-slate-400">
                      Suggested Schedule
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {draftPlan.suggested_schedule.map((slot, i) => (
                        <div
                          key={i}
                          className="rounded-lg bg-void/70 border border-white/10 px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-blue-cyber">
                            {slot.time_block}
                          </span>
                          <p className="text-slate-200 font-medium mt-0.5">
                            {slot.focus}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Proposed Tool Actions */}
                <div className="space-y-2">
                  <p className="text-[11px] font-mono uppercase text-slate-400">
                    Proposed Tool Executions ({selectedIndices.length}/
                    {draftPlan.proposed_actions?.length || 0} selected)
                  </p>
                  {draftPlan.proposed_actions?.map((action, idx) => {
                    const checked = selectedIndices.includes(idx);
                    const subs = Array.isArray(action.params?.subtasks)
                      ? action.params.subtasks
                      : [];
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl bg-void/80 border p-3 transition ${
                          checked ? 'border-purple-electric/40' : 'border-white/10 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleActionIndex(idx)}
                            className="mt-1 h-4 w-4 accent-lime-neon rounded cursor-pointer"
                          />
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-purple-electric/20 text-purple-glow border border-purple-electric/30">
                                {action.tool}
                              </span>
                              {action.requiresExplicitApproval && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-pink-pulse/15 text-pink-pulse border border-pink-pulse/30">
                                  NEEDS APPROVAL
                                </span>
                              )}
                              {!isEditingPlan && action.params?.priority && (
                                <PriorityBadge priority={action.params.priority} />
                              )}
                              {!isEditingPlan && action.params?.estimated_minutes && (
                                <span className="font-mono text-[10px] text-slate-400">
                                  ~{action.params.estimated_minutes}m
                                </span>
                              )}
                              {!isEditingPlan && action.params?.deadline !== undefined && (() => {
                                const isOverdue =
                                  action.params.deadline_is_overdue ||
                                  (action.params.due_at &&
                                    new Date(action.params.due_at).getTime() < Date.now());
                                return (
                                  <span
                                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                                      action.params.deadline === 'not found'
                                        ? 'bg-white/5 text-slate-400 border-white/15'
                                        : isOverdue
                                        ? 'bg-pink-pulse/25 text-pink-pulse border-pink-pulse/60 font-bold'
                                        : action.params.deadline_needs_review
                                        ? 'bg-pink-pulse/15 text-pink-pulse border-pink-pulse/35'
                                        : 'bg-blue-cyber/10 text-blue-cyber border-blue-cyber/30'
                                    }`}
                                  >
                                    {action.params.deadline === 'not found'
                                      ? 'Deadline: Not Found'
                                      : `${isOverdue ? 'OVERDUE (Deadline Passed) • ' : ''}${
                                          action.params.deadline_raw &&
                                          action.params.deadline_type === 'relative'
                                            ? `${
                                                action.params.deadline_ambiguous
                                                  ? 'Ambiguous Phrase'
                                                  : 'Relative Phrase'
                                              } "${action.params.deadline_raw}" → ${
                                                action.params.deadline_display ||
                                                `${action.params.deadline_weekday || ''} ${new Date(
                                                  action.params.due_at
                                                ).toLocaleString()}`
                                              }`
                                            : `Due: ${
                                                action.params.deadline_display ||
                                                new Date(
                                                  action.params.due_at || action.params.deadline
                                                ).toLocaleString()
                                              }`
                                        }`}
                                  </span>
                                );
                              })()}
                              {!isEditingPlan && action.params?.source_text && (
                                <span
                                  title="Checks only whether the quoted text appears in the extracted PDF text — always verify dates and priorities."
                                  className={`inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                                    action.params.source_verified
                                      ? 'bg-lime-neon/10 text-lime-neon border-lime-neon/35'
                                      : 'bg-pink-pulse/15 text-pink-pulse border-pink-pulse/35'
                                  }`}
                                >
                                  <ShieldCheck className="h-3 w-3" />
                                  {action.params.source_verified
                                    ? 'Quote in PDF'
                                    : 'Quote Not Matched'}
                                </span>
                              )}
                            </div>

                            {isEditingPlan ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={
                                    action.tool === 'create_task'
                                      ? action.params?.title || ''
                                      : action.description || ''
                                  }
                                  onChange={(e) =>
                                    action.tool === 'create_task'
                                      ? updateActionParam(idx, 'title', e.target.value)
                                      : updateActionField(idx, 'description', e.target.value)
                                  }
                                  className="w-full rounded-lg bg-panel border border-white/15 px-2.5 py-1.5 text-xs text-white focus:border-lime-neon focus:outline-none"
                                />

                                {action.tool === 'create_task' && (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <select
                                      value={action.params?.priority || 'medium'}
                                      onChange={(e) =>
                                        updateActionParam(idx, 'priority', e.target.value)
                                      }
                                      className="rounded-lg bg-panel border border-white/15 px-2 py-1 text-[11px] text-slate-200"
                                    >
                                      <option value="critical">Critical</option>
                                      <option value="high">High</option>
                                      <option value="medium">Medium</option>
                                      <option value="low">Low</option>
                                    </select>
                                    <input
                                      type="number"
                                      min={5}
                                      max={600}
                                      value={action.params?.estimated_minutes || 30}
                                      onChange={(e) =>
                                        updateActionParam(
                                          idx,
                                          'estimated_minutes',
                                          Number(e.target.value) || 30
                                        )
                                      }
                                      className="rounded-lg bg-panel border border-white/15 px-2 py-1 text-[11px] text-slate-200 font-mono"
                                      title="Estimated minutes"
                                    />
                                    <input
                                      type="datetime-local"
                                      value={
                                        action.params?.due_at
                                          ? new Date(action.params.due_at)
                                              .toISOString()
                                              .slice(0, 16)
                                          : ''
                                      }
                                      onChange={(e) =>
                                        updateActionParam(
                                          idx,
                                          'due_at',
                                          e.target.value
                                            ? new Date(e.target.value).toISOString()
                                            : null
                                        )
                                      }
                                      className="rounded-lg bg-panel border border-white/15 px-2 py-1 text-[11px] text-slate-200"
                                    />
                                  </div>
                                )}

                                {(action.tool === 'create_task' ||
                                  action.tool === 'break_into_subtasks') && (
                                  <div className="space-y-1.5 pl-2 border-l border-white/10">
                                    {subs.map((sub, sIdx) => {
                                      const sTitle =
                                        typeof sub === 'string' ? sub : sub.title || '';
                                      const sMin =
                                        typeof sub === 'object'
                                          ? sub.estimated_minutes || 15
                                          : 15;
                                      return (
                                        <div key={sIdx} className="flex items-center gap-1.5">
                                          <input
                                            type="text"
                                            value={sTitle}
                                            onChange={(e) =>
                                              updateSubtask(idx, sIdx, 'title', e.target.value)
                                            }
                                            className="flex-1 rounded bg-panel border border-white/10 px-2 py-1 text-[11px] text-slate-200"
                                          />
                                          <input
                                            type="number"
                                            min={2}
                                            max={240}
                                            value={sMin}
                                            onChange={(e) =>
                                              updateSubtask(
                                                idx,
                                                sIdx,
                                                'estimated_minutes',
                                                Number(e.target.value) || 10
                                              )
                                            }
                                            className="w-14 rounded bg-panel border border-white/10 px-1.5 py-1 text-[11px] font-mono text-slate-300"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => removeSubtask(idx, sIdx)}
                                            className="p-1 text-slate-400 hover:text-pink-pulse"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </button>
                                        </div>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      onClick={() => addSubtask(idx)}
                                      className="inline-flex items-center gap-1 text-[11px] text-lime-neon hover:underline"
                                    >
                                      <Plus className="h-3 w-3" /> Add subtask
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <p className="text-xs font-semibold text-white">
                                  {action.description || action.params?.title || action.tool}
                                </p>
                                {action.params?.source_text && (
                                  <p className="text-[11px] italic text-slate-400 border-l-2 border-purple-electric/40 pl-2">
                                    &ldquo;{action.params.source_text}&rdquo;
                                  </p>
                                )}
                                {subs.length > 0 && (
                                  <p className="text-[11px] text-slate-400">
                                    Subtasks:{' '}
                                    {subs
                                      .map((s) =>
                                        typeof s === 'string'
                                          ? s
                                          : `${s.title} (${s.estimated_minutes || 15}m)`
                                      )
                                      .join(' • ')}
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Approval Buttons */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isExecuting || selectedIndices.length === 0}
                    onClick={() =>
                      onApprovePlan(activePlan.id, selectedIndices, draftPlan)
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-xs px-4 py-2.5 transition disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      {isExecuting
                        ? 'Executing tools...'
                        : `Approve & Execute (${selectedIndices.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={() => onRejectPlan(activePlan.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-panel hover:bg-white/10 border border-white/15 text-slate-300 text-xs font-semibold px-3.5 py-2.5 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Dismiss</span>
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Or reply below to tweak this plan first.
                  </span>
                </div>
              </div>
            )}

            {isPlanning && (
              <div className="flex items-center gap-2.5 text-xs text-blue-cyber font-mono px-2">
                <span className="h-2 w-2 rounded-full bg-blue-cyber animate-ping" />
                Sarvam 105B is breaking down your tasks and drafting a plan...
              </div>
            )}

            {isUploadingPdf && (
              <div className="flex items-center gap-2.5 text-xs text-lime-neon font-mono px-2">
                <span className="h-2 w-2 rounded-full bg-lime-neon animate-ping" />
                Sarvam Vision is parsing your PDF and extracting verifiable tasks...
              </div>
            )}
          </div>

          {/* Bottom Composer + Voice + PDF Upload Controls */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-white/10 p-3.5 bg-panel/60 flex items-center gap-2.5"
          >
            {onUploadPdf && (
              <label
                title="Upload Assignment / Syllabus / Timetable PDF"
                className={`shrink-0 h-11 px-3 rounded-xl flex items-center justify-center gap-1.5 border cursor-pointer transition ${
                  isUploadingPdf
                    ? 'bg-purple-electric/30 text-white border-purple-electric animate-pulse'
                    : 'bg-elevated hover:bg-purple-electric/25 text-purple-glow border-white/15'
                }`}
              >
                <FileUp className="h-4 w-4" />
                <span className="hidden sm:inline text-xs font-semibold">PDF</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={isUploadingPdf}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadPdf(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <button
              type="button"
              onClick={isRecording ? onStopRecording : onStartRecording}
              disabled={isTranscribing}
              title={isRecording ? 'Stop recording' : 'Speak with Sarvam Saaras'}
              className={`shrink-0 h-11 px-3 rounded-xl flex items-center justify-center gap-1.5 border transition ${
                isRecording
                  ? 'bg-pink-pulse text-void border-pink-pulse animate-pulse font-mono text-xs font-bold'
                  : 'bg-elevated hover:bg-purple-electric/25 text-slate-200 border-white/15 w-11 px-0'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>{recordingSeconds}s</span>
                </>
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isTranscribing
                  ? 'Transcribing voice via Sarvam Saaras...'
                  : 'Tell ProcrastiNATION what to plan, tweak, or execute...'
              }
              className="flex-1 rounded-xl bg-void border border-white/15 focus:border-purple-electric focus:outline-none px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />

            <button
              type="submit"
              disabled={isPlanning || !input.trim()}
              className="shrink-0 h-11 px-4 rounded-xl bg-purple-electric hover:bg-purple-bright text-white font-semibold text-xs inline-flex items-center gap-1.5 transition disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>

        {/* Right Column: Executed Artifacts Vault */}
        <div className="xl:col-span-5 card-surface p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold text-white">
              Generated Outputs
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              {artifacts.length} ARTIFACTS
            </span>
          </div>

          {artifacts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 p-8 text-center">
              <FileText className="h-7 w-7 text-slate-500 mb-2" />
              <p className="text-sm font-semibold text-slate-300">
                No generated artifacts yet
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                When you approve a plan with study notes, presentation outlines,
                or email drafts, the real generated outputs appear here.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {artifacts.map((art) => {
                  const Icon = artifactIcon(art.type);
                  const selected = activeArtifact?.id === art.id;
                  return (
                    <button
                      key={art.id}
                      onClick={() => setSelectedArtifact(art)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                        selected
                          ? 'bg-purple-electric/20 text-white border-purple-electric/50'
                          : 'bg-panel text-slate-400 border-white/10 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 text-lime-neon" />
                      <span className="max-w-[140px] truncate">{art.title}</span>
                    </button>
                  );
                })}
              </div>

              {activeArtifact && (
                <div className="card-panel p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-blue-cyber">
                          {activeArtifact.type.replace('_', ' ')} •{' '}
                          {activeArtifact.status}
                        </span>
                        <h3 className="font-display text-sm font-bold text-white">
                          {activeArtifact.title}
                        </h3>
                      </div>
                      <button
                        onClick={() => handleCopy(activeArtifact)}
                        className="p-1.5 rounded-lg bg-elevated text-slate-300 hover:text-lime-neon transition"
                        title="Copy content"
                      >
                        {copiedId === activeArtifact.id ? (
                          <CheckCircle2 className="h-4 w-4 text-lime-neon" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2 max-h-[300px] overflow-y-auto rounded-lg bg-void/80 border border-white/10 p-3 text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {activeArtifact.content_markdown}
                    </div>

                    {onTranslateArtifact && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                        <Languages className="h-3.5 w-3.5 text-purple-glow" />
                        <select
                          value={translateTarget}
                          onChange={(e) => setTranslateTarget(e.target.value)}
                          aria-label="Translate artifact target language"
                          className="rounded-lg bg-void border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none"
                        >
                          <option value="hi-IN">Hindi (hi-IN)</option>
                          <option value="mr-IN">Marathi (mr-IN)</option>
                          <option value="en-IN">English (en-IN)</option>
                          <option value="ta-IN">Tamil (ta-IN)</option>
                          <option value="te-IN">Telugu (te-IN)</option>
                          <option value="bn-IN">Bengali (bn-IN)</option>
                          <option value="gu-IN">Gujarati (gu-IN)</option>
                        </select>
                        <button
                          type="button"
                          disabled={translating}
                          onClick={async () => {
                            setTranslating(true);
                            try {
                              const created = await onTranslateArtifact(
                                activeArtifact.id,
                                translateTarget
                              );
                              if (created) setSelectedArtifact(created);
                            } finally {
                              setTranslating(false);
                            }
                          }}
                          className="rounded-lg bg-purple-electric/20 hover:bg-purple-electric/35 border border-purple-electric/40 px-2.5 py-1 text-[11px] font-semibold text-purple-glow transition disabled:opacity-50"
                        >
                          {translating ? 'Translating...' : 'Translate Output'}
                        </button>
                      </div>
                    )}
                  </div>

                  {activeArtifact.type === 'email_draft' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                      <a
                        href={`mailto:${encodeURIComponent(
                          activeArtifact.content_json?.to || ''
                        )}?subject=${encodeURIComponent(
                          activeArtifact.content_json?.subject || activeArtifact.title
                        )}&body=${encodeURIComponent(
                          activeArtifact.content_json?.body || activeArtifact.content_markdown || ''
                        )}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-cyber/20 border border-blue-cyber/40 px-3 py-1.5 text-xs font-semibold text-blue-cyber hover:bg-blue-cyber/30 transition"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Open in Mail App
                      </a>
                      {activeArtifact.status === 'draft' && onApproveArtifactEmail && (
                        <button
                          type="button"
                          onClick={() => onApproveArtifactEmail(activeArtifact.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-lime-neon/15 border border-lime-neon/40 px-3 py-1.5 text-xs font-semibold text-lime-neon hover:bg-lime-neon/25 transition"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve & Mark Ready
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
