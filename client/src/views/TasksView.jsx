import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { PriorityBadge, formatDeadline } from '../components/PriorityBadge.jsx';

export function TasksView({
  tasks,
  onCreateTask,
  onToggleTask,
  onToggleSubtask,
  onDeleteTask,
  onSnoozeTask,
  onOpenFocus,
  onStartForMe,
  startingTaskId = null,
  onAskAgentForTask
}) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'high',
    category: 'study',
    due_at: ''
  });

  const filtered = tasks.filter((t) => {
    if (filter === 'pending') return t.status !== 'done';
    if (filter === 'done') return t.status === 'done';
    if (filter === 'urgent')
      return t.status !== 'done' && (t.priority === 'critical' || t.priority === 'high');
    return true;
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await onCreateTask({
      ...form,
      due_at: form.due_at ? new Date(form.due_at).toISOString() : null
    });
    setForm({
      title: '',
      description: '',
      priority: 'high',
      category: 'study',
      due_at: ''
    });
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            My Tasks
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Track tasks, check off micro-subtasks, or summon the AI agent on any
            item.
          </p>
        </div>

        <button
          onClick={() => setShowAdd((v) => !v)}
          className="self-start sm:self-auto inline-flex items-center gap-2 rounded-xl bg-lime-neon hover:bg-lime-soft text-void font-display font-bold text-xs px-4 py-2.5 shadow-glow-lime transition"
        >
          <Plus className="h-4 w-4" />
          <span>New Task</span>
        </button>
      </div>

      {/* Add Task Drawer */}
      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="card-surface p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input
            type="text"
            required
            placeholder="Task title (e.g. Finish Data Structures assignment)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="sm:col-span-2 rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
          />
          <input
            type="text"
            placeholder="Notes or context (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="sm:col-span-2 rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-white focus:border-lime-neon focus:outline-none"
          />
          <select
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            className="rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none"
          >
            <option value="critical">Priority: Critical</option>
            <option value="high">Priority: High</option>
            <option value="medium">Priority: Medium</option>
            <option value="low">Priority: Low</option>
          </select>
          <input
            type="datetime-local"
            value={form.due_at}
            onChange={(e) => setForm({ ...form, due_at: e.target.value })}
            className="rounded-xl bg-void border border-white/15 px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none"
          />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-purple-electric hover:bg-purple-bright text-white px-4 py-2 text-xs font-semibold transition"
            >
              Save Task
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: `All (${tasks.length})` },
          {
            id: 'pending',
            label: `Active (${tasks.filter((t) => t.status !== 'done').length})`
          },
          {
            id: 'urgent',
            label: `Urgent (${
              tasks.filter(
                (t) =>
                  t.status !== 'done' &&
                  (t.priority === 'critical' || t.priority === 'high')
              ).length
            })`
          },
          {
            id: 'done',
            label: `Done (${tasks.filter((t) => t.status === 'done').length})`
          }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${
              filter === tab.id
                ? 'bg-purple-electric/25 text-white border-purple-electric/50'
                : 'bg-panel text-slate-400 border-white/10 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tasks List */}
      {filtered.length === 0 ? (
        <div className="card-surface p-10 text-center">
          <p className="font-display text-base font-bold text-slate-200">
            Nothing here yet.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Add a task manually or ask the AI Agent to break down your day.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((task) => {
            const isOpen = expanded[task.id] ?? true;
            const hasSubtasks = task.subtasks && task.subtasks.length > 0;
            return (
              <div
                key={task.id}
                className={`card-surface p-4 transition ${
                  task.status === 'done' ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      onClick={() => onToggleTask(task)}
                      className="mt-0.5 text-slate-400 hover:text-lime-neon transition"
                    >
                      {task.status === 'done' ? (
                        <CheckCircle2 className="h-5 w-5 text-lime-neon" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={`text-sm font-semibold ${
                            task.status === 'done'
                              ? 'line-through text-slate-400'
                              : 'text-white'
                          }`}
                        >
                          {task.title}
                        </h3>
                        <PriorityBadge priority={task.priority} />
                        {task.ai_generated === 1 && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-blue-cyber/10 text-blue-cyber border border-blue-cyber/25">
                            AI PLAN
                          </span>
                        )}
                      </div>
                      {task.description && (
                        <p className="mt-1 text-xs text-slate-400">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-blue-cyber" />
                          {formatDeadline(task.due_at)}
                        </span>
                        <span>
                          Est {task.estimated_minutes || 30}m
                          {task.actual_minutes > 0 ? ` • Actual ${task.actual_minutes}m` : ''}
                        </span>
                        {task.snooze_count > 0 && (
                          <span className="text-pink-pulse">
                            Snoozed {task.snooze_count}x
                          </span>
                        )}
                        {task.scheduled_slot && (
                          <span className="text-purple-glow">
                            Slot: {task.scheduled_slot}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {task.status !== 'done' && onStartForMe && (
                      <button
                        onClick={() => onStartForMe(task)}
                        disabled={startingTaskId === task.id}
                        className="rounded-lg bg-lime-neon hover:bg-lime-soft text-void px-2.5 py-1.5 text-[11px] font-display font-bold transition disabled:opacity-50"
                      >
                        {startingTaskId === task.id ? 'Starting...' : 'Start for me'}
                      </button>
                    )}
                    {task.status !== 'done' && onSnoozeTask && (
                      <button
                        onClick={() => onSnoozeTask(task)}
                        title="Snooze task +1 hour"
                        className="rounded-lg bg-panel hover:bg-pink-pulse/15 text-slate-300 hover:text-pink-pulse border border-white/10 px-2 py-1.5 font-mono text-[10px] transition"
                      >
                        +1h
                      </button>
                    )}
                    <button
                      onClick={() => onAskAgentForTask(task)}
                      title="Ask AI Agent to generate notes or break down"
                      className="p-2 rounded-lg bg-panel hover:bg-purple-electric/25 text-purple-glow border border-white/10 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onOpenFocus(task)}
                      title="Launch Focus Mode on this task"
                      className="p-2 rounded-lg bg-panel hover:bg-blue-cyber/20 text-blue-cyber border border-white/10 transition"
                    >
                      <Timer className="h-3.5 w-3.5" />
                    </button>
                    {hasSubtasks && (
                      <button
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [task.id]: !isOpen
                          }))
                        }
                        className="p-2 rounded-lg bg-panel text-slate-400 border border-white/10"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      onClick={() => onDeleteTask(task.id)}
                      title="Delete task"
                      className="p-2 rounded-lg bg-panel hover:bg-pink-pulse/20 text-slate-400 hover:text-pink-pulse border border-white/10 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {hasSubtasks && isOpen && (
                  <div className="mt-3 ml-8 pl-3 border-l border-white/10 space-y-1.5">
                    {task.subtasks.map((sub) => (
                      <button
                        key={sub.id}
                        onClick={() => onToggleSubtask(task.id, sub)}
                        className="w-full flex items-center gap-2.5 text-left py-1 text-xs text-slate-300 hover:text-white transition"
                      >
                        {sub.is_done ? (
                          <CheckCircle2 className="h-4 w-4 text-lime-neon shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-500 shrink-0" />
                        )}
                        <span
                          className={sub.is_done ? 'line-through text-slate-500' : ''}
                        >
                          {sub.title}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
