export const VALID_PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);
export const VALID_STATUSES = new Set(['todo', 'in_progress', 'done']);
export const VALID_CATEGORIES = new Set(['study', 'work', 'life', 'creative', 'admin']);
export const VALID_MEMORY_CATEGORIES = new Set(['preference', 'context', 'schedule', 'goal']);

export const SUPPORTED_PLANNER_TOOLS = new Set([
  'create_task',
  'update_task',
  'break_into_subtasks',
  'generate_draft',
  'generate_study_notes',
  'create_presentation_outline',
  'generate_email_draft',
  'organize_by_priority',
  'update_task_status',
  'start_focus',
  'save_memory'
]);

export class ValidationError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'ValidationError';
    this.status = 422;
    this.details = details;
  }
}

export function cleanString(value, maxLen = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function validatePriority(value, fallback = 'medium') {
  const normalized = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return VALID_PRIORITIES.has(normalized) ? normalized : fallback;
}

export function validateStatus(value, fallback = 'todo') {
  const normalized = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return VALID_STATUSES.has(normalized) ? normalized : fallback;
}

export function validateCategory(value, fallback = 'study') {
  const normalized = typeof value === 'string' ? value.toLowerCase().trim() : '';
  return VALID_CATEGORIES.has(normalized) ? normalized : fallback;
}

export function validateIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function validatePositiveInt(value, fallback = 30, min = 1, max = 600) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function validateSubtaskList(rawSubtasks) {
  if (!Array.isArray(rawSubtasks)) return [];
  return rawSubtasks
    .map((sub) => {
      if (typeof sub === 'string') {
        const title = cleanString(sub, 200);
        return title ? { title, estimated_minutes: 15 } : null;
      }
      if (sub && typeof sub === 'object') {
        const title = cleanString(sub.title, 200);
        if (!title) return null;
        return {
          title,
          estimated_minutes: validatePositiveInt(sub.estimated_minutes, 15, 2, 240)
        };
      }
      return null;
    })
    .filter(Boolean);
}

export function validateStructuredTask(rawTask, index = 0) {
  if (!rawTask || typeof rawTask !== 'object') {
    throw new ValidationError(`Task at index ${index} must be an object`);
  }
  const title = cleanString(rawTask.title, 200);
  if (!title) {
    throw new ValidationError(`Task at index ${index} is missing a non-empty title`);
  }

  const subtasks = validateSubtaskList(rawTask.subtasks);
  const subSum = subtasks.reduce((acc, s) => acc + s.estimated_minutes, 0);
  const estimatedMinutes = validatePositiveInt(
    rawTask.estimated_minutes ?? (subSum > 0 ? subSum : 30),
    30,
    5,
    600
  );

  let dueAt = null;
  if (rawTask.due_at !== undefined && rawTask.due_at !== null && rawTask.due_at !== '') {
    dueAt = validateIsoDate(rawTask.due_at);
    if (!dueAt) {
      throw new ValidationError(`Task "${title}" has an invalid deadline date: ${rawTask.due_at}`);
    }
  }

  return {
    title,
    description: cleanString(rawTask.description || '', 1500),
    priority: validatePriority(rawTask.priority, 'medium'),
    category: validateCategory(rawTask.category, 'study'),
    due_at: dueAt,
    estimated_minutes: estimatedMinutes,
    scheduled_slot: cleanString(rawTask.scheduled_slot || '', 100) || null,
    subtasks
  };
}

export function validateStructuredPlanPayload(rawObj, fallbackSummary = 'Action Plan') {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    throw new ValidationError('Plan payload must be a JSON object');
  }

  const assistantReply =
    cleanString(rawObj.assistant_reply, 2000) ||
    'Here is your structured action plan. Review, edit if needed, and approve to execute.';

  const planSummary = cleanString(rawObj.plan_summary, 200) || fallbackSummary;

  const suggestedSchedule = Array.isArray(rawObj.suggested_schedule)
    ? rawObj.suggested_schedule
        .filter((s) => s && typeof s === 'object' && (s.time_block || s.focus))
        .map((s) => ({
          time_block: cleanString(String(s.time_block || 'Next block'), 80),
          focus: cleanString(String(s.focus || ''), 200),
          estimated_minutes: validatePositiveInt(s.estimated_minutes, 30, 5, 300)
        }))
    : [];

  const rawTasks = Array.isArray(rawObj.tasks) ? rawObj.tasks : [];
  const structuredTasks = rawTasks.map((t, idx) => validateStructuredTask(t, idx));

  const rawActions = Array.isArray(rawObj.proposed_actions)
    ? rawObj.proposed_actions
    : [];

  const proposedActions = rawActions
    .filter((a) => a && typeof a === 'object' && SUPPORTED_PLANNER_TOOLS.has(a.tool))
    .map((a) => {
      const params = typeof a.params === 'object' && a.params !== null ? { ...a.params } : {};
      if (a.tool === 'create_task') {
        const normalized = validateStructuredTask(
          {
            title: params.title || a.description,
            description: params.description,
            priority: params.priority,
            category: params.category,
            due_at: params.due_at,
            estimated_minutes: params.estimated_minutes,
            scheduled_slot: params.scheduled_slot,
            subtasks: params.subtasks
          },
          0
        );
        return {
          tool: 'create_task',
          description: cleanString(a.description || normalized.title, 200),
          requiresExplicitApproval: Boolean(a.requiresExplicitApproval),
          params: normalized
        };
      }
      return {
        tool: a.tool,
        description: cleanString(a.description || params.title || a.tool, 200),
        requiresExplicitApproval:
          Boolean(a.requiresExplicitApproval) ||
          a.tool === 'delete_task' ||
          a.tool === 'send_email_approval',
        params
      };
    });

  // Derive structuredTasks from create_task actions if LLM omitted top-level tasks[]
  const finalTasks =
    structuredTasks.length > 0
      ? structuredTasks
      : proposedActions
          .filter((a) => a.tool === 'create_task')
          .map((a) => a.params);

  // If LLM provided structured tasks without create_task actions, synthesize create_task actions
  const finalActions =
    proposedActions.length > 0
      ? proposedActions
      : finalTasks.map((t) => ({
          tool: 'create_task',
          description: `Create task: ${t.title}`,
          requiresExplicitApproval: false,
          params: t
        }));

  if (finalTasks.length === 0 && finalActions.length === 0) {
    throw new ValidationError(
      'Agent response contained neither structured tasks nor valid tool actions'
    );
  }

  return {
    assistant_reply: assistantReply,
    plan_summary: planSummary,
    tasks: finalTasks,
    suggested_schedule: suggestedSchedule,
    proposed_actions: finalActions
  };
}
