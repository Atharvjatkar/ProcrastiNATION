import { cleanString, validatePositiveInt } from '../utils/validation.js';
import { formatIstDisplay, resolveDeadlinePhrase } from '../utils/dateResolver.js';
import { buildDailySummary } from '../routes/productivity.js';
import { extractJsonObject } from './agentPlanner.js';
import { runDeadlineRescue } from './deadlineRescue.js';
import { SarvamApiError } from './sarvamClient.js';

const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };

const SUPPORTED_VOICE_LANGUAGES = new Set(['en-IN', 'hi-IN', 'mr-IN']);

export function normalizeVoiceLanguageCode(langHint, text = '') {
  const cleaned = cleanString(langHint || '', 20);
  if (SUPPORTED_VOICE_LANGUAGES.has(cleaned)) {
    return cleaned;
  }
  const lower = cleaned.toLowerCase();
  if (lower === 'hinglish' || lower === 'hi') return 'hi-IN';
  if (lower === 'mr') return 'mr-IN';
  if (lower === 'en') return 'en-IN';

  // Heuristic for Marathi vs Hindi Devanagari markers when auto/unknown on text input
  const raw = String(text || '');
  if (/[\u0900-\u097f]/.test(raw)) {
    if (/(काय|उद्या|परवा|माझ|माझ्या|कराय|सुरू|मदत|प्रलंबित|तास|आहेत|पुढे|ढेकल|ढकल|काम)/u.test(raw)) {
      return 'mr-IN';
    }
    return 'hi-IN';
  }
  return 'en-IN';
}

/**
 * Translates common Hindi / Marathi relative temporal expressions into canonical English
 * phrases before passing to the deterministic Phase 1 IST dateResolver.
 */
export function normalizeMultilingualDatePhrase(rawPhrase) {
  let s = cleanString(rawPhrase || '', 140);
  if (!s) return 'not found';

  const replacements = [
    [/कल(?:\s*तक)?|उद्या(?:वर|ला|पर्यंत|चा|ची|चे)?|kal|udya/gi, 'tomorrow'],
    [/परसों(?:\s*तक)?|परवा(?:पर्यंत|ला)?|parso|parva/gi, 'in 2 days'],
    [/आज(?:च्या|चा|ला|पर्यंत)?|aaj/gi, 'today'],
    [/सुबह|सकाळी|subah/gi, '9:00 AM'],
    [/शाम|संध्याकाळी|shaam/gi, '6:00 PM'],
    [/रात|रात्री|raat/gi, '9:00 PM'],
    [/अगले|पुढच्या|पुढील/gi, 'next'],
    [/सोमवार(?:पर्यंत|ला)?/gi, 'Monday'],
    [/मंगलवार|मंगळवार(?:पर्यंत|ला)?/gi, 'Tuesday'],
    [/बुधवार(?:पर्यंत|ला)?/gi, 'Wednesday'],
    [/गुरुवार(?:पर्यंत|ला)?/gi, 'Thursday'],
    [/शुक्रवार(?:पर्यंत|ला)?/gi, 'Friday'],
    [/शनिवार(?:पर्यंत|ला)?/gi, 'Saturday'],
    [/रविवार(?:पर्यंत|ला)?/gi, 'Sunday']
  ];

  for (const [pattern, target] of replacements) {
    s = s.replace(pattern, ` ${target} `);
  }

  return s.replace(/\s+/g, ' ').trim();
}

export function sortTasksByUrgency(tasks) {
  return [...tasks].sort((a, b) => {
    const aDue = a.due_at ? Date.parse(a.due_at) : Infinity;
    const bDue = b.due_at ? Date.parse(b.due_at) : Infinity;
    if (aDue !== bDue) return aDue - bDue;
    const pa = PRIORITY_RANK[a.priority] ?? 2;
    const pb = PRIORITY_RANK[b.priority] ?? 2;
    return pa - pb;
  });
}

function isGenericDeicticReference(query) {
  const q = cleanString(query || '', 100).toLowerCase();
  if (!q) return true;
  return /^(this|it|this task|that task|the task|this one|current task|ye task|yeh task|is task|यह काम|इस टास्क|यह टास्क|हे काम|हा टास्क)$/i.test(
    q
  );
}

