import {
  SUPPORTED_PLANNER_TOOLS,
  ValidationError,
  validateStructuredPlanPayload
} from '../utils/validation.js';
import { SARVAM_AGENT_TOOLS } from './sarvamTools.js';
import { applyCalibrationToPlan } from './calibration.js';

export { SUPPORTED_PLANNER_TOOLS };

export function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new ValidationError('Empty response from Sarvam LLM');
  }

  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      } catch (err) {
        throw new ValidationError(`Malformed JSON in Sarvam response: ${err.message}`);
      }
    }
    throw new ValidationError('Could not extract structured JSON from Sarvam response');
  }
}

export function normalizePlanPayload(parsed, fallbackSummary = 'Action Plan') {
  return validateStructuredPlanPayload(parsed, fallbackSummary);
}

export function buildPlannerMessages({
  userPrompt,
  tasks = [],
  memories = [],
  activePlan = null,
  recentMessages = [],
  calibration = null
}) {
  const nowIso = new Date().toISOString();

  const taskSnapshot = tasks.slice(0, 20).map((t) => ({
    id: t.id,
    title: t.title,
    priority: t.priority,
    status: t.status,
    due_at: t.due_at,
    estimated_minutes: t.estimated_minutes,
    subtasks: (t.subtasks || []).map((s) => ({
      title: s.title,
      estimated_minutes: s.estimated_minutes,
      is_done: Boolean(s.is_done)
    }))
  }));

  const memorySnapshot = memories.map((m) => ({
    key: m.key,
    value: m.value,
    category: m.category
  }));

  const systemPrompt = `You are ProcrastiNATION, an energetic, sharp, anti-procrastination execution agent ("Stop scrolling. Start doing.").
Current UTC time: ${nowIso}.

Your job:
1. Understand natural-language instructions in English, Hindi, Marathi, or Hinglish.
2. Output strictly structured tasks with concrete micro-subtasks (each subtask MUST have estimated_minutes), ISO-8601 deadlines (or null if none), priority ("critical"|"high"|"medium"|"low"), and realistic total estimated_minutes.
3. Propose concrete tool actions the backend will execute only after user approval.
4. Never pretend an action already succeeded before approval, and never invent external email sending.
5. If the user is modifying an existing pending plan, update tasks, proposed_actions, and schedule cleanly.

Available tools for "proposed_actions":
- create_task: params { title, description, priority, category, due_at, estimated_minutes, scheduled_slot, subtasks: [{ title, estimated_minutes }] }
- update_task: params { task_id (or task_title), title?, priority?, due_at?, estimated_minutes?, scheduled_slot?, status? }
- break_into_subtasks: params { task_id (or task_title), subtasks: [{ title, estimated_minutes }] }
- generate_draft: params { draft_type ("study_notes"|"presentation_outline"|"email_draft"|"starter_draft"), topic, task_title?, to_hint?, subject?, context?, slide_count? }
- generate_study_notes: params { topic, task_title?, focus_areas? }
- create_presentation_outline: params { topic, slide_count?, audience?, task_title? }
- generate_email_draft: params { to_hint, subject, context, tone?, task_title? }
- organize_by_priority: params { rationale }
- update_task_status: params { task_id (or task_title), status }
- start_focus: params { task_title, duration_minutes, goal }
- save_memory: params { key, value, category }

Respond ONLY with valid JSON matching this exact schema:
{
  "assistant_reply": "Concise, motivating explanation (2-3 sentences).",
  "plan_summary": "Short headline for this action plan",
  "tasks": [
    {
      "title": "Actionable task title",
      "description": "What done looks like",
      "priority": "critical",
      "category": "study",
      "due_at": "2026-12-26T18:00:00.000Z",
      "estimated_minutes": 45,
      "scheduled_slot": "Tonight 8:00 PM",
      "subtasks": [
        { "title": "First small concrete step", "estimated_minutes": 15 },
        { "title": "Second concrete step", "estimated_minutes": 30 }
      ]
    }
  ],
  "suggested_schedule": [
    { "time_block": "Tonight 8:00 PM - 8:45 PM", "focus": "Task title", "estimated_minutes": 45 }
  ],
  "proposed_actions": [
    {
      "tool": "create_task",
      "description": "Human-readable action summary",
      "requiresExplicitApproval": false,
      "params": {}
    }
  ]
}

User's current tasks: ${JSON.stringify(taskSnapshot)}
User's saved AI memories: ${JSON.stringify(memorySnapshot)}
${
  calibration
    ? `User's historical estimation & snooze calibration: ${JSON.stringify(calibration)}`
    : ''
}
${
  activePlan
    ? `Current pending plan being discussed/modified: ${JSON.stringify({
        summary: activePlan.summary,
        tasks: activePlan.tasks || [],
        suggested_schedule: activePlan.suggested_schedule,
        proposed_actions: activePlan.proposed_actions
      })}`
    : ''
}`;

  const history = recentMessages
    .slice(-6)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));

  return [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: userPrompt }
  ];
}

export async function generateAgentPlan({
  sarvamClient,
  userId,
  userPrompt,
  tasks,
  memories,
  activePlan = null,
  recentMessages = [],
  calibration = null,
  model = undefined
}) {
  const messages = buildPlannerMessages({
    userPrompt,
    tasks,
    memories,
    activePlan,
    recentMessages,
    calibration
  });

  const completion = await sarvamClient.chatCompletions({
    messages,
    ...(model ? { model } : {}),
    temperature: 0.25,
    max_tokens: 6000,
    ...(model !== 'gemma4' && model !== 'sarvam-105b-conversations'
      ? { reasoning_effort: 'low' }
      : {}),
    tools: SARVAM_AGENT_TOOLS,
    tool_choice: 'auto',
    sessionAffinity: userId
  });

  const msg = completion?.choices?.[0]?.message || {};
  let plan;
  if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
    const proposedFromTools = msg.tool_calls.map((tc) => {
      let args = {};
      try {
        args = typeof tc.function?.arguments === 'string'
          ? JSON.parse(tc.function.arguments)
          : tc.function?.arguments || {};
      } catch {
        args = {};
      }
      return {
        tool: tc.function?.name,
        description:
          args.title || args.topic || args.subject || args.goal || tc.function?.name,
        requiresExplicitApproval: false,
        params: args
      };
    });

    plan = normalizePlanPayload(
      {
        assistant_reply:
          typeof msg.content === 'string' && msg.content.trim()
            ? msg.content.trim()
            : `Proposed ${proposedFromTools.length} tool call(s) ready for your review and approval.`,
        plan_summary: userPrompt.slice(0, 72) || 'Agent Tool Plan',
        proposed_actions: proposedFromTools
      },
      userPrompt.slice(0, 72)
    );
  } else {
    const rawContent = msg.content || '';
    try {
      const parsed = extractJsonObject(rawContent);
      plan = normalizePlanPayload(parsed, userPrompt.slice(0, 72));
    } catch {
      const retryCompletion = await sarvamClient.chatCompletions({
        messages,
        ...(model ? { model } : {}),
        temperature: 0.1,
        max_tokens: 6000,
        ...(model !== 'gemma4' && model !== 'sarvam-105b-conversations'
          ? { reasoning_effort: 'low' }
          : {}),
        response_format: { type: 'json_object' },
        sessionAffinity: userId
      });
      const retryContent = retryCompletion?.choices?.[0]?.message?.content || '';
      const retryParsed = extractJsonObject(retryContent);
      plan = normalizePlanPayload(retryParsed, userPrompt.slice(0, 72));
    }
  }

  return applyCalibrationToPlan(plan, calibration);
}
