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
  isSpeaking = false,
  recordingSeconds = 0,
  micDenied = false,
  isRunningVoiceCommand = false,
  voiceCommandResult = null,
  sarvamConfigured = false,
  onSendPrompt,
  onUploadPdf,
  onApprovePlan,
  onRejectPlan,
  onStopRecording,
  onStartVoiceCommandRecording,
  onRunVoiceCommandText,
  onClearVoiceCommand,
  onReplayVoiceAudio,
  onSpeakText,
  onStopSpeaking,
  onSpeakDailyBrief,
  onApproveArtifactEmail,
  onTranslateArtifact
}) {
  const [unifiedInput, setUnifiedInput] = useState('');
  const [voiceContextTaskId, setVoiceContextTaskId] = useState('');
  const [pttHolding, setPttHolding] = useState(false);
  const unifiedInputRef = useRef(null);

  const [selectedArtifact, setSelectedArtifact] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [translateTarget, setTranslateTarget] = useState('hi-IN');

  const [selectedIndices, setSelectedIndices] = useState([]);
  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [draftPlan, setDraftPlan] = useState(null);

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
      unifiedInputRef.current?.focus();
    }
  }, [micDenied]);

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

  const activeArtifact =
    (selectedArtifact && artifacts.find((a) => a.id === selectedArtifact.id)) ||
    artifacts[0] ||
    null;

  const toggleActionIndex = (idx) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const updateActionField = (idx, field, val) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = [...prev.proposed_actions];
      nextActions[idx] = { ...nextActions[idx], [field]: val };
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const updateActionParam = (idx, paramKey, val) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = [...prev.proposed_actions];
      nextActions[idx] = {
        ...nextActions[idx],
        params: { ...(nextActions[idx].params || {}), [paramKey]: val }
      };
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const updateSubtask = (idx, subIdx, field, val) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = [...prev.proposed_actions];
      const existingSubs = [...(nextActions[idx].params?.subtasks || [])];
      existingSubs[subIdx] = { ...existingSubs[subIdx], [field]: val };
      nextActions[idx] = {
        ...nextActions[idx],
        params: { ...(nextActions[idx].params || {}), subtasks: existingSubs }
      };
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const addSubtask = (idx) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = [...prev.proposed_actions];
      const existingSubs = [...(nextActions[idx].params?.subtasks || [])];
      existingSubs.push({ title: 'Next step', estimated_minutes: 15 });
      nextActions[idx] = {
        ...nextActions[idx],
        params: { ...(nextActions[idx].params || {}), subtasks: existingSubs }
      };
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const removeSubtask = (idx, subIdx) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      const nextActions = [...prev.proposed_actions];
      const existingSubs = [...(nextActions[idx].params?.subtasks || [])];
      existingSubs.splice(subIdx, 1);
      nextActions[idx] = {
        ...nextActions[idx],
        params: { ...(nextActions[idx].params || {}), subtasks: existingSubs }
      };
      return { ...prev, proposed_actions: nextActions };
    });
  };

  const handlePlanSubmit = (e) => {
    e.preventDefault();
    const trimmed = unifiedInput.trim();
    if (!trimmed || isPlanning || isRunningVoiceCommand) return;
    onSendPrompt(trimmed);
    setUnifiedInput('');
  };

  const handleRunUnifiedAsCommand = () => {
    const trimmed = unifiedInput.trim();
    if (!trimmed || isRunningVoiceCommand || isPlanning) return;
    onRunVoiceCommandText?.(trimmed, {
      contextTaskId: voiceContextTaskId || null
    });
  };

  const handleCopy = async (artifact) => {
    try {
      await navigator.clipboard.writeText(artifact.content_markdown || '');
      setCopiedId(artifact.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const artifactIcon = (type) => {
    if (type === 'presentation_outline') return Presentation;
    if (type === 'email_draft') return Mail;
    return FileText;
  };

  const pendingTasks = tasks.filter((t) => t.status !== 'done');

  return (
    <div className="space-y-5">
      {/* Clean Editorial Header (settings moved to Settings tab) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-editorial text-4xl sm:text-5xl tracking-[0.02em] uppercase text-[#F5EFE6]">
            AI Agent
          </h1>
          <p className="text-xs sm:text-sm text-[#B6ACA0]">
            Review proposed tasks, micro-steps, schedules, and drafts — nothing
            saves until you approve.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSpeakDailyBrief && (
            <button
              type="button"
              disabled={isSpeaking}
              onClick={onSpeakDailyBrief}
              className="pn-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-45"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#D9822B]" />
              <span>{isSpeaking ? 'Speaking...' : 'Hear Daily Brief'}</span>
            </button>
          )}
          {isSpeaking && (
            <button
              type="button"
              onClick={onStopSpeaking}
              className="pn-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs border-[#D9822B]/50"
            >
              <Square className="h-3 w-3 fill-current text-[#D9822B]" />
              <span>Stop Voice</span>
            </button>
          )}
          {!sarvamConfigured && (
            <span className="inline-flex items-center gap-1.5 rounded-sm bg-[#3A1611] border border-[#E8846B]/45 px-3 py-2 text-xs text-[#F5CFC6]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Set SARVAM_API_KEY in .env</span>
            </span>
          )}
        </div>
      </div>

      {/* Voice Command Live Transcript / Clarification / Error Banner */}
      {(micDenied || isRunningVoiceCommand || voiceCommandResult) && (
        <div className="pn-surface p-4 space-y-2.5">
          {micDenied && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-[#F5CFC6] bg-[#3A1611] border border-[#E8846B]/50 px-3 py-2 rounded-sm"
            >
              <MicOff className="h-4 w-4 shrink-0 text-[#E8846B]" />
              <span>
                Microphone permission denied — allow mic access or type in the
                input bar below.
              </span>
            </div>
          )}

          {isRunningVoiceCommand && (
            <p className="font-mono text-xs text-[#D9822B]">
              Processing via Sarvam Saaras + 105B + Bulbul...
            </p>
          )}

          {voiceCommandResult && !isRunningVoiceCommand && (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-sm bg-[#231F1B] text-[#DFD7CA] border border-[#F5EFE6]/15 uppercase">
                    {voiceCommandResult.input_mode === 'audio' ? 'Voice' : 'Command'}
                  </span>
                  {voiceCommandResult.language_code && (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-sm bg-[#1A1714] text-[#D9822B] border border-[#D9822B]/35">
                      {voiceCommandResult.language_code}
                    </span>
                  )}
                  {voiceCommandResult.intent && (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-sm bg-[#1A1714] text-[#B6ACA0]">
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
                      className="pn-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      <Volume2 className="h-3 w-3 text-[#D9822B]" />
                      <span>Replay</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClearVoiceCommand}
                    aria-label="Dismiss voice result"
                    className="text-[#877D71] hover:text-[#F5EFE6] p-1"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {voiceCommandResult.transcript && (
                <p className="text-[#F5EFE6]">
                  <span className="font-mono text-[10px] uppercase text-[#877D71] mr-1.5">
                    Transcript:
                  </span>
                  &ldquo;{voiceCommandResult.transcript}&rdquo;
                </p>
              )}

              {voiceCommandResult.status === 'silence' && (
                <p className="flex items-center gap-2 text-[#E8846B]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{voiceCommandResult.spoken_reply}</span>
                </p>
              )}

              {voiceCommandResult.status === 'error' && (
                <p role="alert" className="text-[#E8846B]">
                  {voiceCommandResult.error}
                </p>
              )}

              {voiceCommandResult.spoken_reply &&
                voiceCommandResult.status !== 'silence' && (
                  <p className="pn-panel px-3 py-2 text-[#DFD7CA]">
                    {voiceCommandResult.spoken_reply}
                  </p>
                )}

              {voiceCommandResult.needs_clarification &&
                Array.isArray(voiceCommandResult.candidate_tasks) && (
                  <div className="space-y-1.5 pt-1">
                    <p className="font-mono text-[10px] uppercase text-[#D9822B]">
                      Which task? Click to select:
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
                          className="pn-btn-secondary px-3 py-1.5 text-xs"
                        >
                          {cand.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {voiceCommandResult.recommended_task && (
                <div className="pn-panel border-[#D9822B]/40 p-2.5">
                  <span className="font-mono text-[10px] uppercase text-[#D9822B]">
                    Next • {voiceCommandResult.recommended_task.priority}
                  </span>
                  <p className="font-semibold text-[#F5EFE6]">
                    {voiceCommandResult.recommended_task.title}
                  </p>
                  {voiceCommandResult.two_minute_action && (
                    <p className="text-[#B6ACA0] mt-0.5">
                      2-Min Move: {voiceCommandResult.two_minute_action}
                    </p>
                  )}
                </div>
              )}

              {voiceCommandResult.requires_confirmation &&
                voiceCommandResult.status === 'pending_confirmation' && (
                  <p className="text-xs text-[#D9822B] font-medium">
                    Confirm the pending action plan below before saving changes.
                  </p>
                )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Conversation + Pending Plan + Single Merged Composer */}
        <div className="xl:col-span-7 flex flex-col pn-surface overflow-hidden min-h-[540px]">
          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[480px]">
            {messages.length === 0 && !activePlan ? (
              <div className="border border-[#F5EFE6]/12 rounded-sm p-6 text-center my-6">
                <Bot className="h-6 w-6 text-[#D9822B] mx-auto mb-2" />
                <p className="font-sans text-sm font-semibold text-[#F5EFE6]">
                  Describe what you need done or upload a PDF
                </p>
                <p className="mt-1 text-xs text-[#B6ACA0] max-w-md mx-auto">
                  The agent breaks down tasks, schedules time blocks, drafts
                  notes or outlines, and waits for your approval before saving.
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
                    className={`max-w-[88%] rounded-sm px-4 py-3 text-sm leading-relaxed border ${
                      msg.role === 'user'
                        ? 'bg-[#231F1B] border-[#D9822B]/35 text-[#F5EFE6]'
                        : 'bg-[#1A1714] border-[#F5EFE6]/12 text-[#DFD7CA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#877D71]">
                        {msg.role === 'user' ? 'You' : 'ProcrastiNATION'}
                      </span>
                      {msg.role !== 'user' && (
                        <button
                          type="button"
                          onClick={() => onSpeakText(msg.content)}
                          disabled={isSpeaking}
                          aria-label="Read message aloud"
                          className="text-[#877D71] hover:text-[#D9822B] transition disabled:opacity-40"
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
              <div className="rounded-sm bg-[#1A1714] border border-[#D9822B]/65 p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#D9822B]">
                      ACTION PLAN • AWAITING APPROVAL
                    </span>
                    {isEditingPlan ? (
                      <input
                        type="text"
                        value={draftPlan.summary}
                        onChange={(e) =>
                          setDraftPlan((p) => ({ ...p, summary: e.target.value }))
                        }
                        className="pn-input mt-1 w-full px-3 py-1.5 text-sm font-semibold"
                      />
                    ) : (
                      <h2 className="font-sans text-base font-semibold text-[#F5EFE6] mt-0.5">
                        {draftPlan.summary}
                      </h2>
                    )}
                    {activePlan.calibration_note && (
                      <p className="mt-1 font-mono text-[11px] text-[#B6ACA0]">
                        Calibrated: {activePlan.calibration_note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditingPlan((v) => !v)}
                    className="pn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px]"
                  >
                    <Pencil className="h-3 w-3 text-[#D9822B]" />
                    <span>{isEditingPlan ? 'Done Editing' : 'Edit Plan'}</span>
                  </button>
                </div>

                {draftPlan.suggested_schedule?.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-mono uppercase text-[#877D71]">
                      Suggested Schedule
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {draftPlan.suggested_schedule.map((slot, i) => (
                        <div
                          key={i}
                          className="rounded-sm bg-[#0B0A09] border border-[#F5EFE6]/12 px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-[#D9822B]">
                            {slot.time_block}
                          </span>
                          <p className="text-[#F5EFE6] mt-0.5">{slot.focus}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-[11px] font-mono uppercase text-[#877D71]">
                    Proposed Actions ({selectedIndices.length}/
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
                        className={`rounded-sm bg-[#0B0A09] border p-3 transition ${
                          checked
                            ? 'border-[#D9822B]/40'
                            : 'border-[#F5EFE6]/10 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleActionIndex(idx)}
                            className="mt-1 h-4 w-4 accent-[#D9822B] cursor-pointer"
                          />
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-[#231F1B] text-[#DFD7CA] border border-[#F5EFE6]/15">
                                {action.tool}
                              </span>
                              {action.requiresExplicitApproval && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-[#3A1611] text-[#F5CFC6] border border-[#E8846B]/45">
                                  CONFIRM REQUIRED
                                </span>
                              )}
                              {!isEditingPlan && action.params?.priority && (
                                <PriorityBadge priority={action.params.priority} />
                              )}
                              {!isEditingPlan && action.params?.estimated_minutes && (
                                <span className="font-mono text-[10px] text-[#B6ACA0]">
                                  ~{action.params.estimated_minutes}m
                                </span>
                              )}
                              {!isEditingPlan &&
                                action.params?.deadline !== undefined &&
                                (() => {
                                  const isOverdue =
                                    action.params.deadline_is_overdue ||
                                    (action.params.due_at &&
                                      new Date(action.params.due_at).getTime() <
                                        Date.now());
                                  return (
                                    <span
                                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-sm border ${
                                        action.params.deadline === 'not found'
                                          ? 'bg-[#1A1714] text-[#877D71] border-[#F5EFE6]/15'
                                          : isOverdue
                                          ? 'bg-[#3A1611] text-[#F5CFC6] border-[#E8846B]/60 font-bold'
                                          : action.params.deadline_needs_review
                                          ? 'bg-[#D9822B]/15 text-[#E5923C] border-[#D9822B]/45'
                                          : 'bg-[#1A1714] text-[#DFD7CA] border-[#F5EFE6]/20'
                                      }`}
                                    >
                                      {action.params.deadline === 'not found'
                                        ? 'Deadline: Not Found'
                                        : `${isOverdue ? 'OVERDUE • ' : ''}${
                                            action.params.deadline_raw &&
                                            action.params.deadline_type === 'relative'
                                              ? `${
                                                  action.params.deadline_ambiguous
                                                    ? 'Ambiguous'
                                                    : 'Relative'
                                                } "${action.params.deadline_raw}" → ${
                                                  action.params.deadline_display ||
                                                  new Date(
                                                    action.params.due_at
                                                  ).toLocaleString()
                                                }`
                                              : `Due: ${
                                                  action.params.deadline_display ||
                                                  new Date(
                                                    action.params.due_at ||
                                                      action.params.deadline
                                                  ).toLocaleString()
                                                }`
                                          }`}
                                    </span>
                                  );
                                })()}
                              {!isEditingPlan && action.params?.source_text && (
                                <span
                                  className={`inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded-sm border ${
                                    action.params.source_verified
                                      ? 'bg-[#1C2418] text-[#B7CE9E] border-[#8FA876]/40'
                                      : 'bg-[#3A1611] text-[#F5CFC6] border-[#E8846B]/45'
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
                                  className="pn-input w-full px-2.5 py-1.5 text-xs"
                                />

                                {action.tool === 'create_task' && (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <select
                                      value={action.params?.priority || 'medium'}
                                      onChange={(e) =>
                                        updateActionParam(idx, 'priority', e.target.value)
                                      }
                                      className="pn-input px-2 py-1 text-[11px]"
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
                                      className="pn-input px-2 py-1 text-[11px] font-mono"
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
                                      onChange={(e) => {
                                        const val = e.target.value
                                          ? new Date(e.target.value).toISOString()
                                          : null;
                                        updateActionParam(idx, 'due_at', val);
                                        updateActionParam(idx, 'deadline', val || 'not found');
                                        updateActionParam(idx, 'deadline_raw', val || 'edited');
                                        updateActionParam(idx, 'deadline_display', null);
                                        updateActionParam(idx, 'deadline_is_overdue', false);
                                      }}
                                      className="pn-input px-2 py-1 text-[11px]"
                                    />
                                  </div>
                                )}

                                {subs.length > 0 && (
                                  <div className="pl-2 border-l border-[#F5EFE6]/15 space-y-1.5">
                                    {subs.map((s, sIdx) => (
                                      <div key={sIdx} className="flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          value={s.title || ''}
                                          onChange={(e) =>
                                            updateSubtask(idx, sIdx, 'title', e.target.value)
                                          }
                                          className="pn-input flex-1 px-2 py-1 text-[11px]"
                                        />
                                        <input
                                          type="number"
                                          min={5}
                                          max={180}
                                          value={s.estimated_minutes || 15}
                                          onChange={(e) =>
                                            updateSubtask(
                                              idx,
                                              sIdx,
                                              'estimated_minutes',
                                              Number(e.target.value) || 15
                                            )
                                          }
                                          className="pn-input w-14 px-1.5 py-1 text-[11px] font-mono"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => removeSubtask(idx, sIdx)}
                                          className="text-[#877D71] hover:text-[#E8846B] p-1"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => addSubtask(idx)}
                                      className="inline-flex items-center gap-1 text-[11px] text-[#D9822B] hover:underline"
                                    >
                                      <Plus className="h-3 w-3" /> Add Subtask
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div>
                                <p className="text-xs font-medium text-[#F5EFE6]">
                                  {action.description}
                                </p>
                                {action.params?.source_text &&
                                  action.params.source_text !== 'not provided' && (
                                    <p className="mt-1 font-mono text-[10px] text-[#877D71] truncate">
                                      Source: &ldquo;{action.params.source_text}&rdquo;
                                    </p>
                                  )}
                                {subs.length > 0 && (
                                  <p className="mt-1 text-[11px] text-[#B6ACA0]">
                                    Steps: {subs.map((s) => `${s.title} (${s.estimated_minutes}m)`).join(' • ')}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isExecuting || selectedIndices.length === 0}
                    onClick={() =>
                      onApprovePlan(
                        activePlan.id,
                        selectedIndices,
                        isEditingPlan || draftPlan !== activePlan ? draftPlan : null
                      )
                    }
                    className="pn-btn-primary inline-flex items-center gap-2 text-xs px-4 py-2.5 disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    <span>
                      {isExecuting ? 'Executing...' : 'Approve & Execute Selected'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isExecuting}
                    onClick={() => onRejectPlan(activePlan.id)}
                    className="pn-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs text-[#B6ACA0] hover:text-[#E8846B]"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            )}

            {(isPlanning || isUploadingPdf) && (
              <div className="pn-panel px-4 py-3 text-xs text-[#D9822B] font-mono">
                {isUploadingPdf
                  ? 'Reading PDF with Sarvam Vision and validating dates...'
                  : 'Planning tasks and actions with Sarvam AI...'}
              </div>
            )}
          </div>

          {/* ONE Merged Unified Input Bar (Plan + Voice Command + Mic + PDF) */}
          <form
            onSubmit={handlePlanSubmit}
            className="p-3.5 sm:p-4 border-t border-[#F5EFE6]/12 bg-[#13110F] space-y-2.5"
          >
            {/* Quick sample command chips & optional task target */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {SAMPLE_VOICE_COMMANDS.slice(0, 4).map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    disabled={isRunningVoiceCommand || isPlanning}
                    onClick={() => {
                      setUnifiedInput(cmd);
                      onRunVoiceCommandText?.(cmd, {
                        contextTaskId: voiceContextTaskId || null
                      });
                    }}
                    className="rounded-sm bg-[#1A1714] hover:bg-[#231F1B] border border-[#F5EFE6]/12 px-2 py-1 text-[11px] text-[#B6ACA0] hover:text-[#F5EFE6] transition"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
              {pendingTasks.length > 0 && (
                <select
                  value={voiceContextTaskId}
                  onChange={(e) => setVoiceContextTaskId(e.target.value)}
                  aria-label="Target task context"
                  className="pn-input px-2.5 py-1 text-[11px] max-w-[190px]"
                >
                  <option value="">Target: Auto (Ask if unclear)</option>
                  {pendingTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <label
                title="Upload a PDF assignment, brief, or syllabus"
                className="cursor-pointer shrink-0 h-11 px-3 rounded-sm pn-btn-secondary flex items-center justify-center gap-1.5 text-xs"
              >
                <FileUp className="h-4 w-4 text-[#D9822B]" />
                <span className="hidden sm:inline">PDF</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={isUploadingPdf}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && onUploadPdf) onUploadPdf(file);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                disabled={isRunningVoiceCommand || isPlanning}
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
                title="Hold to speak a voice command (EN / HI / MR)"
                aria-label="Hold to talk voice command"
                className={`shrink-0 h-11 px-3 rounded-sm flex items-center justify-center gap-1.5 font-mono text-xs border transition ${
                  isRecording
                    ? 'bg-[#A63A2B] border-[#E8846B] text-[#F5EFE6]'
                    : 'pn-btn-secondary'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>{recordingSeconds}s</span>
                  </>
                ) : (
                  <Mic className="h-4 w-4 text-[#D9822B]" />
                )}
              </button>

              <input
                ref={unifiedInputRef}
                type="text"
                value={unifiedInput}
                onChange={(e) => setUnifiedInput(e.target.value)}
                placeholder="Type any task, tweak the plan, or enter a voice command..."
                className="pn-input flex-1 min-w-[160px] px-3.5 py-2.5 text-sm"
              />

              <button
                type="button"
                disabled={isRunningVoiceCommand || !unifiedInput.trim()}
                onClick={handleRunUnifiedAsCommand}
                title="Run input as quick voice command"
                className="pn-btn-secondary shrink-0 h-11 px-3 text-xs disabled:opacity-40"
              >
                Command
              </button>

              <button
                type="submit"
                disabled={isPlanning || !unifiedInput.trim()}
                className="pn-btn-primary shrink-0 h-11 px-4 text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Plan</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Generated Real Outputs Vault */}
        <div className="xl:col-span-5 pn-surface p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-sans text-base font-semibold text-[#F5EFE6]">
              Generated Outputs
            </h2>
            {artifacts.length > 0 && (
              <span className="font-mono text-[11px] text-[#877D71]">
                {artifacts.length} SAVED
              </span>
            )}
          </div>

          {artifacts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center rounded-sm border border-[#F5EFE6]/12 p-8 text-center">
              <FileText className="h-6 w-6 text-[#877D71] mb-2" />
              <p className="text-sm font-medium text-[#F5EFE6]">
                No generated outputs yet
              </p>
              <p className="mt-1 text-xs text-[#877D71] max-w-xs">
                Study notes, presentation outlines, and email drafts appear here
                once you approve a plan.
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
                      type="button"
                      onClick={() => setSelectedArtifact(art)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium border transition ${
                        selected
                          ? 'bg-[#231F1B] text-[#F5EFE6] border-[#D9822B]'
                          : 'bg-[#1A1714] text-[#B6ACA0] border-[#F5EFE6]/12 hover:text-[#F5EFE6]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 text-[#D9822B]" />
                      <span className="max-w-[140px] truncate">{art.title}</span>
                    </button>
                  );
                })}
              </div>

              {activeArtifact && (
                <div className="pn-panel p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-[#D9822B]">
                          {activeArtifact.type.replace('_', ' ')} •{' '}
                          {activeArtifact.type === 'email_draft'
                            ? `draft (${activeArtifact.status}, never auto-sent)`
                            : activeArtifact.status}
                        </span>
                        <h3 className="font-sans text-sm font-semibold text-[#F5EFE6]">
                          {activeArtifact.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(activeArtifact)}
                        className="pn-btn-secondary p-1.5"
                        title="Copy content"
                        aria-label="Copy output"
                      >
                        {copiedId === activeArtifact.id ? (
                          <CheckCircle2 className="h-4 w-4 text-[#8FA876]" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2 max-h-[300px] overflow-y-auto rounded-sm bg-[#0B0A09] border border-[#F5EFE6]/12 p-3 text-xs text-[#DFD7CA] whitespace-pre-wrap leading-relaxed">
                      {activeArtifact.content_markdown}
                    </div>

                    {onTranslateArtifact && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-[#F5EFE6]/10">
                        <Languages className="h-3.5 w-3.5 text-[#D9822B]" />
                        <select
                          value={translateTarget}
                          onChange={(e) => setTranslateTarget(e.target.value)}
                          aria-label="Translate artifact target language"
                          className="pn-input px-2.5 py-1 text-[11px]"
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
                          className="pn-btn-secondary px-2.5 py-1 text-[11px] disabled:opacity-50"
                        >
                          {translating ? 'Translating...' : 'Translate Output'}
                        </button>
                      </div>
                    )}
                  </div>

                  {activeArtifact.type === 'email_draft' && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F5EFE6]/10">
                      <a
                        href={`mailto:${encodeURIComponent(
                          activeArtifact.content_json?.to || ''
                        )}?subject=${encodeURIComponent(
                          activeArtifact.content_json?.subject || activeArtifact.title
                        )}&body=${encodeURIComponent(
                          activeArtifact.content_json?.body ||
                            activeArtifact.content_markdown ||
                            ''
                        )}`}
                        className="pn-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Open in Mail App
                      </a>
                      {activeArtifact.status === 'draft' && onApproveArtifactEmail && (
                        <button
                          type="button"
                          onClick={() => onApproveArtifactEmail(activeArtifact.id)}
                          className="pn-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                        >
                          <Check className="h-3.5 w-3.5 text-[#8FA876]" />
                          Approve Draft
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
