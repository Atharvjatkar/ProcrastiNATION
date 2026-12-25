import { cleanString, validatePositiveInt } from '../utils/validation.js';
import { getIstParts } from '../utils/dateResolver.js';
import { extractJsonObject } from './agentPlanner.js';
import { SarvamApiError } from './sarvamClient.js';

function formatIstClock(date) {
  const parts = getIstParts(date);
  const hr12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const ampm = parts.hour >= 12 ? 'PM' : 'AM';
  const minStr = String(parts.minute).padStart(2, '0');
  return `${hr12}:${minStr} ${ampm}`;
}

export function computeRescueBudget({
  targetTasks = [],
  availableMinutesInput = null,
  now = new Date()
}) {
  const hasExplicitInput =
    availableMinutesInput !== undefined &&
    availableMinutesInput !== null &&
    availableMinutesInput !== '';
  const requestedMinutes = hasExplicitInput
    ? validatePositiveInt(availableMinutesInput, 45, 5, 480)
    : null;

  // Find earliest deadline among target tasks
  const datedTasks = targetTasks
    .filter((t) => t.due_at)
    .map((t) => ({ task: t, dueMs: new Date(t.due_at).getTime() }))
    .filter((x) => !Number.isNaN(x.dueMs))
    .sort((a, b) => a.dueMs - b.dueMs);

  const primaryDueMs = datedTasks.length > 0 ? datedTasks[0].dueMs : null;
  const minutesUntilDeadline =
    primaryDueMs !== null ? Math.floor((primaryDueMs - now.getTime()) / 60000) : null;

  let deadlineStatus = 'upcoming';
  let budgetMinutes = 45;

  if (minutesUntilDeadline === null) {
    deadlineStatus = 'no_deadline';
    budgetMinutes = requestedMinutes ?? 45;
  } else if (minutesUntilDeadline <= 0) {
    deadlineStatus = 'passed';
    budgetMinutes = requestedMinutes ?? 30;
  } else if (minutesUntilDeadline < 30) {
    deadlineStatus = 'critical_under_30m';
    budgetMinutes = requestedMinutes
      ? Math.min(minutesUntilDeadline, requestedMinutes)
      : minutesUntilDeadline;
  } else {
    deadlineStatus = 'upcoming';
    budgetMinutes = requestedMinutes
      ? Math.min(minutesUntilDeadline, requestedMinutes)
      : Math.min(minutesUntilDeadline, 240);
  }

  budgetMinutes = Math.max(5, budgetMinutes);

  // Sum incomplete work minutes across target tasks
  let remainingEstimatedMinutes = 0;
  for (const t of targetTasks) {
    const subs = Array.isArray(t.subtasks) ? t.subtasks : [];
    if (subs.length > 0) {
      const incompleteSum = subs
        .filter((s) => !s.is_done)
        .reduce((acc, s) => acc + (s.estimated_minutes || 15), 0);
      remainingEstimatedMinutes += incompleteSum;
    } else {
      remainingEstimatedMinutes += Math.max(
        5,
        (t.estimated_minutes || 30) - (t.actual_minutes || 0)
      );
    }
  }

  let isRealistic = true;
  let unrealisticReason = null;

  if (deadlineStatus === 'passed') {
    isRealistic = false;
    const overdueMins = Math.abs(minutesUntilDeadline);
    unrealisticReason = `Deadline already passed ${
      overdueMins >= 60
        ? `${Math.round(overdueMins / 60)}h ${overdueMins % 60}m`
        : `${overdueMins}m`
    } ago. Switching to a ${budgetMinutes}m damage-control MVP sprint.`;
  } else if (remainingEstimatedMinutes > budgetMinutes) {
    isRealistic = false;
    unrealisticReason = `Remaining work needs ~${remainingEstimatedMinutes}m, but only ${budgetMinutes}m is available${
      minutesUntilDeadline !== null ? ` (${minutesUntilDeadline}m left until deadline)` : ''
    }. Full scope cannot fit — cutting non-essential items to an MVP.`;
  }

  return {
    deadline_status: deadlineStatus,
    minutes_until_deadline: minutesUntilDeadline,
    budget_minutes: budgetMinutes,
    remaining_estimated_minutes: remainingEstimatedMinutes,
    is_realistic: isRealistic,
    unrealistic_reason: unrealisticReason
  };
}

