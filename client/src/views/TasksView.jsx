import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Plus,
  Sparkles,
  Timer,
  Trash2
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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-editorial text-4xl sm:text-5xl tracking-[0.02em] uppercase text-[#F5EFE6]">
            My Tasks
          </h1>
          <p className="text-xs sm:text-sm text-[#B6ACA0]">
            Check off subtasks, get a 2-minute kickoff with Start for me, or
            lock into Focus Mode.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="pn-btn-primary self-start sm:self-auto inline-flex items-center gap-1.5 text-xs px-4 py-2.5"
        >
          <Plus className="h-4 w-4" />
          <span>New Task</span>
        </button>
      </div>

      {/* Add Task Drawer */}
      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="pn-surface p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <input
            type="text"
            required
            placeholder="Task title (anything you need to get done)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="pn-input sm:col-span-2 px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            placeholder="Notes or context (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="pn-input sm:col-span-2 px-3.5 py-2.5 text-sm"
          />
          <select
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            aria-label="Priority"
            className="pn-input px-3.5 py-2.5 text-sm"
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
            aria-label="Deadline"
            className="pn-input px-3.5 py-2.5 text-sm"
          />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="pn-btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" className="pn-btn-primary px-4 py-2 text-xs">
              Save Task
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      {tasks.length > 0 && (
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
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-sm px-3 py-1.5 text-xs font-medium border transition ${
                filter === tab.id
                  ? 'bg-[#D9822B] text-[#110F0D] border-[#D9822B] font-semibold'
                  : 'bg-[#13110F] text-[#B6ACA0] border-[#F5EFE6]/15 hover:text-[#F5EFE6]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Tasks List */}
      {filtered.length === 0 ? (
        <div className="pn-surface p-8 text-center">
          <p className="font-sans text-sm font-semibold text-[#F5EFE6]">
            No tasks in this view.
          </p>
          <p className="mt-1 text-xs text-[#877D71]">
            Add a task manually, upload a PDF, or describe what you are avoiding
            on Home.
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
                className={`pn-surface p-4 transition ${
                  task.status === 'done' ? 'opacity-65' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleTask(task)}
                      aria-label={`Mark ${task.title} ${task.status === 'done' ? 'pending' : 'done'}`}
                      className="mt-0.5 text-[#877D71] hover:text-[#D9822B] transition"
                    >
                      {task.status === 'done' ? (
                        <CheckCircle2 className="h-5 w-5 text-[#8FA876]" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          className={`text-sm font-semibold ${
                            task.status === 'done'
                              ? 'line-through text-[#877D71]'
                              : 'text-[#F5EFE6]'
                          }`}
                        >
                          {task.title}
                        </h2>
                        <PriorityBadge priority={task.priority} />
                        {task.ai_generated === 1 && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-[#1A1714] text-[#DFD7CA] border border-[#F5EFE6]/15">
                            AGENT PLAN
                          </span>
                        )}
                      </div>
                      {task.description && (
                        <p className="mt-1 text-xs text-[#B6ACA0]">
                          {task.description}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#B6ACA0]">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#D9822B]" />
                          {formatDeadline(task.due_at)}
                        </span>
                        <span>
                          Est {task.estimated_minutes || 30}m
                          {task.actual_minutes > 0 ? ` • Actual ${task.actual_minutes}m` : ''}
                        </span>
                        {task.snooze_count > 0 && (
                          <span className="text-[#E8846B]">
                            Snoozed {task.snooze_count}x
                          </span>
                        )}
                        {task.scheduled_slot && (
                          <span className="text-[#D9822B]">
                            Slot: {task.scheduled_slot}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {task.status !== 'done' && onStartForMe && (
                      <button
                        type="button"
                        onClick={() => onStartForMe(task)}
                        disabled={startingTaskId === task.id}
                        className="pn-btn-primary px-2.5 py-1.5 text-[11px] disabled:opacity-50"
                      >
                        {startingTaskId === task.id ? 'Starting...' : 'Start for me'}
                      </button>
                    )}
                    {task.status !== 'done' && onSnoozeTask && (
                      <button
                        type="button"
                        onClick={() => onSnoozeTask(task)}
                        title="Snooze task +1 hour"
                        className="pn-btn-secondary px-2 py-1.5 font-mono text-[10px] hover:text-[#E8846B]"
                      >
                        +1h
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onAskAgentForTask(task)}
                      title="Ask AI Agent to generate notes or break down"
                      aria-label={`Ask agent about ${task.title}`}
                      className="pn-btn-secondary p-2 text-[#D9822B]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFocus(task)}
                      title="Launch Focus Mode on this task"
                      aria-label={`Focus on ${task.title}`}
                      className="pn-btn-secondary p-2 text-[#DFD7CA]"
                    >
                      <Timer className="h-3.5 w-3.5" />
                    </button>
                    {hasSubtasks && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [task.id]: !isOpen
                          }))
                        }
                        aria-label="Toggle subtasks"
                        className="pn-btn-secondary p-2 text-[#877D71]"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      title="Delete task"
                      aria-label={`Delete ${task.title}`}
                      className="pn-btn-secondary p-2 text-[#877D71] hover:text-[#E8846B]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {hasSubtasks && isOpen && (
                  <div className="mt-3 pt-3 border-t border-[#F5EFE6]/10 pl-8 space-y-1.5">
                    {task.subtasks.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => onToggleSubtask(task.id, sub)}
                        className="w-full flex items-center justify-between gap-2 text-left text-xs text-[#DFD7CA] hover:text-[#F5EFE6]"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {sub.is_done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#8FA876] shrink-0" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 text-[#877D71] shrink-0" />
                          )}
                          <span
                            className={
                              sub.is_done ? 'line-through text-[#877D71]' : ''
                            }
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
            );
          })}
        </div>
      )}
    </div>
  );
}
