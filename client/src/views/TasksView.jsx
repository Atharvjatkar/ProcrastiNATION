import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Pencil,
  Plus,
  Sparkles,
  Timer,
  Trash2
} from 'lucide-react';
import { PriorityBadge, formatDeadline } from '../components/PriorityBadge.jsx';

function toLocalDatetimeInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function TasksView({
  tasks,
  onCreateTask,
  onUpdateTask,
  onCreateSubtask,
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
    due_at: '',
    estimated_minutes: 30
  });

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [subtaskDrafts, setSubtaskDrafts] = useState({});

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
      estimated_minutes: Number(form.estimated_minutes) || 30,
      due_at: form.due_at ? new Date(form.due_at).toISOString() : null
    });
    setForm({
      title: '',
      description: '',
      priority: 'high',
      category: 'study',
      due_at: '',
      estimated_minutes: 30
    });
    setShowAdd(false);
  };

  const beginEdit = (task) => {
    setEditingId(task.id);
    setEditForm({
      title: task.title || '',
      description: task.description || '',
      priority: task.priority || 'medium',
      due_at: toLocalDatetimeInput(task.due_at),
      estimated_minutes: task.estimated_minutes || 30
    });
  };

  const handleSaveEdit = async (e, taskId) => {
    e.preventDefault();
    if (!editForm?.title?.trim()) return;
    await onUpdateTask?.(taskId, {
      title: editForm.title.trim(),
      description: editForm.description,
      priority: editForm.priority,
      estimated_minutes: Number(editForm.estimated_minutes) || 30,
      due_at: editForm.due_at ? new Date(editForm.due_at).toISOString() : null
    });
    setEditingId(null);
    setEditForm(null);
  };

  const handleAddSubtask = async (e, taskId) => {
    e.preventDefault();
    const title = (subtaskDrafts[taskId] || '').trim();
    if (!title) return;
    await onCreateSubtask?.(taskId, title, 15);
    setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
    setExpanded((prev) => ({ ...prev, [taskId]: true }));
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
          className="pn-surface p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <input
            type="text"
            required
            placeholder="Task title (anything you need to get done)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="pn-input sm:col-span-3 px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            placeholder="Notes or context (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="pn-input sm:col-span-3 px-3.5 py-2.5 text-sm"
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
          <input
            type="number"
            min="5"
            max="600"
            value={form.estimated_minutes}
            onChange={(e) =>
              setForm({ ...form, estimated_minutes: e.target.value })
            }
            aria-label="Estimated minutes"
            placeholder="Est. minutes"
            className="pn-input px-3.5 py-2.5 text-sm"
          />
          <div className="sm:col-span-3 flex justify-end gap-2">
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
            const hasSubtasks = task.subtasks && task.subtasks.length > 0;
            const isOpen = expanded[task.id] ?? hasSubtasks;
            const isEditing = editingId === task.id && editForm;

            return (
              <div
                key={task.id}
                className={`pn-surface p-4 transition ${
                  task.status === 'done' ? 'opacity-65' : ''
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, task.id)}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                  >
                    <input
                      type="text"
                      required
                      aria-label="Edit task title"
                      value={editForm.title}
                      onChange={(e) =>
                        setEditForm({ ...editForm, title: e.target.value })
                      }
                      className="pn-input sm:col-span-3 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      aria-label="Edit task description"
                      placeholder="Notes or context"
                      value={editForm.description}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          description: e.target.value
                        })
                      }
                      className="pn-input sm:col-span-3 px-3 py-2 text-xs"
                    />
                    <select
                      aria-label="Edit priority"
                      value={editForm.priority}
                      onChange={(e) =>
                        setEditForm({ ...editForm, priority: e.target.value })
                      }
                      className="pn-input px-3 py-2 text-xs"
                    >
                      <option value="critical">Priority: Critical</option>
                      <option value="high">Priority: High</option>
                      <option value="medium">Priority: Medium</option>
                      <option value="low">Priority: Low</option>
                    </select>
                    <input
                      type="datetime-local"
                      aria-label="Edit deadline"
                      value={editForm.due_at}
                      onChange={(e) =>
                        setEditForm({ ...editForm, due_at: e.target.value })
                      }
                      className="pn-input px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min="5"
                      max="600"
                      aria-label="Edit estimated minutes"
                      value={editForm.estimated_minutes}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          estimated_minutes: e.target.value
                        })
                      }
                      className="pn-input px-3 py-2 text-xs"
                    />
                    <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditForm(null);
                        }}
                        className="pn-btn-secondary px-3 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="pn-btn-primary px-3 py-1.5 text-xs"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                ) : (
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
                            {task.actual_minutes > 0
                              ? ` • Actual ${task.actual_minutes}m`
                              : ''}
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
                          {startingTaskId === task.id
                            ? 'Starting...'
                            : 'Start for me'}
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
                      {onUpdateTask && (
                        <button
                          type="button"
                          onClick={() => beginEdit(task)}
                          title="Edit task"
                          aria-label={`Edit ${task.title}`}
                          className="pn-btn-secondary p-2 text-[#B6ACA0]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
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
                      <button
                        type="button"
                        onClick={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [task.id]: !isOpen
                          }))
                        }
                        title="Toggle subtasks"
                        aria-label={`Toggle subtasks for ${task.title}`}
                        className="pn-btn-secondary p-2 text-[#877D71]"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                      </button>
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
                )}

                {isOpen && (
                  <div className="mt-3 pt-3 border-t border-[#F5EFE6]/10 pl-8 space-y-2">
                    {hasSubtasks &&
                      task.subtasks.map((sub) => (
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

                    {onCreateSubtask && (
                      <form
                        onSubmit={(e) => handleAddSubtask(e, task.id)}
                        className="flex items-center gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={subtaskDrafts[task.id] || ''}
                          onChange={(e) =>
                            setSubtaskDrafts((prev) => ({
                              ...prev,
                              [task.id]: e.target.value
                            }))
                          }
                          placeholder="Add a subtask..."
                          aria-label={`Add subtask for ${task.title}`}
                          className="pn-input flex-1 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="submit"
                          className="pn-btn-secondary px-2.5 py-1.5 text-[11px]"
                        >
                          Add Step
                        </button>
                      </form>
                    )}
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