export function matchTaskByQuery(
  activeTasks,
  taskQuery = '',
  contextTaskId = null,
  isExplicitClarification = false
) {
  if (contextTaskId) {
    const exactId = activeTasks.find((t) => t.id === contextTaskId);
    if (exactId && (isExplicitClarification || !taskQuery || isGenericDeicticReference(taskQuery))) {
      return { matched: exactId, ambiguous: false, candidates: [] };
    }
  }

  if (!taskQuery || isGenericDeicticReference(taskQuery)) {
    if (activeTasks.length === 1) {
      return { matched: activeTasks[0], ambiguous: false, candidates: [] };
    }
    return {
      matched: null,
      ambiguous: activeTasks.length > 1,
      candidates: activeTasks.slice(0, 6)
    };
  }

  const normQuery = taskQuery.toLowerCase().trim();
  const exact = activeTasks.find((t) => t.title.toLowerCase() === normQuery);
  if (exact) return { matched: exact, ambiguous: false, candidates: [] };

  const partialMatches = activeTasks.filter((t) => {
    const lt = t.title.toLowerCase();
    return lt.includes(normQuery) || normQuery.split(/\s+/).filter((w) => w.length >= 3).some((w) => lt.includes(w));
  });

  if (partialMatches.length === 1) {
    return { matched: partialMatches[0], ambiguous: false, candidates: [] };
  }
  if (partialMatches.length > 1) {
    return { matched: null, ambiguous: true, candidates: partialMatches.slice(0, 6) };
  }

  return {
    matched: null,
    ambiguous: activeTasks.length > 0,
    candidates: activeTasks.slice(0, 6)
  };
}

function localizeClarificationPrompt(langCode, rawCommand) {
  if (langCode === 'hi-IN') {
    return `आप किस टास्क की बात कर रहे हैं ("${rawCommand}")? कृपया नीचे दिए विकल्पों में से एक चुनें या टास्क का नाम बोलें।`;
  }
  if (langCode === 'mr-IN') {
    return `तुम्ही कोणत्या कामाबद्दल बोलत आहात ("${rawCommand}")? कृपया खालील यादीतून काम निवडा किंवा कामाचे नाव सांगा.`;
  }
  return `Which task do you mean? Pick one from the list below or say the task name so I don't modify the wrong one.`;
}

function localizeNoTasksReply(langCode) {
  if (langCode === 'hi-IN') {
    return 'अभी आपके पास कोई पेंडिंग टास्क नहीं है। नया टास्क जोड़ें और फिर मुझसे पूछें!';
  }
  if (langCode === 'mr-IN') {
    return 'सध्या तुमच्याकडे कोणतेही प्रलंबित काम नाही. नवीन काम जोडा आणि मला पुन्हा विचारा!';
  }
  return 'You have no pending tasks right now! Add a task or upload a PDF to get started.';
}

function localizeAmbiguousDatePrompt(langCode) {
  if (langCode === 'hi-IN') {
    return 'माफ़ कीजिए, मैं तारीख ठीक से समझ नहीं पाया। कृपया स्पष्ट तारीख या दिन बोलें, जैसे "कल शाम 5 बजे"।';
  }
  if (langCode === 'mr-IN') {
    return 'क्षमस्व, मला तारीख नीट समजली नाही. कृपया स्पष्ट दिवस सांगा, उदा. "उद्या संध्याकाळी ५ वाजता".';
  }
  return 'I could not resolve that target date clearly. Please specify a clear day like "tomorrow 5pm" or "next Friday".';
}