export function buildIstScheduleFromSteps({
  steps = [],
  budgetMinutes,
  now = new Date()
}) {
  const schedule = [];
  const kept = [];
  const overflowCuts = [];
  let remaining = Math.max(5, budgetMinutes);
  let cursorMs = now.getTime();

  for (const rawStep of steps) {
    const title = cleanString(
      typeof rawStep === 'string' ? rawStep : rawStep?.title,
      200
    );
    if (!title) continue;
    const rawMins = validatePositiveInt(
      typeof rawStep === 'object' ? rawStep?.estimated_minutes : 15,
      15,
      3,
      240
    );

    if (remaining < 3) {
      overflowCuts.push(`Deferred "${title}" (${rawMins}m) — exceeds ${budgetMinutes}m budget`);
      continue;
    }

    const allocated = Math.min(rawMins, remaining);
    const start = new Date(cursorMs);
    const end = new Date(cursorMs + allocated * 60000);
    cursorMs = end.getTime();
    remaining -= allocated;

    kept.push({ title, estimated_minutes: allocated });
    schedule.push({
      title,
      minutes: allocated,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      time_block: `${formatIstClock(start)} - ${formatIstClock(end)} IST`
    });
  }

  return {
    kept,
    schedule,
    overflowCuts,
    scheduled_minutes: budgetMinutes - remaining
  };
}

