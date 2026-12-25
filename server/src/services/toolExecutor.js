import crypto from 'node:crypto';
import { logActivity } from '../db/database.js';
import {
  cleanString,
  VALID_MEMORY_CATEGORIES,
  validateIsoDate,
  validatePositiveInt,
  validatePriority,
  validateStatus
} from '../utils/validation.js';
import { extractJsonObject } from './agentPlanner.js';

function findUserTask(db, userId, { task_id, task_title }) {
  if (task_id) {
    const byId = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(task_id, userId);
    if (byId) return byId;
  }
  if (task_title) {
    const normalized = String(task_title).trim().toLowerCase();
    const all = db
      .prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
    const exact = all.find((t) => t.title.toLowerCase() === normalized);
    if (exact) return exact;
    const partial = all.find(
      (t) =>
        t.title.toLowerCase().includes(normalized) ||
        normalized.includes(t.title.toLowerCase())
    );
    if (partial) return partial;
  }
  return null;
}

async function generateContentWithSarvam(sarvamClient, userId, systemInstruction, promptText) {
  const response = await sarvamClient.chatCompletions({
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: promptText }
    ],
    temperature: 0.4,
    max_tokens: 1800,
    sessionAffinity: userId
  });
  return response?.choices?.[0]?.message?.content?.trim() || '';
}

