import { Router } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import { hydrateTasks } from './tasks.js';
import { extractJsonObject, generateAgentPlan } from '../services/agentPlanner.js';
import { executePlanActions } from '../services/toolExecutor.js';
import { computeCalibrationMetrics } from '../services/calibration.js';
import { ALLOWED_CHAT_MODEL_IDS } from '../services/sarvamClient.js';
import { extractTasksFromDocumentText } from '../services/documentExtractor.js';
import { runDeadlineRescue } from '../services/deadlineRescue.js';
import { callSarvamJsonWithRetry } from '../utils/llmJsonRetry.js';
import {
  cleanString,
  validatePositiveInt,
  validateStructuredPlanPayload,
  ValidationError
} from '../utils/validation.js';
import { logActivity } from '../db/database.js';

const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

function hydratePlan(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    user_prompt: row.user_prompt,
    summary: row.summary,
    tasks: JSON.parse(row.structured_tasks_json || '[]'),
    suggested_schedule: JSON.parse(row.suggested_schedule_json || '[]'),
    proposed_actions: JSON.parse(row.proposed_actions_json || '[]'),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function hydrateArtifact(row) {
  if (!row) return null;
  return {
    ...row,
    content_json: JSON.parse(row.content_json || '{}')
  };
}

export function createAgentRouter(db, { sarvamClient }) {
  const router = Router();

  router.get('/state', (req, res) => {
    const messages = db
      .prepare(
        'SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
      )
      .all(req.user.id)
      .map((m) => ({
        ...m,
        tool_results: m.tool_results_json ? JSON.parse(m.tool_results_json) : null
      }));

    const pendingPlanRow = db
      .prepare(
        `SELECT * FROM agent_plans
         WHERE user_id = ? AND status = 'pending_approval'
         ORDER BY updated_at DESC LIMIT 1`
      )
      .get(req.user.id);

    const artifacts = db
      .prepare(
        'SELECT * FROM artifacts WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
      )
      .all(req.user.id)
      .map(hydrateArtifact);

    const toolCalls = db
      .prepare(
        'SELECT * FROM tool_calls WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
      )
      .all(req.user.id)
      .map((tc) => ({
        ...tc,
        arguments: JSON.parse(tc.arguments_json || '{}'),
        result: JSON.parse(tc.result_json || '{}')
      }));

    return res.json({
      messages,
      activePlan: hydratePlan(pendingPlanRow),
      artifacts,
      toolCalls
    });
  });

  router.get('/tool-calls', (req, res) => {
    const toolCalls = db
      .prepare(
        'SELECT * FROM tool_calls WHERE user_id = ? ORDER BY created_at DESC LIMIT 80'
      )
      .all(req.user.id)
      .map((tc) => ({
        ...tc,
        arguments: JSON.parse(tc.arguments_json || '{}'),
        result: JSON.parse(tc.result_json || '{}')
      }));
    return res.json({ toolCalls });
  });

  router.post('/plan', async (req, res, next) => {
    try {
      const prompt = cleanString(req.body?.prompt, 2000);
      if (!prompt) {
        return res.status(400).json({ error: 'Prompt is required' });
      }

      const tasks = hydrateTasks(db, req.user.id);
      const memories = db
        .prepare('SELECT * FROM ai_memories WHERE user_id = ?')
        .all(req.user.id);
      const recentMessages = db
        .prepare(
          'SELECT role, content FROM agent_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 6'
        )
        .all(req.user.id)
        .reverse();

      let activePlan = null;
      if (req.body?.planId) {
        activePlan = hydratePlan(
          db
            .prepare(
              'SELECT * FROM agent_plans WHERE id = ? AND user_id = ? AND status = ?'
            )
            .get(req.body.planId, req.user.id, 'pending_approval')
        );
      } else {
        activePlan = hydratePlan(
          db
            .prepare(
              `SELECT * FROM agent_plans WHERE user_id = ? AND status = 'pending_approval' ORDER BY updated_at DESC LIMIT 1`
            )
            .get(req.user.id)
        );
      }

      const calibration = computeCalibrationMetrics(db, req.user.id);
      const selectedModel = ALLOWED_CHAT_MODEL_IDS.has(req.body?.model)
        ? req.body.model
        : undefined;
      const planResult = await generateAgentPlan({
        sarvamClient,
        userId: req.user.id,
        userPrompt: prompt,
        tasks,
        memories,
        activePlan,
        recentMessages,
        calibration,
        model: selectedModel
      });

      const now = new Date().toISOString();
      const userMsgId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO agent_messages (id, user_id, role, content, created_at)
         VALUES (?, ?, 'user', ?, ?)`
      ).run(userMsgId, req.user.id, prompt, now);

      let planId = activePlan?.id || null;
      if (planResult.proposed_actions.length > 0 || planResult.tasks.length > 0) {
        if (planId) {
          db.prepare(
            `UPDATE agent_plans
             SET user_prompt = ?, summary = ?, structured_tasks_json = ?, suggested_schedule_json = ?, proposed_actions_json = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          ).run(
            prompt,
            planResult.plan_summary,
            JSON.stringify(planResult.tasks),
            JSON.stringify(planResult.suggested_schedule),
            JSON.stringify(planResult.proposed_actions),
            now,
            planId,
            req.user.id
          );
        } else {
          planId = crypto.randomUUID();
          db.prepare(
            `INSERT INTO agent_plans (id, user_id, user_prompt, summary, structured_tasks_json, suggested_schedule_json, proposed_actions_json, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)`
          ).run(
            planId,
            req.user.id,
            prompt,
            planResult.plan_summary,
            JSON.stringify(planResult.tasks),
            JSON.stringify(planResult.suggested_schedule),
            JSON.stringify(planResult.proposed_actions),
            now,
            now
          );
        }
      }

      const assistantMsgId = crypto.randomUUID();
      const assistantCreatedAt = new Date(Date.now() + 1).toISOString();
      db.prepare(
        `INSERT INTO agent_messages (id, user_id, role, content, plan_id, created_at)
         VALUES (?, ?, 'assistant', ?, ?, ?)`
      ).run(
        assistantMsgId,
        req.user.id,
        planResult.assistant_reply,
        planId,
        assistantCreatedAt
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'AGENT_PLANNED',
        entityType: 'agent_plan',
        entityId: planId,
        title: `Drafted plan: "${planResult.plan_summary}"`,
        details: { actionCount: planResult.proposed_actions.length }
      });

      const savedPlan = planId
        ? hydratePlan(
            db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(planId)
          )
        : null;

      const messages = db
        .prepare(
          'SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
        )
        .all(req.user.id);

      return res.json({
        plan: savedPlan
          ? { ...savedPlan, calibration_note: planResult.calibration_note || null }
          : null,
        messages,
        calibration
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/plans/:id/reject', (req, res) => {
    const plan = db
      .prepare('SELECT * FROM agent_plans WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!plan) {
      return res.status(404).json({ error: 'Plan not found' });
    }

    const now = new Date().toISOString();
    db.prepare(
      'UPDATE agent_plans SET status = ?, updated_at = ? WHERE id = ?'
    ).run('rejected', now, plan.id);
    db.prepare(
      'UPDATE document_imports SET status = ?, updated_at = ? WHERE plan_id = ? AND user_id = ?'
    ).run('rejected', now, plan.id, req.user.id);

    db.prepare(
      `INSERT INTO agent_messages (id, user_id, role, content, plan_id, created_at)
       VALUES (?, ?, 'assistant', ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.user.id,
      'Got it — dismissed that plan. Tell me what you want to tackle instead!',
      plan.id,
      now
    );

    const messages = db
      .prepare(
        'SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
      )
      .all(req.user.id);

    return res.json({ ok: true, messages });
  });

  router.patch('/plans/:id', (req, res, next) => {
    try {
      const row = db
        .prepare('SELECT * FROM agent_plans WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.user.id);
      if (!row) {
        return res.status(404).json({ error: 'Plan not found' });
      }
      if (row.status !== 'pending_approval') {
        return res.status(409).json({
          error: `Only pending plans can be edited (status is "${row.status}")`
        });
      }

      const validated = validateStructuredPlanPayload(
        {
          assistant_reply: 'Plan updated.',
          plan_summary: req.body?.summary ?? row.summary,
          tasks: req.body?.tasks ?? JSON.parse(row.structured_tasks_json || '[]'),
          suggested_schedule:
            req.body?.suggested_schedule ?? JSON.parse(row.suggested_schedule_json || '[]'),
          proposed_actions:
            req.body?.proposed_actions ?? JSON.parse(row.proposed_actions_json || '[]')
        },
        row.summary
      );

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE agent_plans
         SET summary = ?, structured_tasks_json = ?, suggested_schedule_json = ?, proposed_actions_json = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        validated.plan_summary,
        JSON.stringify(validated.tasks),
        JSON.stringify(validated.suggested_schedule),
        JSON.stringify(validated.proposed_actions),
        now,
        row.id,
        req.user.id
      );

      const updated = hydratePlan(
        db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(row.id)
      );
      return res.json({ plan: updated });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/plans/:id/approve', async (req, res, next) => {
    try {
      const row = db
        .prepare('SELECT * FROM agent_plans WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.user.id);

      if (!row) {
        return res.status(404).json({ error: 'Plan not found' });
      }
      if (row.status !== 'pending_approval') {
        return res.status(409).json({
          error: `Plan is already in "${row.status}" state`
        });
      }

      let plan = hydratePlan(row);
      if (req.body?.editedPlan && typeof req.body.editedPlan === 'object') {
        const validated = validateStructuredPlanPayload(
          {
            assistant_reply: 'Plan edited before approval.',
            plan_summary: req.body.editedPlan.summary ?? plan.summary,
            tasks: req.body.editedPlan.tasks ?? plan.tasks,
            suggested_schedule:
              req.body.editedPlan.suggested_schedule ?? plan.suggested_schedule,
            proposed_actions:
              req.body.editedPlan.proposed_actions ?? plan.proposed_actions
          },
          plan.summary
        );
        const editTime = new Date().toISOString();
        db.prepare(
          `UPDATE agent_plans
           SET summary = ?, structured_tasks_json = ?, suggested_schedule_json = ?, proposed_actions_json = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        ).run(
          validated.plan_summary,
          JSON.stringify(validated.tasks),
          JSON.stringify(validated.suggested_schedule),
          JSON.stringify(validated.proposed_actions),
          editTime,
          plan.id,
          req.user.id
        );
        plan = hydratePlan(
          db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(plan.id)
        );
      }

      const selectedIndices = Array.isArray(req.body?.selectedActionIndices)
        ? req.body.selectedActionIndices
        : null;

      const results = await executePlanActions({
        db,
        sarvamClient,
        userId: req.user.id,
        plan,
        selectedIndices
      });

      const succeeded = results.filter((r) => r.ok);
      const failed = results.filter((r) => !r.ok);
      const finalStatus =
        failed.length === 0
          ? 'executed'
          : succeeded.length > 0
          ? 'partially_executed'
          : 'pending_approval';

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE agent_plans SET status = ?, updated_at = ? WHERE id = ?'
      ).run(finalStatus, now, plan.id);
      if (finalStatus === 'executed' || finalStatus === 'partially_executed') {
        db.prepare(
          'UPDATE document_imports SET status = ?, updated_at = ? WHERE plan_id = ? AND user_id = ?'
        ).run('executed', now, plan.id, req.user.id);
      }

      const summaryLines = [
        ...succeeded.map((r) => `✓ ${r.summary}`),
        ...failed.map((r) => `✗ ${r.tool}: ${r.error}`)
      ];

      const receiptText =
        summaryLines.length > 0
          ? `Execution finished (${succeeded.length}/${results.length} succeeded):\n${summaryLines.join('\n')}`
          : 'No actions were selected to execute.';

      db.prepare(
        `INSERT INTO agent_messages (id, user_id, role, content, plan_id, tool_results_json, created_at)
         VALUES (?, ?, 'assistant', ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        req.user.id,
        receiptText,
        plan.id,
        JSON.stringify(results),
        now
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'PLAN_EXECUTED',
        entityType: 'agent_plan',
        entityId: plan.id,
        title: `Executed plan "${plan.summary}" (${succeeded.length}/${results.length} tools)`,
        details: { results }
      });

      const tasks = hydrateTasks(db, req.user.id);
      const artifacts = db
        .prepare(
          'SELECT * FROM artifacts WHERE user_id = ? ORDER BY created_at DESC LIMIT 30'
        )
        .all(req.user.id)
        .map(hydrateArtifact);
      const messages = db
        .prepare(
          'SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
        )
        .all(req.user.id)
        .map((m) => ({
          ...m,
          tool_results: m.tool_results_json ? JSON.parse(m.tool_results_json) : null
        }));

      const toolCalls = db
        .prepare(
          'SELECT * FROM tool_calls WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
        )
        .all(req.user.id)
        .map((tc) => ({
          ...tc,
          arguments: JSON.parse(tc.arguments_json || '{}'),
          result: JSON.parse(tc.result_json || '{}')
        }));

      return res.json({
        status: finalStatus,
        results,
        tasks,
        artifacts,
        messages,
        toolCalls
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/artifacts/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM artifacts WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Artifact not found' });
    }

    const allowed = new Set(['draft', 'approved', 'sent', 'archived']);
    const nextStatus = allowed.has(req.body?.status)
      ? req.body.status
      : existing.status;
    const now = new Date().toISOString();

    db.prepare(
      'UPDATE artifacts SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?'
    ).run(nextStatus, now, existing.id, req.user.id);

    logActivity(db, {
      userId: req.user.id,
      actionType: 'ARTIFACT_UPDATED',
      entityType: 'artifact',
      entityId: existing.id,
      title: `Marked "${existing.title}" as ${nextStatus}`
    });

    const updated = db
      .prepare('SELECT * FROM artifacts WHERE id = ?')
      .get(existing.id);

    return res.json({ artifact: hydrateArtifact(updated) });
  });

  router.post('/artifacts/:id/translate', async (req, res, next) => {
    try {
      const existing = db
        .prepare('SELECT * FROM artifacts WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.user.id);
      if (!existing) {
        return res.status(404).json({ error: 'Artifact not found' });
      }

      const targetLang = cleanString(req.body?.target_language_code || 'hi-IN', 20) || 'hi-IN';
      const sourceLang = cleanString(req.body?.source_language_code || 'auto', 20) || 'auto';
      const mode = cleanString(req.body?.mode || 'modern-colloquial', 30) || 'modern-colloquial';

      const translated = await sarvamClient.translateText({
        input: existing.content_markdown,
        sourceLanguageCode: sourceLang,
        targetLanguageCode: targetLang,
        mode
      });

      const titleTrans = await sarvamClient
        .translateText({
          input: existing.title,
          sourceLanguageCode: sourceLang,
          targetLanguageCode: targetLang,
          mode
        })
        .catch(() => ({ translated_text: `${existing.title} (${targetLang})` }));

      const now = new Date().toISOString();
      const newId = crypto.randomUUID();
      const existingJson = JSON.parse(existing.content_json || '{}');

      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newId,
        req.user.id,
        existing.task_id,
        existing.type,
        titleTrans.translated_text || `${existing.title} (${targetLang})`,
        JSON.stringify({
          ...existingJson,
          translated_from: existing.id,
          target_language_code: targetLang
        }),
        translated.translated_text,
        existing.status,
        now,
        now
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'ARTIFACT_TRANSLATED',
        entityType: 'artifact',
        entityId: newId,
        title: `Translated "${existing.title}" to ${targetLang} via Sarvam Mayura`
      });

      const artifact = hydrateArtifact(
        db.prepare('SELECT * FROM artifacts WHERE id = ?').get(newId)
      );
      return res.status(201).json({ artifact });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/tasks/:taskId/start-for-me', async (req, res, next) => {
    try {
      const task = db
        .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
        .get(req.params.taskId, req.user.id);
      if (!task) {
        return res.status(404).json({ error: 'Task not found' });
      }

      const subtasks = db
        .prepare('SELECT title, is_done FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC')
        .all(task.id);

      const normalizeStartForMe = (raw) => {
        const obj =
          raw?.data && typeof raw.data === 'object'
            ? raw.data
            : raw?.result && typeof raw.result === 'object'
            ? raw.result
            : raw;
        const twoMin = cleanString(
          obj?.two_minute_action ||
            obj?.next_action ||
            obj?.twoMinuteAction ||
            obj?.first_step,
          300
        );
        const draftMd = cleanString(
          obj?.starter_draft_markdown ||
            obj?.starter_draft ||
            obj?.draft_markdown ||
            obj?.starterDraftMarkdown ||
            obj?.content_markdown ||
            obj?.draft,
          8000
        );
        const draftTitle =
          cleanString(
            obj?.starter_draft_title || obj?.title || obj?.draft_title,
            200
          ) || `Starter Draft: ${task.title}`;
        if (!twoMin || !draftMd) {
          throw new ValidationError(
            'Sarvam response missing two_minute_action or starter_draft_markdown'
          );
        }
        return {
          two_minute_action: twoMin,
          starter_draft_markdown: draftMd,
          starter_draft_title: draftTitle
        };
      };

      const { parsed } = await callSarvamJsonWithRetry({
        sarvamClient,
        messages: [
          {
            role: 'system',
            content: `You help users overcome procrastination right this second.
Given a task, do two things:
1. Give ONE ridiculously concrete, frictionless 2-minute next action they can complete in 120 seconds right now.
2. Write an immediately usable starter draft (opening paragraph, slide skeleton, code/notes scaffold, or email opener) so they don't face a blank page.

Respond ONLY with valid JSON:
{
  "two_minute_action": "One concrete 2-minute action",
  "starter_draft_title": "Starter Draft: ...",
  "starter_draft_markdown": "Usable starter content in Markdown"
}`
          },
          {
            role: 'user',
            content: JSON.stringify({
              title: task.title,
              description: task.description,
              priority: task.priority,
              subtasks
            })
          }
        ],
        temperature: 0.4,
        max_tokens: 3000,
        reasoning_effort: 'low',
        sessionAffinity: req.user.id,
        validate: normalizeStartForMe,
        retryInstruction:
          'CRITICAL: Return ONLY valid JSON with non-empty string keys "two_minute_action", "starter_draft_title", and "starter_draft_markdown".',
        invalidJsonMessage:
          'Sarvam returned invalid JSON while creating starter draft. No changes were saved.'
      });

      const twoMinAction = parsed.two_minute_action;
      const draftMarkdown = parsed.starter_draft_markdown;
      const draftTitle = parsed.starter_draft_title;

      const now = new Date().toISOString();
      if (task.status === 'todo') {
        db.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?').run(
          'in_progress',
          now,
          task.id
        );
      }

      const artifactId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO artifacts (id, user_id, task_id, type, title, content_json, content_markdown, status, created_at, updated_at)
         VALUES (?, ?, ?, 'study_notes', ?, ?, ?, 'approved', ?, ?)`
      ).run(
        artifactId,
        req.user.id,
        task.id,
        draftTitle,
        JSON.stringify({ draft_type: 'starter_draft', two_minute_action: twoMinAction }),
        draftMarkdown,
        now,
        now
      );

      db.prepare(
        `INSERT INTO tool_calls (id, user_id, plan_id, tool_name, arguments_json, status, result_json, created_at, executed_at)
         VALUES (?, ?, NULL, 'start_for_me', ?, 'executed', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        req.user.id,
        JSON.stringify({ task_id: task.id, title: task.title }),
        JSON.stringify({ ok: true, two_minute_action: twoMinAction, artifactId }),
        now,
        now
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'START_FOR_ME',
        entityType: 'task',
        entityId: task.id,
        title: `Generated starter draft + 2m action for "${task.title}"`,
        details: { two_minute_action: twoMinAction, artifactId }
      });

      const artifact = hydrateArtifact(
        db.prepare('SELECT * FROM artifacts WHERE id = ?').get(artifactId)
      );
      const tasks = hydrateTasks(db, req.user.id);
      const toolCalls = db
        .prepare('SELECT * FROM tool_calls WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
        .all(req.user.id)
        .map((tc) => ({
          ...tc,
          arguments: JSON.parse(tc.arguments_json || '{}'),
          result: JSON.parse(tc.result_json || '{}')
        }));

      return res.json({
        two_minute_action: twoMinAction,
        artifact,
        tasks,
        toolCalls
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/stuck', async (req, res, next) => {
    try {
      const taskId = req.body?.task_id || null;
      const blockerNote = cleanString(req.body?.blocker_note || '', 500);
      const task = taskId
        ? db
            .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
            .get(taskId, req.user.id)
        : null;

      const subtasks = task
        ? db
            .prepare('SELECT title, is_done FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC')
            .all(task.id)
        : [];

      const normalizeStuck = (raw) => {
        const obj =
          raw?.data && typeof raw.data === 'object'
            ? raw.data
            : raw?.result && typeof raw.result === 'object'
            ? raw.result
            : raw;
        const diagnosis =
          cleanString(obj?.diagnosis || obj?.friction || obj?.reason, 300) ||
          'Friction is usually just an oversized first step.';
        const microStep = cleanString(
          obj?.micro_step ||
            obj?.microStep ||
            obj?.next_step ||
            obj?.first_step ||
            obj?.action ||
            obj?.step,
          300
        );
        const starterHint = cleanString(
          obj?.starter_hint ||
            obj?.starterHint ||
            obj?.hint ||
            obj?.snippet ||
            obj?.example,
          1000
        );
        if (!microStep) {
          throw new ValidationError('Sarvam response missing micro_step');
        }
        return {
          diagnosis,
          micro_step: microStep,
          starter_hint: starterHint
        };
      };

      const { parsed } = await callSarvamJsonWithRetry({
        sarvamClient,
        messages: [
          {
            role: 'system',
            content: `The user hit a wall and clicked "I'm stuck" inside Focus Mode.
Respond ONLY with valid JSON:
{
  "diagnosis": "1 crisp empathetic sentence naming the likely friction",
  "micro_step": "One tiny 90-second physical/mental action to break inertia immediately",
  "starter_hint": "Concrete snippet, outline seed, or next sentence to copy/use right now"
}`
          },
          {
            role: 'user',
            content: JSON.stringify({
              task: task ? { title: task.title, description: task.description, subtasks } : null,
              blocker: blockerNote || 'Feeling overwhelmed and stalling'
            })
          }
        ],
        temperature: 0.4,
        max_tokens: 2000,
        reasoning_effort: 'low',
        sessionAffinity: req.user.id,
        validate: normalizeStuck,
        retryInstruction:
          'CRITICAL: Return ONLY valid JSON with non-empty string keys "diagnosis", "micro_step", and "starter_hint".',
        invalidJsonMessage:
          'Sarvam returned invalid JSON for unblock help. No changes were saved.'
      });

      const diagnosis = parsed.diagnosis;
      const microStep = parsed.micro_step;
      const starterHint = parsed.starter_hint;

      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO tool_calls (id, user_id, plan_id, tool_name, arguments_json, status, result_json, created_at, executed_at)
         VALUES (?, ?, NULL, 'stuck_unblock', ?, 'executed', ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        req.user.id,
        JSON.stringify({ task_id: task?.id || null, blocker: blockerNote }),
        JSON.stringify({ ok: true, micro_step: microStep }),
        now,
        now
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'STUCK_UNBLOCK',
        entityType: 'task',
        entityId: task?.id || null,
        title: `Unblocked focus session${task ? ` for "${task.title}"` : ''}`
      });

      return res.json({
        diagnosis,
        micro_step: microStep,
        starter_hint: starterHint
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/deadline-rescue', async (req, res, next) => {
    try {
      const taskId = req.body?.task_id || null;
      const allTasks = hydrateTasks(db, req.user.id).filter((t) => t.status !== 'done');
      const targetTasks = taskId
        ? allTasks.filter((t) => t.id === taskId)
        : allTasks.slice(0, 6);

      if (targetTasks.length === 0) {
        return res.status(400).json({ error: 'No active tasks to rescue' });
      }

      const rescue = await runDeadlineRescue({
        sarvamClient,
        userId: req.user.id,
        targetTasks,
        availableMinutesInput: req.body?.available_minutes,
        essentialDeliverables: req.body?.essential_deliverables || '',
        mode: cleanString(req.body?.mode || 'rescue', 20) || 'rescue'
      });

      const primaryTask = targetTasks[0];
      const proposedActions = [
        {
          tool: 'update_task',
          description: `Rescue scope for "${primaryTask.title}" (${rescue.scheduled_minutes}m MVP)`,
          requiresExplicitApproval: false,
          params: {
            task_id: primaryTask.id,
            priority: 'critical',
            estimated_minutes: rescue.scheduled_minutes,
            mvp_subtasks: rescue.keep_items
          }
        },
        {
          tool: 'generate_draft',
          description: `Save ${rescue.starter_outline.title}`,
          requiresExplicitApproval: false,
          params: {
            draft_type: 'starter_draft',
            title: rescue.starter_outline.title,
            topic: primaryTask.title,
            task_id: primaryTask.id,
            pre_generated_markdown: rescue.starter_outline.content_markdown
          }
        },
        {
          tool: 'start_focus',
          description: `Start ${Math.min(25, rescue.budget_minutes)}m emergency focus sprint`,
          requiresExplicitApproval: false,
          params: {
            task_id: primaryTask.id,
            task_title: primaryTask.title,
            duration_minutes: Math.min(25, rescue.budget_minutes),
            goal: rescue.two_minute_action
          }
        }
      ];

      const validated = validateStructuredPlanPayload(
        {
          assistant_reply: rescue.rescue_summary,
          plan_summary: `Deadline Rescue (${rescue.budget_minutes}m): ${rescue.rescue_summary}`,
          tasks: [],
          suggested_schedule: rescue.schedule.map((s) => ({
            time_block: s.time_block,
            focus: s.title,
            estimated_minutes: s.minutes
          })),
          proposed_actions: proposedActions
        },
        rescue.rescue_summary
      );

      const now = new Date().toISOString();
      const planId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO agent_plans (id, user_id, user_prompt, summary, structured_tasks_json, suggested_schedule_json, proposed_actions_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)`
      ).run(
        planId,
        req.user.id,
        `Deadline Rescue (${rescue.budget_minutes}m)`,
        validated.plan_summary,
        JSON.stringify(validated.tasks),
        JSON.stringify(validated.suggested_schedule),
        JSON.stringify(validated.proposed_actions),
        now,
        now
      );

      const plan = hydratePlan(
        db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(planId)
      );

      logActivity(db, {
        userId: req.user.id,
        actionType: 'DEADLINE_RESCUE_DRAFTED',
        entityType: 'agent_plan',
        entityId: planId,
        title: `Drafted Deadline Rescue (${rescue.deadline_status}, ${rescue.budget_minutes}m budget)`
      });

      return res.json({
        ...rescue,
        plan
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/documents/extract',
    (req, res, next) => {
      pdfUpload.single('file')(req, res, (err) => {
        if (err) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res
              .status(413)
              .json({ error: 'PDF exceeds the 15 MB upload size limit.' });
          }
          return res.status(400).json({ error: err.message || 'Upload error' });
        }
        return next();
      });
    },
    async (req, res, next) => {
      try {
        if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
          return res.status(400).json({ error: 'PDF file is required' });
        }

        const filename = cleanString(req.file.originalname || 'document.pdf', 160);
        const isPdfMime =
          req.file.mimetype === 'application/pdf' ||
          filename.toLowerCase().endsWith('.pdf');
        const hasPdfMagic =
          req.file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';

        if (!isPdfMime || !hasPdfMagic) {
          return res.status(400).json({
            error: 'Invalid file type. Please upload a valid PDF document.'
          });
        }

        const fileHash = crypto
          .createHash('sha256')
          .update(req.file.buffer)
          .digest('hex');

        const existingImport = db
          .prepare(
            `SELECT * FROM document_imports
             WHERE user_id = ? AND file_hash = ? AND status != 'rejected'
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(req.user.id, fileHash);

        if (existingImport) {
          if (existingImport.status === 'pending_approval' && existingImport.plan_id) {
            const existingPlan = hydratePlan(
              db
                .prepare('SELECT * FROM agent_plans WHERE id = ? AND user_id = ?')
                .get(existingImport.plan_id, req.user.id)
            );
            if (existingPlan && existingPlan.status === 'pending_approval') {
              return res.json({
                duplicate: true,
                message:
                  'This exact PDF is already queued for your review. No duplicate tasks created.',
                document: {
                  id: existingImport.id,
                  filename: existingImport.filename,
                  page_count: existingImport.page_count
                },
                plan: existingPlan
              });
            }
          }

          return res.status(409).json({
            error:
              'Tasks from this exact PDF were already approved and imported. Reject or delete earlier items before re-importing.',
            code: 'DUPLICATE_DOCUMENT'
          });
        }

        const language = cleanString(req.body?.language || 'en-IN', 20) || 'en-IN';
        const parsedDoc = await sarvamClient.parseDocument({
          pdfBuffer: req.file.buffer,
          filename,
          language
        });

        const extracted = await extractTasksFromDocumentText({
          sarvamClient,
          userId: req.user.id,
          filename,
          rawText: parsedDoc.raw_text
        });

        const now = new Date().toISOString();
        const planId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO agent_plans (id, user_id, user_prompt, summary, structured_tasks_json, suggested_schedule_json, proposed_actions_json, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)`
        ).run(
          planId,
          req.user.id,
          `PDF Import: ${filename}`,
          extracted.plan_summary,
          JSON.stringify(extracted.tasks),
          JSON.stringify(extracted.suggested_schedule),
          JSON.stringify(extracted.proposed_actions),
          now,
          now
        );

        const importId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO document_imports (id, user_id, file_hash, filename, page_count, raw_text, plan_id, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)`
        ).run(
          importId,
          req.user.id,
          fileHash,
          filename,
          parsedDoc.page_count || 1,
          parsedDoc.raw_text,
          planId,
          now,
          now
        );

        db.prepare(
          `INSERT INTO agent_messages (id, user_id, role, content, plan_id, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          req.user.id,
          `Parsed "${filename}" (${parsedDoc.page_count} page(s)) via Sarvam Vision. ${extracted.assistant_reply}`,
          planId,
          now
        );

        logActivity(db, {
          userId: req.user.id,
          actionType: 'DOCUMENT_EXTRACTED',
          entityType: 'document_import',
          entityId: importId,
          title: `Extracted ${extracted.tasks.length} task(s) from "${filename}"`,
          details: { pageCount: parsedDoc.page_count, jobId: parsedDoc.job_id }
        });

        const savedPlan = hydratePlan(
          db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(planId)
        );
        const messages = db
          .prepare(
            'SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60'
          )
          .all(req.user.id);

        return res.status(201).json({
          duplicate: false,
          document: {
            id: importId,
            filename,
            page_count: parsedDoc.page_count,
            job_id: parsedDoc.job_id,
            raw_text_preview: parsedDoc.raw_text.slice(0, 800)
          },
          plan: savedPlan,
          messages
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