export async function runDeadlineRescue({
  sarvamClient,
  userId,
  targetTasks = [],
  availableMinutesInput = null,
  essentialDeliverables = '',
  mode = 'rescue',
  now = new Date()
}) {
  const budget = computeRescueBudget({
    targetTasks,
    availableMinutesInput,
    now
  });

  const primaryTask = targetTasks[0];
  const completedSteps = (primaryTask?.subtasks || [])
    .filter((s) => s.is_done)
    .map((s) => ({ title: s.title, estimated_minutes: s.estimated_minutes || 15 }));

  const incompleteSteps = (primaryTask?.subtasks || [])
    .filter((s) => !s.is_done)
    .map((s) => ({ title: s.title, estimated_minutes: s.estimated_minutes || 15 }));

  const systemPrompt = `DEADLINE RESCUE & REPLAN ENGINE.
You are helping a student/worker ship a minimum viable deliverable inside a strict ${budget.budget_minutes}-minute budget (deadline status: ${budget.deadline_status}, mode: ${mode}).
DO NOT invent clock times or schedule timestamps — the backend computes all Asia/Kolkata start/end times deterministically.

CRITICAL RULES:
1. Keep the sum of "keep_steps" estimated_minutes <= ${budget.budget_minutes} minutes (2 to 4 concrete steps).
2. NEVER undo or drop already completed steps: ${JSON.stringify(completedSteps)}. Only plan what remains.
3. Aggressively cut polish, optional extras, and low-value work into "cut_items" so the MVP fits inside ${budget.budget_minutes} minutes.
4. Provide ONE concrete "two_minute_action" doable in 120 seconds right now.
5. Provide "starter_outline_bullets" as an array of 3-5 short single-line bullet strings (no newlines inside strings).
6. Output valid single-line JSON strings only; never put unescaped newlines inside JSON strings.

Respond ONLY with valid JSON:
{
  "rescue_summary": "1-sentence MVP survival plan",
  "keep_steps": [
    { "title": "Concrete MVP step", "estimated_minutes": 10 }
  ],
  "cut_items": [
    "Cut/deferred non-essential item and why"
  ],
  "two_minute_action": "Exact 2-minute starting move",
  "starter_outline_title": "MVP Starter Outline: ...",
  "starter_outline_bullets": [
    "1. Core requirement to finish first",
    "2. Minimal verification check before submitting"
  ]
}`;

  const userPayload = JSON.stringify({
    budget_minutes: budget.budget_minutes,
    deadline_status: budget.deadline_status,
    is_realistic: budget.is_realistic,
    essential_deliverables:
      cleanString(essentialDeliverables, 500) ||
      'Core working submission that meets minimum rubric requirements',
    primary_task: {
      id: primaryTask.id,
      title: primaryTask.title,
      description: primaryTask.description,
      completed_steps: completedSteps,
      remaining_steps: incompleteSteps
    },
    other_active_tasks: targetTasks.slice(1).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      estimated_minutes: t.estimated_minutes
    }))
  });

  const callRescueModel = async (effort, temp, extraNote = '') => {
    const messages = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: extraNote ? `${userPayload}\n\nINSTRUCTION: ${extraNote}` : userPayload
      }
    ];
    return sarvamClient.chatCompletions({
      messages,
      temperature: temp,
      max_tokens: 6000,
      reasoning_effort: effort,
      response_format: { type: 'json_object' },
      sessionAffinity: userId
    });
  };

  let completion = await callRescueModel('low', 0.25);
  let choice = completion?.choices?.[0];
  let raw = choice?.message?.content || '';
  let parsed = null;
  try {
    parsed = extractJsonObject(raw);
  } catch {
    parsed = null;
  }

  const needsRetry =
    choice?.finish_reason === 'length' ||
    !parsed ||
    !Array.isArray(parsed.keep_steps) ||
    parsed.keep_steps.length === 0;

  if (needsRetry) {
    completion = await callRescueModel(
      'none',
      0.1,
      'Return strict valid JSON with 2-4 keep_steps and non-empty cut_items if work exceeds budget. Keep all JSON strings single-line.'
    );
    choice = completion?.choices?.[0];
    raw = choice?.message?.content || '';
    try {
      parsed = extractJsonObject(raw);
    } catch (err) {
      throw new SarvamApiError(
        `Sarvam returned invalid JSON for deadline rescue: ${err.message}`,
        { status: 502, code: 'RESCUE_PLAN_INVALID_JSON' }
      );
    }
  }

  if (choice?.finish_reason === 'length' || !parsed) {
    throw new SarvamApiError(
      'Sarvam rescue plan response was incomplete or truncated. Please try again.',
      { status: 502, code: 'RESCUE_PLAN_TRUNCATED' }
    );
  }

  const rawKeepSteps = Array.isArray(parsed?.keep_steps) && parsed.keep_steps.length > 0
    ? parsed.keep_steps
    : incompleteSteps.length > 0
      ? incompleteSteps.slice(0, 3)
      : [
          {
            title: `Ship core MVP for ${primaryTask.title}`,
            estimated_minutes: Math.min(20, budget.budget_minutes)
          }
        ];

  const scheduled = buildIstScheduleFromSteps({
    steps: rawKeepSteps,
    budgetMinutes: budget.budget_minutes,
    now
  });

  const cutItems = [
    ...(Array.isArray(parsed?.cut_items)
      ? parsed.cut_items.map((x) => cleanString(String(x), 240)).filter(Boolean)
      : []),
    ...scheduled.overflowCuts
  ];

  const rescueSummary =
    cleanString(parsed?.rescue_summary, 250) ||
    `MVP Rescue Plan (${scheduled.scheduled_minutes}m scheduled)`;
  const twoMinAction =
    cleanString(parsed?.two_minute_action, 300) ||
    `Open your workspace and complete "${scheduled.kept[0]?.title || primaryTask.title}" step 1 right now.`;
  const outlineTitle =
    cleanString(parsed?.starter_outline_title, 200) ||
    `MVP Starter Outline: ${primaryTask.title}`;
  const bulletsText = Array.isArray(parsed?.starter_outline_bullets)
    ? parsed.starter_outline_bullets
        .map((b) => cleanString(String(b), 300))
        .filter(Boolean)
        .join('\n')
    : '';
  const outlineMarkdown =
    cleanString(parsed?.starter_outline_markdown, 6000) ||
    bulletsText ||
    `## MVP Starter Outline\n${scheduled.kept.map((s, i) => `${i + 1}. ${s.title} (${s.estimated_minutes}m)`).join('\n')}`;

  return {
    ...budget,
    rescue_summary: rescueSummary,
    completed_steps_kept: completedSteps,
    keep_items: scheduled.kept,
    cut_items: cutItems,
    schedule: scheduled.schedule,
    scheduled_minutes: scheduled.scheduled_minutes,
    two_minute_action: twoMinAction,
    starter_outline: {
      title: outlineTitle,
      content_markdown: outlineMarkdown
    }
  };
}