export async function executeSingleTool({
  db,
  sarvamClient,
  userId,
  action
}) {
  const tool = action?.tool;
  const params = action?.params || {};
  const now = new Date().toISOString();

  switch (tool) {
    case 'create_task': {
      const title = cleanString(params.title || action.description, 200);
      if (!title) {
        return { tool, ok: false, error: 'Missing task title' };
      }

      const existing = findUserTask(db, userId, { task_title: title });
      if (existing && existing.status !== 'done') {
        return {
          tool,
          ok: true,
          summary: `Task "${existing.title}" already exists; kept active.`,
          taskId: existing.id
        };
      }

      const id = crypto.randomUUID();
      const description = cleanString(params.description || '', 1500);
      const priority = validatePriority(params.priority, 'medium');
      const category = cleanString(params.category || 'study', 40) || 'study';
      const dueAt = validateIsoDate(params.due_at);
      const estimatedMinutes = validatePositiveInt(params.estimated_minutes, 30);
      const scheduledSlot = cleanString(params.scheduled_slot || '', 100) || null;

      db.prepare(
        `INSERT INTO tasks (id, user_id, title, description, priority, category, status, due_at, estimated_minutes, scheduled_slot, ai_generated, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?, 1, ?, ?)`
      ).run(
        id,
        userId,
        title,
        description,
        priority,
        category,
        dueAt,
        estimatedMinutes,
        scheduledSlot,
        now,
        now
      );

      const subtasks = Array.isArray(params.subtasks) ? params.subtasks : [];
      const insertSub = db.prepare(
        `INSERT INTO subtasks (id, task_id, user_id, title, is_done, sort_order, estimated_minutes, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      );
      let subCount = 0;
      subtasks.forEach((s, idx) => {
        const subTitle = cleanString(typeof s === 'string' ? s : s?.title, 200);
        if (!subTitle) return;
        const subMin = validatePositiveInt(
          typeof s === 'object' ? s?.estimated_minutes : 15,
          15,
          2,
          240
        );
        insertSub.run(crypto.randomUUID(), id, userId, subTitle, idx, subMin, now);
        subCount += 1;
      });

      logActivity(db, {
        userId,
        actionType: 'TOOL_CREATE_TASK',
        entityType: 'task',
        entityId: id,
        title: `Agent created "${title}" (${subCount} subtasks)`
      });

      return {
        tool,
        ok: true,
        summary: `Created task "${title}" with ${subCount} subtasks`,
        taskId: id
      };
    }

    case 'update_task': {
      const task = findUserTask(db, userId, params);
      if (!task) {
        return { tool, ok: false, error: 'Target task not found to update' };
      }

      const title = cleanString(params.title || task.title, 200) || task.title;
      const priority = validatePriority(params.priority, task.priority);
      const status = validateStatus(params.status, task.status);
      const dueAt =
        params.due_at !== undefined ? validateIsoDate(params.due_at) : task.due_at;
      const scheduledSlot =
        params.scheduled_slot !== undefined
          ? cleanString(params.scheduled_slot, 100) || null
          : task.scheduled_slot;
      const estimatedMinutes =
        params.estimated_minutes !== undefined
          ? validatePositiveInt(params.estimated_minutes, task.estimated_minutes, 5, 600)
          : task.estimated_minutes;
      const completedAt = status === 'done' ? task.completed_at || now : null;

      db.prepare(
        `UPDATE tasks
         SET title = ?, priority = ?, status = ?, due_at = ?, scheduled_slot = ?, estimated_minutes = ?, updated_at = ?, completed_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        title,
        priority,
        status,
        dueAt,
        scheduledSlot,
        estimatedMinutes,
        now,
        completedAt,
        task.id,
        userId
      );

      // Replanning / Deadline Rescue: preserve completed (is_done = 1) subtasks and replace only incomplete ones
      if (Array.isArray(params.mvp_subtasks)) {
        db.prepare(
          'DELETE FROM subtasks WHERE task_id = ? AND user_id = ? AND is_done = 0'
        ).run(task.id, userId);

        const doneMaxRow = db
          .prepare(
            'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM subtasks WHERE task_id = ? AND is_done = 1'
          )
          .get(task.id);
        const startOrder = (doneMaxRow?.max_order ?? -1) + 1;
        const insertSub = db.prepare(
          `INSERT INTO subtasks (id, task_id, user_id, title, is_done, sort_order, estimated_minutes, created_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
        );
        params.mvp_subtasks.forEach((s, idx) => {
          const subTitle = cleanString(typeof s === 'string' ? s : s?.title, 200);
          if (!subTitle) return;
          const subMin = validatePositiveInt(
            typeof s === 'object' ? s?.estimated_minutes : 15,
            15,
            3,
            240
          );
          insertSub.run(
            crypto.randomUUID(),
            task.id,
            userId,
            subTitle,
            startOrder + idx,
            subMin,
            now
          );
        });
      }

      logActivity(db, {
        userId,
        actionType: 'TOOL_UPDATE_TASK',
        entityType: 'task',
        entityId: task.id,
        title: `Agent updated "${title}"`
      });

      return { tool, ok: true, summary: `Updated task "${title}"`, taskId: task.id };
    }

    case 'break_into_subtasks': {
      let task = findUserTask(db, userId, params);
      const subtasks = Array.isArray(params.subtasks) ? params.subtasks : [];
      if (subtasks.length === 0) {
        return { tool, ok: false, error: 'No subtasks provided' };
      }

      if (!task) {
        const title = cleanString(params.task_title || action.description, 200);
        if (!title) {
          return { tool, ok: false, error: 'Target task not found for subtasks' };
        }
        const taskId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO tasks (id, user_id, title, priority, category, status, ai_generated, created_at, updated_at)
           VALUES (?, ?, ?, 'high', 'study', 'todo', 1, ?, ?)`
        ).run(taskId, userId, title, now, now);
        task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
      }

      const existingCount = db
        .prepare('SELECT COUNT(*) AS cnt FROM subtasks WHERE task_id = ?')
        .get(task.id).cnt;

      const insertSub = db.prepare(
        `INSERT INTO subtasks (id, task_id, user_id, title, is_done, sort_order, estimated_minutes, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
      );

      let added = 0;
      subtasks.forEach((s, idx) => {
        const subTitle = cleanString(typeof s === 'string' ? s : s?.title, 200);
        if (!subTitle) return;
        const subMin = validatePositiveInt(
          typeof s === 'object' ? s?.estimated_minutes : 15,
          15,
          2,
          240
        );
        insertSub.run(
          crypto.randomUUID(),
          task.id,
          userId,
          subTitle,
          existingCount + idx,
          subMin,
          now
        );
        added += 1;
      });

      logActivity(db, {
        userId,
        actionType: 'TOOL_SUBTASKS_ADDED',
        entityType: 'task',
        entityId: task.id,
        title: `Added ${added} subtasks to "${task.title}"`
      });

      return {
        tool,
        ok: true,
        summary: `Added ${added} micro-subtasks to "${task.title}"`,
        taskId: task.id
      };
    }

    case 'generate_study_notes': {
      const topic = cleanString(params.topic || params.task_title || action.description, 200);
      if (!topic) return { tool, ok: false, error: 'Study topic is required' };
      const focusAreas = Array.isArray(params.focus_areas)
        ? params.focus_areas.join(', ')
        : '';

      const markdown = await generateContentWithSarvam(
        sarvamClient,
        userId,
        'You create crisp, high-yield study notes for students. Use clear Markdown sections: Key Concepts, Quick Cheat Sheet, and 3 Active-Recall Quiz Questions with short answers.',
        `Create focused study notes for: ${topic}.${
          focusAreas ? ` Focus areas: ${focusAreas}.` : ''
        }`
      );

      if (!markdown) {
        return { tool, ok: false, error: 'Sarvam returned empty study notes' };
      }

      const linkedTask = findUserTask(db, userId, {
        task_id: params.task_id,
        task_title: params.task_title || topic
      });

      const artifactId = crypto.randomUUID();
      const title = `Study Notes: ${topic}`;
      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, 'study_notes', ?, ?, ?, 'approved', ?, ?)`
      ).run(
        artifactId,
        userId,
        linkedTask?.id || null,
        title,
        JSON.stringify({ topic, focus_areas: params.focus_areas || [] }),
        markdown,
        now,
        now
      );

      logActivity(db, {
        userId,
        actionType: 'TOOL_STUDY_NOTES',
        entityType: 'artifact',
        entityId: artifactId,
        title: `Generated ${title}`
      });

      return {
        tool,
        ok: true,
        summary: `Generated ${title}`,
        artifactId
      };
    }

    case 'create_presentation_outline': {
      const topic = cleanString(params.topic || params.task_title || action.description, 200);
      if (!topic) return { tool, ok: false, error: 'Presentation topic is required' };
      const slideCount = validatePositiveInt(params.slide_count, 7, 3, 20);
      const audience = cleanString(params.audience || 'class/team', 100);

      const markdown = await generateContentWithSarvam(
        sarvamClient,
        userId,
        'You design sharp, compelling presentation outlines. Return clean Markdown with numbered slides, each containing: Slide Title, 3 concise bullet points, Visual/Diagram suggestion, and a 1-sentence Speaker Cue.',
        `Create a ${slideCount}-slide presentation outline on "${topic}" for audience: ${audience}.`
      );

      if (!markdown) {
        return { tool, ok: false, error: 'Sarvam returned empty presentation outline' };
      }

      const linkedTask = findUserTask(db, userId, {
        task_id: params.task_id,
        task_title: params.task_title || topic
      });

      const artifactId = crypto.randomUUID();
      const title = `Slide Outline: ${topic}`;
      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, 'presentation_outline', ?, ?, ?, 'approved', ?, ?)`
      ).run(
        artifactId,
        userId,
        linkedTask?.id || null,
        title,
        JSON.stringify({ topic, slide_count: slideCount, audience }),
        markdown,
        now,
        now
      );

      logActivity(db, {
        userId,
        actionType: 'TOOL_PRESENTATION_OUTLINE',
        entityType: 'artifact',
        entityId: artifactId,
        title: `Created ${title}`
      });

      return {
        tool,
        ok: true,
        summary: `Created ${title}`,
        artifactId
      };
    }

    case 'generate_email_draft': {
      const toHint = cleanString(params.to_hint || 'teammate', 120);
      const subjectHint = cleanString(params.subject || 'Project Sync', 160);
      const context = cleanString(params.context || action.description || '', 800);
      const tone = cleanString(params.tone || 'friendly', 40);

      const raw = await generateContentWithSarvam(
        sarvamClient,
        userId,
        'Write a crisp, human email draft. Respond ONLY with valid JSON: { "to": "...", "subject": "...", "body": "..." }.',
        `Recipient: ${toHint}. Subject idea: ${subjectHint}. Tone: ${tone}. Context: ${context}`
      );

      let emailObj = {
        to: toHint,
        subject: subjectHint,
        body: raw
      };
      try {
        const parsed = extractJsonObject(raw);
        if (parsed?.subject && parsed?.body) {
          emailObj = {
            to: String(parsed.to || toHint),
            subject: String(parsed.subject),
            body: String(parsed.body)
          };
        }
      } catch {
        // Fallback to raw text body if model returned plain text
      }

      const markdown = `To: ${emailObj.to}\nSubject: ${emailObj.subject}\n\n${emailObj.body}`;
      const linkedTask = findUserTask(db, userId, {
        task_id: params.task_id,
        task_title: params.task_title
      });

      const artifactId = crypto.randomUUID();
      const title = `Email Draft: ${emailObj.subject}`;
      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, 'email_draft', ?, ?, ?, 'draft', ?, ?)`
      ).run(
        artifactId,
        userId,
        linkedTask?.id || null,
        title,
        JSON.stringify(emailObj),
        markdown,
        now,
        now
      );

      logActivity(db, {
        userId,
        actionType: 'TOOL_EMAIL_DRAFT',
        entityType: 'artifact',
        entityId: artifactId,
        title: `Drafted email "${emailObj.subject}" (awaiting user send approval)`
      });

      return {
        tool,
        ok: true,
        summary: `Drafted email "${emailObj.subject}" (ready in Artifacts for review & send)`,
        artifactId
      };
    }

    case 'organize_by_priority': {
      const activeTasks = db
        .prepare(`SELECT * FROM tasks WHERE user_id = ? AND status != 'done'`)
        .all(userId);
      const urgentCutoff = Date.now() + 24 * 3600000;
      let promoted = 0;

      for (const t of activeTasks) {
        if (t.due_at) {
          const dueMs = new Date(t.due_at).getTime();
          if (!Number.isNaN(dueMs) && dueMs <= urgentCutoff && t.priority !== 'critical') {
            db.prepare('UPDATE tasks SET priority = ?, updated_at = ? WHERE id = ?').run(
              'critical',
              now,
              t.id
            );
            promoted += 1;
          }
        }
      }

      logActivity(db, {
        userId,
        actionType: 'TOOL_ORGANIZE_TASKS',
        entityType: 'task',
        title: `Organized tasks by deadline & priority (${promoted} escalated to critical)`
      });

      return {
        tool,
        ok: true,
        summary: `Organized ${activeTasks.length} active tasks (${promoted} due within 24h escalated to critical)`
      };
    }

    case 'update_task_status': {
      const task = findUserTask(db, userId, params);
      if (!task) {
        return { tool, ok: false, error: 'Target task not found' };
      }
      const status = validateStatus(params.status, 'done');
      const completedAt = status === 'done' ? now : null;
      db.prepare(
        'UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?'
      ).run(status, completedAt, now, task.id, userId);

      logActivity(db, {
        userId,
        actionType: 'TOOL_UPDATE_STATUS',
        entityType: 'task',
        entityId: task.id,
        title: `Marked "${task.title}" as ${status}`
      });

      return {
        tool,
        ok: true,
        summary: `Updated "${task.title}" status to ${status}`,
        taskId: task.id
      };
    }

    case 'generate_draft': {
      const draftType = params.draft_type || 'starter_draft';
      if (draftType === 'study_notes') {
        return executeSingleTool({
          db,
          sarvamClient,
          userId,
          action: { ...action, tool: 'generate_study_notes' }
        });
      }
      if (draftType === 'presentation_outline') {
        return executeSingleTool({
          db,
          sarvamClient,
          userId,
          action: { ...action, tool: 'create_presentation_outline' }
        });
      }
      if (draftType === 'email_draft') {
        return executeSingleTool({
          db,
          sarvamClient,
          userId,
          action: { ...action, tool: 'generate_email_draft' }
        });
      }

      const topic = cleanString(params.topic || params.task_title || action.description, 200);
      if (!topic) return { tool, ok: false, error: 'Draft topic is required' };
      const preGeneratedMarkdown = cleanString(params.pre_generated_markdown || '', 8000);
      const markdown =
        preGeneratedMarkdown ||
        (await generateContentWithSarvam(
          sarvamClient,
          userId,
          'Create a sharp, immediately usable starter draft (opening paragraph, structure skeleton, and key points) so the user does not stare at a blank page.',
          `Create a starter draft for: ${topic}. Context: ${cleanString(params.context || '', 500)}`
        ));
      if (!markdown) return { tool, ok: false, error: 'Sarvam returned empty draft' };
      const linkedTask = findUserTask(db, userId, {
        task_id: params.task_id,
        task_title: params.task_title || topic
      });
      const artifactId = crypto.randomUUID();
      const title =
        cleanString(params.title || '', 200) || `Starter Draft: ${topic}`;
      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, 'study_notes', ?, ?, ?, 'approved', ?, ?)`
      ).run(
        artifactId,
        userId,
        linkedTask?.id || null,
        title,
        JSON.stringify({ draft_type: 'starter_draft', topic }),
        markdown,
        now,
        now
      );
      logActivity(db, {
        userId,
        actionType: 'TOOL_GENERATE_DRAFT',
        entityType: 'artifact',
        entityId: artifactId,
        title: `Generated ${title}`
      });
      return { tool, ok: true, summary: `Generated ${title}`, artifactId };
    }

    case 'start_focus': {
      const task = findUserTask(db, userId, {
        task_id: params.task_id,
        task_title: params.task_title
      });
      const durationMinutes = validatePositiveInt(params.duration_minutes, 25, 5, 120);
      const goal = cleanString(params.goal || task?.title || action.description || 'Deep focus sprint', 200);

      if (task && task.status === 'todo') {
        db.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
          'in_progress',
          now,
          task.id,
          userId
        );
      }

      logActivity(db, {
        userId,
        actionType: 'TOOL_START_FOCUS',
        entityType: 'focus_session',
        entityId: task?.id || null,
        title: `Prepared ${durationMinutes}m focus sprint${task ? ` on "${task.title}"` : ''}`
      });

      return {
        tool,
        ok: true,
        summary: `Focus sprint ready (${durationMinutes}m): ${goal}`,
        focusLaunch: {
          taskId: task?.id || null,
          taskTitle: task?.title || null,
          duration_minutes: durationMinutes,
          goal
        }
      };
    }

    case 'save_memory': {
      const key = cleanString(params.key, 80);
      const value = cleanString(params.value, 500);
      const category = VALID_MEMORY_CATEGORIES.has(params.category)
        ? params.category
        : 'context';
      if (!key || !value) {
        return { tool, ok: false, error: 'Memory key and value required' };
      }

      const existing = db
        .prepare('SELECT id FROM ai_memories WHERE user_id = ? AND key = ?')
        .get(userId, key);

      let id;
      if (existing) {
        id = existing.id;
        db.prepare(
          'UPDATE ai_memories SET value = ?, category = ?, updated_at = ? WHERE id = ?'
        ).run(value, category, now, id);
      } else {
        id = crypto.randomUUID();
        db.prepare(
          `INSERT INTO ai_memories (id, user_id, key, value, category, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'agent', ?, ?)`
        ).run(id, userId, key, value, category, now, now);
      }

      logActivity(db, {
        userId,
        actionType: 'TOOL_MEMORY_SAVED',
        entityType: 'memory',
        entityId: id,
        title: `Remembered ${key}: ${value}`
      });

      return {
        tool,
        ok: true,
        summary: `Saved AI memory "${key}"`,
        memoryId: id
      };
    }

    default:
      return {
        tool: tool || 'unknown',
        ok: false,
        error: `Unsupported tool "${tool}"`
      };
  }
}

export async function executePlanActions({
  db,
  sarvamClient,
  userId,
  plan,
  selectedIndices = null
}) {
  const actions = Array.isArray(plan.proposed_actions) ? plan.proposed_actions : [];
  const toExecute = actions.filter((_, idx) =>
    Array.isArray(selectedIndices) ? selectedIndices.includes(idx) : true
  );

  const insertToolCall = db.prepare(
    `INSERT INTO tool_calls (id, user_id, plan_id, tool_name, arguments_json, status, result_json, error_message, created_at, executed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const results = [];
  for (const action of toExecute) {
    const startedAt = new Date().toISOString();
    try {
      const result = await executeSingleTool({
        db,
        sarvamClient,
        userId,
        action
      });
      const finishedAt = new Date().toISOString();
      insertToolCall.run(
        crypto.randomUUID(),
        userId,
        plan.id || null,
        action?.tool || 'unknown',
        JSON.stringify(action?.params || {}),
        result.ok ? 'executed' : 'failed',
        JSON.stringify(result),
        result.ok ? null : result.error || 'Execution error',
        startedAt,
        finishedAt
      );
      results.push(result);
    } catch (err) {
      const finishedAt = new Date().toISOString();
      const errMsg = err.message || 'Tool execution failed';
      insertToolCall.run(
        crypto.randomUUID(),
        userId,
        plan.id || null,
        action?.tool || 'unknown',
        JSON.stringify(action?.params || {}),
        'failed',
        '{}',
        errMsg,
        startedAt,
        finishedAt
      );
      results.push({
        tool: action?.tool || 'unknown',
        ok: false,
        error: errMsg
      });
    }
  }

  return results;
}
