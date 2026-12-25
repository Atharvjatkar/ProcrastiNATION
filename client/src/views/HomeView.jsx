import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  FileUp,
  Flame,
  Mic,
  Sparkles,
  Volume2,
  Zap
} from 'lucide-react';
import { PriorityBadge, formatDeadline } from '../components/PriorityBadge.jsx';

const QUICK_PROMPTS = [
  'I have an assignment due tomorrow, need to prepare for a quiz, finish my presentation and email my teammate.',
  'Draft study notes for my OS midterm and schedule two 25m focus sprints tonight.',
  'Break down my hackathon pitch deck into slides and write a crisp update to my team.'
];

export function HomeView({
  tasks,
  focusMinutesToday = 0,
  onToggleTask,
  onSendToAgent,
  onOpenFocus,
  onStartForMe,
  startingTaskId = null,
  onNavigate,
  onUploadPdf,
  isUploadingPdf = false,
  onSpeakSummary,
  nudgeLanguage = 'hinglish',
  onNudgeLanguageChange,
  nudgeIntervalMin = 0,
  onNudgeIntervalChange,
  onTriggerNudge,
  isSpeaking = false
}) {
  const [quickInput, setQuickInput] = useState('');

  const pendingTasks = tasks.filter((t) => t.status !== 'done');
  const completedTasks = tasks.filter((t) => t.status === 'done');
  const totalCount = tasks.length;
  const completionPct =
    totalCount > 0 ? Math.round((completedTasks.length / totalCount) * 100) : 0;

  const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  const topPriorities = [...pendingTasks]
    .sort((a, b) => (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2))
    .slice(0, 3);

  const upcomingDeadlines = [...pendingTasks]
    .filter((t) => t.due_at)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
    .slice(0, 4);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if (!trimmed) return;
    onSendToAgent(trimmed);
    setQuickInput('');
  };

  return (
    <div className="space-y-6">
      {/* Hero Command Deck */}
      <section className="card-surface p-6 sm:p-7 relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-purple-electric/15 border border-purple-electric/30 px-3 py-1 text-xs font-medium text-purple-glow mb-3">
              <Flame className="h-3.5 w-3.5 text-lime-neon" />
              <span>Turn &ldquo;I&apos;ll do it later&rdquo; into &ldquo;It&apos;s already done.&rdquo;</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Stop scrolling.{' '}
              <span className="text-lime-neon">Start doing.</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-400 max-w-2xl">
              Dump whatever you&apos;ve been avoiding. Your{' '}
              <span className="text-slate-200 font-medium">ProcrastiNATION</span>{' '}
              agent breaks it into moves, builds your notes/slides/drafts, and
              gets you locked in.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
            <select
              value={nudgeLanguage}
              onChange={(e) => onNudgeLanguageChange?.(e.target.value)}
              aria-label="Nudge language"
              className="rounded-xl bg-panel border border-white/10 px-3 py-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value="english">Nudge: English</option>
              <option value="hindi">Nudge: Hindi</option>
              <option value="marathi">Nudge: Marathi</option>
              <option value="hinglish">Nudge: Hinglish</option>
            </select>
            <select
              value={nudgeIntervalMin}
              onChange={(e) => onNudgeIntervalChange?.(Number(e.target.value))}
              aria-label="Open-tab voice nudge interval"
              className="rounded-xl bg-panel border border-white/10 px-3 py-2 text-xs text-slate-200 focus:outline-none"
            >
              <option value={0}>Auto-Nudge: Off</option>
              <option value={10}>Auto-Nudge: 10m</option>
              <option value={20}>Auto-Nudge: 20m</option>
            </select>
            <button
              onClick={onTriggerNudge}
              disabled={isSpeaking}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-electric/20 hover:bg-purple-electric/35 border border-purple-electric/40 px-3.5 py-2 text-xs font-semibold text-purple-glow transition disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Nudge Me</span>
            </button>
            <button
              onClick={onSpeakSummary}
              disabled={isSpeaking}
              className="inline-flex items-center gap-2 rounded-xl bg-panel hover:bg-elevated border border-white/10 px-3.5 py-2 text-xs font-semibold text-slate-200 transition disabled:opacity-50"
            >
              <Volume2 className="h-4 w-4 text-blue-cyber" />
              <span>{isSpeaking ? 'Speaking...' : 'Daily Brief'}</span>
            </button>
          </div>
        </div>

        {/* Quick Natural Language Command Input */}
        <form onSubmit={handleSubmit} className="mt-5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder='Tell the agent what you are avoiding (e.g. "assignment due tomorrow, prep quiz, email Alex")...'
                className="w-full rounded-xl bg-void/90 border border-white/15 focus:border-lime-neon/60 focus:outline-none px-4 py-3.5 pr-12 text-sm text-white placeholder:text-slate-500 transition"
              />
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                title="Open voice mode in AI Agent"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 rounded-lg text-slate-400 hover:text-lime-neon hover:bg-white/5 transition"
              >
                <Mic className="h-4 w-4" />
              </button>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-sm px-5 py-3.5 shadow-glow-lime transition active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4" />
              <span>Execute Plan</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            {onUploadPdf && (
              <label className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl bg-purple-electric/20 hover:bg-purple-electric/35 border border-purple-electric/45 text-purple-glow font-display font-bold text-sm px-4 py-3.5 transition">
                <FileUp className="h-4 w-4" />
                <span>{isUploadingPdf ? 'Reading PDF...' : 'Upload PDF'}</span>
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
          </div>
        </form>

        {/* Quick Starter Chips */}
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((sample, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setQuickInput(sample)}
              className="text-left text-[11px] text-slate-400 hover:text-slate-200 bg-panel/70 hover:bg-elevated border border-white/10 rounded-lg px-2.5 py-1.5 transition truncate max-w-xs sm:max-w-sm"
            >
              &ldquo;{sample}&rdquo;
            </button>
          ))}
        </div>
      </section>

      {/* Momentum Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card-panel p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Daily Momentum</span>
            <span className="font-mono text-lime-neon font-semibold">
              {completionPct}%
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full rounded-full bg-void overflow-hidden">
            <div
              className="h-full rounded-full bg-lime-neon transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-400">
            {completedTasks.length} of {totalCount} tasks shipped
          </p>
        </div>

        <div className="card-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">Active Queue</p>
            <p className="mt-1 font-display text-2xl font-bold text-white">
              {pendingTasks.length}
            </p>
            <p className="text-[11px] text-purple-glow">
              {pendingTasks.filter((t) => t.priority === 'critical').length} critical
            </p>
          </div>
          <button
            onClick={() => onNavigate('tasks')}
            className="rounded-xl bg-purple-electric/15 border border-purple-electric/30 px-3 py-2 text-xs font-semibold text-purple-glow hover:bg-purple-electric/25 transition"
          >
            View All
          </button>
        </div>

        <div className="card-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">Focus Locked</p>
            <p className="mt-1 font-display text-2xl font-bold text-white">
              {focusMinutesToday}m
            </p>
            <p className="text-[11px] text-blue-cyber">Zero-scroll minutes</p>
          </div>
          <button
            onClick={() => onOpenFocus(topPriorities[0] || null)}
            className="rounded-xl bg-blue-cyber/15 border border-blue-cyber/30 px-3 py-2 text-xs font-semibold text-blue-cyber hover:bg-blue-cyber/25 transition"
          >
            Start Sprint
          </button>
        </div>
      </section>

      {/* Main Split: Top 3 Priorities + Upcoming Deadlines */}
      <section className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-lime-neon" />
              <h2 className="font-display text-base font-bold text-white">
                Today&apos;s Non-Negotiables
              </h2>
            </div>
            <button
              onClick={() => onNavigate('agent')}
              className="text-xs font-medium text-purple-glow hover:text-lime-neon transition"
            >
              Ask Agent to Re-prioritize →
            </button>
          </div>

          {topPriorities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-8 text-center">
              <p className="font-display text-sm font-semibold text-slate-200">
                Queue is clean. Absolute W.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Drop a new goal above and the agent will map your next moves.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {topPriorities.map((task) => (
                <div
                  key={task.id}
                  className="card-panel p-4 flex items-start justify-between gap-3 hover:border-purple-electric/40 transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      onClick={() => onToggleTask(task)}
                      className="mt-0.5 text-slate-400 hover:text-lime-neon transition"
                      aria-label={`Mark ${task.title} done`}
                    >
                      {task.status === 'done' ? (
                        <CheckCircle2 className="h-5 w-5 text-lime-neon" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-white truncate">
                          {task.title}
                        </h3>
                        <PriorityBadge priority={task.priority} />
                      </div>
                      {task.description && (
                        <p className="mt-1 text-xs text-slate-400 line-clamp-1">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-blue-cyber" />
                          {formatDeadline(task.due_at)}
                        </span>
                        {task.subtasks?.length > 0 && (
                          <span>
                            {task.subtasks.filter((s) => s.is_done).length}/
                            {task.subtasks.length} subtasks
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                    {task.status !== 'done' && onStartForMe && (
                      <button
                        onClick={() => onStartForMe(task)}
                        disabled={startingTaskId === task.id}
                        className="rounded-lg bg-lime-neon hover:bg-lime-soft text-void px-2.5 py-1.5 text-[11px] font-display font-bold transition disabled:opacity-50"
                      >
                        {startingTaskId === task.id ? 'Drafting...' : 'Start for me'}
                      </button>
                    )}
                    <button
                      onClick={() => onOpenFocus(task)}
                      className="rounded-lg bg-elevated hover:bg-purple-electric/25 border border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition"
                    >
                      Focus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 card-surface p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-white">
              Deadlines Radar
            </h2>
            <span className="font-mono text-[11px] text-slate-400">
              NEXT UP
            </span>
          </div>

          {upcomingDeadlines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
              No timed deadlines right now.
            </div>
          ) : (
            <div className="space-y-2.5">
              {upcomingDeadlines.map((task) => (
                <div
                  key={task.id}
                  className="rounded-xl bg-panel/80 border border-white/10 px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      {task.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-pink-pulse">
                      {formatDeadline(task.due_at)}
                    </p>
                  </div>
                  <PriorityBadge priority={task.priority} />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