const VOICE_COMMAND_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'what_next',
      description: 'Recommend what single pending task to work on right now ("What should I do next?", "आगे क्या करूं?", "पुढे काय करू?").',
      parameters: {
        type: 'object',
        properties: {
          response_language_code: { type: 'string', enum: ['en-IN', 'hi-IN', 'mr-IN'] },
          two_minute_action: { type: 'string' },
          spoken_reply: { type: 'string', description: 'Warm 1-2 sentence reply in response_language_code.' }
        },
        required: ['response_language_code', 'spoken_reply']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'help_start',
      description: 'Help user overcome inertia and start a task with a 2-minute move and starter draft ("Help me start", "शुरू करने में मदद करो", "सुरू करायला मदत कर").',
      parameters: {
        type: 'object',
        properties: {
          response_language_code: { type: 'string', enum: ['en-IN', 'hi-IN', 'mr-IN'] },
          task_query: { type: 'string', description: 'Task name if named, or "this task" if unspecified.' },
          two_minute_action: { type: 'string' },
          starter_draft_title: { type: 'string' },
          spoken_reply: { type: 'string' }
        },
        required: ['response_language_code', 'spoken_reply']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'reschedule_task',
      description: 'Move/postpone a task deadline ("Move this task to tomorrow", "इस टास्क को कल कर दो", "हे काम उद्यावर ढकल").',
      parameters: {
        type: 'object',
        properties: {
          response_language_code: { type: 'string', enum: ['en-IN', 'hi-IN', 'mr-IN'] },
          task_query: { type: 'string', description: 'Exact task title if mentioned, else "this task" when the user used a pronoun like "this task" / "हे काम" / "इस टास्क".' },
          deadline_raw: { type: 'string', description: 'Raw target date phrase e.g. "tomorrow", "कल", "उद्या", "next Friday 5pm".' },
          spoken_reply: { type: 'string' }
        },
        required: ['response_language_code', 'task_query', 'deadline_raw', 'spoken_reply']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'time_budget_rescue',
      description: 'User has strictly limited time and needs an MVP cut/rescue plan ("I have only two hours", "मेरे पास सिर्फ दो घंटे हैं", "माझ्याकडे फक्त 2 तास आहेत").',
      parameters: {
        type: 'object',
        properties: {
          response_language_code: { type: 'string', enum: ['en-IN', 'hi-IN', 'mr-IN'] },
          task_query: { type: 'string' },
          available_minutes: { type: 'number', description: 'Total minutes available, e.g. 120 for two hours.' },
          spoken_reply: { type: 'string' }
        },
        required: ['response_language_code', 'available_minutes', 'spoken_reply']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'summarise_pending',
      description: 'Summarise all pending tasks and assignments ("Summarise my pending assignments", "बाकी काम बताओ", "प्रलंबित कामांचा सारांश दे").',
      parameters: {
        type: 'object',
        properties: {
          response_language_code: { type: 'string', enum: ['en-IN', 'hi-IN', 'mr-IN'] },
          spoken_reply: { type: 'string', description: 'Concise 1-2 sentence overview in response_language_code.' }
        },
        required: ['response_language_code', 'spoken_reply']
      }
    }
  }
];

function normalizeIntentName(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'what_next' || s.includes('next') || s.includes('recommend')) return 'what_next';
  if (s === 'help_start' || s.includes('start')) return 'help_start';
  if (s === 'reschedule_task' || s.includes('reschedule') || s.includes('move') || s.includes('postpone')) return 'reschedule_task';
  if (s === 'time_budget_rescue' || s.includes('rescue') || s.includes('time') || s.includes('budget')) return 'time_budget_rescue';
  if (s === 'summarise_pending' || s.includes('summar') || s.includes('pending')) return 'summarise_pending';
  return 'what_next';
}

const VOICE_ROUTER_SYSTEM_PROMPT = `You are the Voice Command Router for ProcrastiNATION ("Stop scrolling. Start doing.").
The user gave a voice/text command in English, Hindi, Marathi, or Hinglish.
Call the single best matching tool function from: what_next, help_start, reschedule_task, time_budget_rescue, summarise_pending.
RULES:
- NEVER compute calendar dates — pass the raw date phrase (e.g. "tomorrow", "कल", "उद्या", "next Friday") in deadline_raw.
- If user says "this task" / "हे काम" / "इस टास्क" without naming a specific task title and selected_task_id is null, set task_query="this task".
- Always set response_language_code to "en-IN", "hi-IN", or "mr-IN" matching the user's command language.
- Provide a natural 1-2 sentence spoken_reply matching response_language_code.`;

