import { useState } from 'react';
import { RotateCcw, ShieldAlert, Volume2 } from 'lucide-react';

export function SettingsView({
  selectedModel = 'sarvam-105b',
  onSelectedModelChange,
  availableChatModels = [],
  voiceLanguage = 'unknown',
  onVoiceLanguageChange,
  voiceMode = 'transcribe',
  onVoiceModeChange,
  voiceSpeaker = 'shubh',
  onVoiceSpeakerChange,
  availableSpeakers = [],
  nudgeLanguage = 'hinglish',
  onNudgeLanguageChange,
  nudgeIntervalMin = 0,
  onNudgeIntervalChange,
  onTriggerNudge,
  isSpeaking = false,
  sarvamConfigured = false,
  onResetDemoData
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleConfirmReset = async () => {
    if (!onResetDemoData || resetting) return;
    setResetting(true);
    try {
      await onResetDemoData();
      setConfirmReset(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-editorial text-4xl sm:text-5xl tracking-[0.02em] uppercase text-[#F5EFE6]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#B6ACA0]">
          Configure your reasoning model, voice input/output preferences,
          nudges, and demo workspace reset.
        </p>
      </div>

      {!sarvamConfigured && (
        <div
          role="alert"
          className="pn-surface border-[#E8846B]/50 bg-[#3A1611] px-4 py-3 flex items-center gap-2.5 text-xs text-[#F5CFC6]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#E8846B]" />
          <span>SARVAM_API_KEY is missing on the server (.env). Add a valid key for live AI responses.</span>
        </div>
      )}

      {/* AI Model & Voice Pipeline */}
      <section className="pn-surface p-5 sm:p-6 space-y-5">
        <h2 className="font-sans text-base font-semibold text-[#F5EFE6]">
          Model &amp; Voice Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-model"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Reasoning Model
            </label>
            <select
              id="settings-model"
              value={selectedModel}
              onChange={(e) => onSelectedModelChange?.(e.target.value)}
              className="pn-input w-full px-3 py-2.5 text-xs"
            >
              {(availableChatModels.length > 0
                ? availableChatModels
                : [
                    { id: 'sarvam-105b', label: 'Sarvam 105B (Flagship Agent)' },
                    { id: 'glm5.3-flash', label: 'GLM 5.3 Flash (Fast Open-Weight)' },
                    { id: 'gemma4', label: 'Gemma 4 31B (Open-Weight)' }
                  ]
              ).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-voice-lang"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Voice Language
            </label>
            <select
              id="settings-voice-lang"
              value={voiceLanguage}
              onChange={(e) => onVoiceLanguageChange?.(e.target.value)}
              className="pn-input w-full px-3 py-2.5 text-xs"
            >
              <option value="unknown">Auto-Detect</option>
              <option value="en-IN">English (en-IN)</option>
              <option value="hi-IN">Hindi (hi-IN)</option>
              <option value="mr-IN">Marathi (mr-IN)</option>
              <option value="hinglish">Hinglish (Code-Mix)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-mic-mode"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Microphone Mode (Saaras)
            </label>
            <select
              id="settings-mic-mode"
              value={voiceMode}
              onChange={(e) => onVoiceModeChange?.(e.target.value)}
              className="pn-input w-full px-3 py-2.5 text-xs"
            >
              <option value="transcribe">Transcribe as spoken</option>
              <option value="translate">Translate to English</option>
              <option value="codemix">Code-Mix (Devanagari + English)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-speaker"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Spoken Voice (Bulbul)
            </label>
            <select
              id="settings-speaker"
              value={voiceSpeaker}
              onChange={(e) => onVoiceSpeakerChange?.(e.target.value)}
              className="pn-input w-full px-3 py-2.5 text-xs capitalize"
            >
              {(availableSpeakers.length > 0
                ? availableSpeakers
                : ['shubh', 'priya', 'ritu', 'rahul', 'kavya', 'dev']
              ).map((sp) => (
                <option key={sp} value={sp}>
                  {sp}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Open-Tab Voice Nudges */}
      <section className="pn-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-sans text-base font-semibold text-[#F5EFE6]">
              Focus Nudges
            </h2>
            <p className="text-xs text-[#B6ACA0]">
              Gentle spoken nudges while the workspace tab is open.
            </p>
          </div>
          {onTriggerNudge && (
            <button
              type="button"
              disabled={isSpeaking}
              onClick={onTriggerNudge}
              className="pn-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#D9822B]" />
              <span>{isSpeaking ? 'Speaking...' : 'Play Test Nudge'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-nudge-lang"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Nudge Language
            </label>
            <select
              id="settings-nudge-lang"
              value={nudgeLanguage}
              onChange={(e) => onNudgeLanguageChange?.(e.target.value)}
              className="pn-input w-full px-3 py-2.5 text-xs"
            >
              <option value="english">English</option>
              <option value="hindi">Hindi</option>
              <option value="marathi">Marathi</option>
              <option value="hinglish">Hinglish</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-nudge-interval"
              className="block font-mono text-[11px] uppercase text-[#B6ACA0]"
            >
              Auto-Nudge Timer
            </label>
            <select
              id="settings-nudge-interval"
              value={nudgeIntervalMin}
              onChange={(e) => onNudgeIntervalChange?.(Number(e.target.value))}
              className="pn-input w-full px-3 py-2.5 text-xs"
            >
              <option value={0}>Off</option>
              <option value={10}>Every 10 minutes</option>
              <option value={20}>Every 20 minutes</option>
            </select>
          </div>
        </div>
      </section>

      {/* Safe Per-User Demo Reset */}
      {onResetDemoData && (
        <section className="pn-surface p-5 sm:p-6 space-y-3 border-[#E8846B]/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-base font-semibold text-[#F5EFE6]">
                Reset Demo Workspace
              </h2>
              <p className="text-xs text-[#B6ACA0]">
                Clears only your tasks, PDFs, plans, generated drafts, focus logs,
                and AI memory. Your sign-in session stays intact.
              </p>
            </div>
            {!confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="pn-btn-secondary inline-flex items-center gap-1.5 border-[#E8846B]/45 text-[#E8846B] px-3.5 py-2 text-xs hover:border-[#E8846B]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Demo Data</span>
              </button>
            )}
          </div>

          {confirmReset && (
            <div className="pn-panel border-[#E8846B]/50 p-4 space-y-3">
              <p className="text-xs text-[#F5EFE6]">
                Confirm clearing your current user workspace? Other accounts are
                unaffected.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleConfirmReset}
                  className="rounded-sm bg-[#A63A2B] hover:bg-[#B84333] text-[#F5EFE6] px-4 py-2 text-xs font-semibold transition disabled:opacity-50"
                >
                  {resetting ? 'Resetting...' : 'Yes, Reset My Demo'}
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="pn-btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