async function invokeVoiceRouter({ sarvamClient, userId, cleanedTranscript, preferredLang, contextTaskId, activeTasks }) {
  const userContent = JSON.stringify({
    user_command: cleanedTranscript,
    preferred_language_code: preferredLang,
    selected_task_id: contextTaskId || null,
    active_tasks: activeTasks.map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      status: t.status,
      due_at: t.due_at,
      estimated_minutes: t.estimated_minutes
    }))
  });

  const parseChoice = (completion) => {
    const msg = completion?.choices?.[0]?.message;
    const toolCall = Array.isArray(msg?.tool_calls) ? msg.tool_calls[0] : null;
    if (toolCall?.function?.name) {
      let args = {};
      try {
        args =
          typeof toolCall.function.arguments === 'string'
            ? JSON.parse(toolCall.function.arguments || '{}')
            : toolCall.function.arguments || {};
      } catch {
        args = {};
      }
      return { intent: normalizeIntentName(toolCall.function.name), ...args };
    }
    const raw = msg?.content || '';
    if (!raw.trim()) return null;
    const obj = extractJsonObject(raw);
    return { ...obj, intent: normalizeIntentName(obj.intent) };
  };

  try {
    const completion = await sarvamClient.chatCompletions({
      messages: [
        { role: 'system', content: VOICE_ROUTER_SYSTEM_PROMPT },
        { role: 'user', content: userContent }
      ],
      tools: VOICE_COMMAND_TOOLS,
      tool_choice: 'auto',
      temperature: 0.1,
      max_tokens: 1500,
      reasoning_effort: 'low',
      sessionAffinity: userId
    });
    const parsed = parseChoice(completion);
    if (parsed) return parsed;
  } catch {
    // Fall through to strict JSON retry without tool wrappers
  }

  let fallbackCompletion;
  fallbackCompletion = await sarvamClient.chatCompletions({
    messages: [
      {
        role: 'system',
        content: `Classify the command strictly into ONE intent: what_next, help_start, reschedule_task, time_budget_rescue, or summarise_pending. Respond ONLY with valid flat JSON: {"intent":"...","response_language_code":"en-IN|hi-IN|mr-IN","task_query":"...","deadline_raw":"...","available_minutes":120,"two_minute_action":"...","spoken_reply":"..."}. Never include unescaped quotes or newlines.`
      },
      { role: 'user', content: userContent }
    ],
    temperature: 0.0,
    max_tokens: 1500,
    reasoning_effort: 'none',
    response_format: { type: 'json_object' },
    sessionAffinity: userId
  });
  try {
    const parsed = parseChoice(fallbackCompletion);
    if (!parsed) {
      throw new Error('Empty JSON payload');
    }
    return parsed;
  } catch {
    throw new SarvamApiError(
      'Sarvam AI returned malformed JSON for your voice command after retrying. No tasks were changed — please try again.',
      { status: 422, code: 'LLM_INVALID_JSON' }
    );
  }
}

export async function processVoiceCommand({
  db,
  sarvamClient,
  userId,
  transcript,
  languageHint = 'unknown',
  contextTaskId = null,
  isExplicitClarification = false,
  now = new Date()
}) {
  const cleanedTranscript = cleanString(transcript, 1000);
  if (!cleanedTranscript) {
    return {
      status: 'silence',
      transcript: '',
      spoken_reply: 'No speech detected. Hold Push-to-Talk cleanly or type your command below.'
    };
  }

  const allTasks = db
    .prepare(
      `SELECT id, title, description, priority, category, status, due_at, estimated_minutes, actual_minutes, snooze_count
       FROM tasks WHERE user_id = ?`
    )
    .all(userId);

  const activeTasks = sortTasksByUrgency(allTasks.filter((t) => t.status !== 'done'));
  for (const t of activeTasks) {
    t.subtasks = db
      .prepare('SELECT id, title, is_done, estimated_minutes FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC')
      .all(t.id);
  }

  const preferredLang = normalizeVoiceLanguageCode(languageHint, cleanedTranscript);

  const routed = await invokeVoiceRouter({
    sarvamClient,
    userId,
    cleanedTranscript,
    preferredLang,
    contextTaskId,
    activeTasks
  });

  const intent = cleanString(routed?.intent || 'what_next', 40);
  const langCode = SUPPORTED_VOICE_LANGUAGES.has(preferredLang) && languageHint !== 'unknown' && languageHint !== 'auto'
    ? preferredLang
    : normalizeVoiceLanguageCode(routed?.response_language_code || preferredLang, cleanedTranscript);

  const taskQuery = cleanString(routed?.task_query || '', 160);

  // 1. No active tasks at all
  if (activeTasks.length === 0) {
    return {
      status: 'answered',
      intent,
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: false,
      needs_clarification: false,
      spoken_reply: localizeNoTasksReply(langCode)
    };
  }

  // 2. Read-only: "What should I do next?"
  if (intent === 'what_next') {
    const topTask = activeTasks[0];
    const twoMin =
      cleanString(routed?.two_minute_action, 260) ||
      `Open "${topTask.title}" and complete its very first step for 2 minutes.`;
    const spoken =
      cleanString(routed?.spoken_reply, 360) ||
      `Next up: "${topTask.title}" (${topTask.priority} priority). ${twoMin}`;

    return {
      status: 'answered',
      intent: 'what_next',
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: false,
      needs_clarification: false,
      recommended_task: {
        id: topTask.id,
        title: topTask.title,
        priority: topTask.priority,
        due_at: topTask.due_at,
        due_display: topTask.due_at ? formatIstDisplay(new Date(topTask.due_at)) : 'No deadline'
      },
      two_minute_action: twoMin,
      spoken_reply: spoken
    };
  }

  // 3. Read-only: "Summarise my pending assignments"
  if (intent === 'summarise_pending') {
    const summary = buildDailySummary(db, userId);
    const pendingList = activeTasks.slice(0, 6).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      due_display: t.due_at ? formatIstDisplay(new Date(t.due_at)) : 'No deadline',
      estimated_minutes: t.estimated_minutes
    }));
    const spoken = cleanString(routed?.spoken_reply, 420) || summary.spokenSummary;

    return {
      status: 'answered',
      intent: 'summarise_pending',
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: false,
      needs_clarification: false,
      pending_count: activeTasks.length,
      pending_tasks: pendingList,
      daily_summary: summary,
      spoken_reply: spoken
    };
  }

  // 4. Mutation (Approval Required): "Help me start"
  if (intent === 'help_start') {
    const resolution =
      !taskQuery || isGenericDeicticReference(taskQuery)
        ? contextTaskId
          ? matchTaskByQuery(activeTasks, '', contextTaskId)
          : { matched: activeTasks[0], ambiguous: false, candidates: [] }
        : matchTaskByQuery(activeTasks, taskQuery, contextTaskId);

    if (!resolution.matched && resolution.ambiguous) {
      return {
        status: 'needs_clarification',
        intent: 'help_start',
        transcript: cleanedTranscript,
        language_code: langCode,
        requires_confirmation: false,
        needs_clarification: true,
        candidate_tasks: resolution.candidates.map((t) => ({
          id: t.id,
          title: t.title,
          priority: t.priority,
          due_at: t.due_at
        })),
        pending_command: { intent: 'help_start', original_transcript: cleanedTranscript },
        spoken_reply: localizeClarificationPrompt(langCode, cleanedTranscript)
      };
    }

    const target = resolution.matched || activeTasks[0];
    const twoMin =
      cleanString(routed?.two_minute_action, 260) ||
      `Open "${target.title}" and finish the first concrete step in 2 minutes.`;
    const draftTitle =
      cleanString(routed?.starter_draft_title, 180) || `Starter Draft: ${target.title}`;
    const bullets = Array.isArray(routed?.starter_draft_bullets)
      ? routed.starter_draft_bullets.map((b) => cleanString(String(b), 240)).filter(Boolean)
      : [];
    const draftMarkdown =
      bullets.length > 0
        ? `## Starter Kickoff: ${target.title}\n\n**2-Minute First Move:** ${twoMin}\n\n${bullets.join('\n')}`
        : `## Starter Kickoff: ${target.title}\n\n**2-Minute First Move:** ${twoMin}`;

    const proposedActions = [
      {
        tool: 'generate_draft',
        description: `Save starter draft for "${target.title}"`,
        requiresExplicitApproval: false,
        params: {
          draft_type: 'starter_draft',
          topic: target.title,
          task_id: target.id,
          task_title: target.title,
          title: draftTitle,
          pre_generated_markdown: draftMarkdown
        }
      },
      {
        tool: 'start_focus',
        description: `Start 25m focus session on "${target.title}"`,
        requiresExplicitApproval: false,
        params: {
          task_id: target.id,
          task_title: target.title,
          duration_minutes: Math.min(25, Math.max(10, target.estimated_minutes || 25)),
          goal: twoMin
        }
      }
    ];

    const spoken =
      cleanString(routed?.spoken_reply, 360) ||
      `Ready to kick off "${target.title}". Confirm below to save your starter draft and launch a focus sprint.`;

    return {
      status: 'pending_confirmation',
      intent: 'help_start',
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: true,
      needs_clarification: false,
      target_task: { id: target.id, title: target.title },
      two_minute_action: twoMin,
      plan_summary: `Voice Kickoff: ${target.title}`,
      proposed_actions: proposedActions,
      spoken_reply: spoken
    };
  }

  // 5. Mutation (Approval Required): "Move this task to tomorrow" -> clarify if unclear + reuse Phase 1 dateResolver!
  if (intent === 'reschedule_task') {
    const resolution = matchTaskByQuery(
      activeTasks,
      taskQuery,
      contextTaskId,
      isExplicitClarification
    );
    const modelDateRaw = cleanString(routed?.deadline_raw || '', 140);
    const candidatePhrase =
      modelDateRaw && modelDateRaw.toLowerCase() !== 'not found'
        ? modelDateRaw
        : cleanedTranscript;
    let normalizedPhrase = normalizeMultilingualDatePhrase(candidatePhrase);
    let resolvedDate = resolveDeadlinePhrase(normalizedPhrase, { referenceDate: now });
    if (!resolvedDate.due_at && candidatePhrase !== cleanedTranscript) {
      normalizedPhrase = normalizeMultilingualDatePhrase(cleanedTranscript);
      resolvedDate = resolveDeadlinePhrase(normalizedPhrase, { referenceDate: now });
    }

    if (!resolution.matched || resolution.ambiguous) {
      return {
        status: 'needs_clarification',
        intent: 'reschedule_task',
        transcript: cleanedTranscript,
        language_code: langCode,
        requires_confirmation: false,
        needs_clarification: true,
        candidate_tasks: (resolution.candidates.length > 0 ? resolution.candidates : activeTasks.slice(0, 6)).map(
          (t) => ({
            id: t.id,
            title: t.title,
            priority: t.priority,
            due_at: t.due_at
          })
        ),
        pending_command: {
          intent: 'reschedule_task',
          deadline_raw: normalizedPhrase,
          original_transcript: cleanedTranscript
        },
        spoken_reply: localizeClarificationPrompt(langCode, cleanedTranscript)
      };
    }

    if (!resolvedDate.due_at) {
      return {
        status: 'needs_clarification',
        intent: 'reschedule_task',
        transcript: cleanedTranscript,
        language_code: langCode,
        requires_confirmation: false,
        needs_clarification: true,
        target_task: { id: resolution.matched.id, title: resolution.matched.title },
        candidate_tasks: [{ id: resolution.matched.id, title: resolution.matched.title, priority: resolution.matched.priority }],
        spoken_reply: localizeAmbiguousDatePrompt(langCode)
      };
    }

    const target = resolution.matched;
    const proposedActions = [
      {
        tool: 'update_task',
        description: `Move "${target.title}" deadline to ${resolvedDate.deadline_display}`,
        requiresExplicitApproval: true,
        params: {
          task_id: target.id,
          task_title: target.title,
          due_at: resolvedDate.due_at,
          deadline: resolvedDate.due_at,
          deadline_raw: resolvedDate.deadline_raw,
          deadline_display: resolvedDate.deadline_display,
          deadline_weekday: resolvedDate.deadline_weekday
        }
      }
    ];

    let defaultSpoken = `Confirm to move "${target.title}" to ${resolvedDate.deadline_display}. Nothing has been changed yet.`;
    if (langCode === 'hi-IN') {
      defaultSpoken = `"${target.title}" को ${resolvedDate.deadline_display} पर शिफ्ट करने के लिए नीचे कन्फ़र्म करें।`;
    } else if (langCode === 'mr-IN') {
      defaultSpoken = `"${target.title}" हे काम ${resolvedDate.deadline_display} पर्यंत पुढे ढकलण्यासाठी खाली कन्फर्म करा.`;
    }

    return {
      status: 'pending_confirmation',
      intent: 'reschedule_task',
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: true,
      needs_clarification: false,
      target_task: { id: target.id, title: target.title },
      resolved_deadline: resolvedDate,
      plan_summary: `Reschedule "${target.title}" → ${resolvedDate.deadline_display}`,
      proposed_actions: proposedActions,
      spoken_reply: defaultSpoken
    };
  }

  // 6. Mutation (Approval Required): "I have only two hours" -> reuse Phase 2 runDeadlineRescue!
  if (intent === 'time_budget_rescue') {
    const minutesBudget = validatePositiveInt(routed?.available_minutes, 120, 10, 480);
    let target = null;
    if (contextTaskId || (taskQuery && !isGenericDeicticReference(taskQuery))) {
      const res = matchTaskByQuery(activeTasks, taskQuery, contextTaskId);
      target = res.matched;
    }
    const rescueTargets = target ? [target, ...activeTasks.filter((t) => t.id !== target.id)] : activeTasks;
    const primary = rescueTargets[0];

    const rescue = await runDeadlineRescue({
      sarvamClient,
      userId,
      targetTasks: rescueTargets,
      essentialDeliverables: `Fit core deliverables into ${minutesBudget} minutes from voice command: "${cleanedTranscript}"`,
      availableMinutesInput: minutesBudget,
      mode: 'rescue',
      now
    });

    const proposedActions = [
      {
        tool: 'update_task',
        description: `Apply ${rescue.budget_minutes}m MVP rescue scope to "${primary.title}"`,
        requiresExplicitApproval: true,
        params: {
          task_id: primary.id,
          task_title: primary.title,
          priority: 'critical',
          estimated_minutes: rescue.scheduled_minutes,
          mvp_subtasks: rescue.keep_items
        }
      },
      {
        tool: 'generate_draft',
        description: `Save rescue outline: ${rescue.starter_outline.title}`,
        requiresExplicitApproval: false,
        params: {
          draft_type: 'starter_draft',
          topic: primary.title,
          task_id: primary.id,
          task_title: primary.title,
          title: rescue.starter_outline.title,
          pre_generated_markdown: rescue.starter_outline.content_markdown
        }
      },
      {
        tool: 'start_focus',
        description: `Start rescued sprint (${rescue.scheduled_minutes}m)`,
        requiresExplicitApproval: false,
        params: {
          task_id: primary.id,
          task_title: primary.title,
          duration_minutes: Math.max(5, Math.min(45, rescue.keep_items[0]?.estimated_minutes || rescue.scheduled_minutes)),
          goal: rescue.two_minute_action
        }
      }
    ];

    const spoken =
      cleanString(routed?.spoken_reply, 380) ||
      `${rescue.unrealistic_reason || rescue.rescue_summary} Confirm below to apply your ${rescue.budget_minutes}-minute rescue plan.`;

    return {
      status: 'pending_confirmation',
      intent: 'time_budget_rescue',
      transcript: cleanedTranscript,
      language_code: langCode,
      requires_confirmation: true,
      needs_clarification: false,
      target_task: { id: primary.id, title: primary.title },
      rescue,
      plan_summary: `Voice Rescue (${rescue.budget_minutes}m): ${primary.title}`,
      proposed_actions: proposedActions,
      spoken_reply: spoken
    };
  }

  // Fallback safe read-only answer
  return {
    status: 'answered',
    intent,
    transcript: cleanedTranscript,
    language_code: langCode,
    requires_confirmation: false,
    needs_clarification: false,
    spoken_reply:
      cleanString(routed?.spoken_reply, 360) ||
      `Top pending task is "${activeTasks[0].title}". Confirm if you'd like me to start or reschedule it.`
  };
}
