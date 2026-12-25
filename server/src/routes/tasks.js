import { Router } from 'express';
import crypto from 'node:crypto';
import { logActivity } from '../db/database.js';
import {
  cleanString,
  validateIsoDate,
  validatePositiveInt,
  validatePriority,
  validateStatus
} from '../utils/validation.js';

export function hydrateTasks(db, userId) {
  const tasks = db
    .prepare(
      `SELECT * FROM tasks
       WHERE user_id = ?
       ORDER BY
         CASE status WHEN 'done' THEN 1 ELSE 0 END ASC,
         CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC,
         CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC,
         due_at ASC,
         created_at DESC`
    )
    .all(userId);

  const subtasks = db
    .prepare(
      `SELECT * FROM subtasks WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC`
    )
    .all(userId);

  const subByTask = new Map();
  for (const sub of subtasks) {
    if (!subByTask.has(sub.task_id)) subByTask.set(sub.task_id, []);
    subByTask.get(sub.task_id).push(sub);
  }

  return tasks.map((task) => ({
    ...task,
    subtasks: subByTask.get(task.id) || []
  }));
}

export function createTasksRouter(db) {
  const router = Router();

  router.get('/', (req, res) => {
    return res.json({ tasks: hydrateTasks(db, req.user.id) });
  });

  router.post('/', (req, res) => {
    const title = cleanString(req.body?.title, 200);
    if (!title) {
      return res.status(400).json({ error: 'Task title is required' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const description = cleanString(req.body?.description || '', 1500);
    const priority = validatePriority(req.body?.priority, 'medium');
    const category = cleanString(req.body?.category || 'study', 40) || 'study';
    const status = validateStatus(req.body?.status, 'todo');
    const dueAt = validateIsoDate(req.body?.due_at);
    const estimatedMinutes = validatePositiveInt(req.body?.estimated_minutes, 30);
    const scheduledSlot = cleanString(req.body?.scheduled_slot || '', 100) || null;
    const aiGenerated = req.body?.ai_generated ? 1 : 0;

    db.prepare(
      `INSERT INTO tasks (id, user_id, title, description, priority, category, status, due_at, estimated_minutes, scheduled_slot, ai_generated, created_at, updated_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user.id,
      title,
      description,
      priority,
      category,
      status,
      dueAt,
      estimatedMinutes,
      scheduledSlot,
      aiGenerated,
      now,
      now,
      status === 'done' ? now : null
    );

    const rawSubtasks = Array.isArray(req.body?.subtasks) ? req.body.subtasks : [];
    const createdSubtasks = [];
    const insertSub = db.prepare(
      `INSERT INTO subtasks (id, task_id, user_id, title, is_done, sort_order, estimated_minutes, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    );

    rawSubtasks.forEach((sub, idx) => {
      const subTitle = cleanString(typeof sub === 'string' ? sub : sub?.title, 200);
      if (!subTitle) return;
      const subId = crypto.randomUUID();
      const subMin = validatePositiveInt(
        typeof sub === 'object' ? sub?.estimated_minutes : 15,
        15
      );
      insertSub.run(subId, id, req.user.id, subTitle, idx, subMin, now);
      createdSubtasks.push({
        id: subId,
        task_id: id,
        user_id: req.user.id,
        title: subTitle,
        is_done: 0,
        sort_order: idx,
        estimated_minutes: subMin,
        created_at: now
      });
    });

    logActivity(db, {
      userId: req.user.id,
      actionType: 'TASK_CREATED',
      entityType: 'task',
      entityId: id,
      title: `Created task "${title}"`,
      details: { priority, subtaskCount: createdSubtasks.length }
    });

    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    return res.status(201).json({ task: { ...task, subtasks: createdSubtasks } });
  });

  router.patch('/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const title =
      req.body?.title !== undefined
        ? cleanString(req.body.title, 200) || existing.title
        : existing.title;
    const description =
      req.body?.description !== undefined
        ? cleanString(req.body.description, 1500)
        : existing.description;
    const priority =
      req.body?.priority !== undefined
        ? validatePriority(req.body.priority, existing.priority)
        : existing.priority;
    const category =
      req.body?.category !== undefined
        ? cleanString(req.body.category, 40) || existing.category
        : existing.category;
    const status =
      req.body?.status !== undefined
        ? validateStatus(req.body.status, existing.status)
        : existing.status;
    const dueAt =
      req.body?.due_at !== undefined
        ? validateIsoDate(req.body.due_at)
        : existing.due_at;
    const scheduledSlot =
      req.body?.scheduled_slot !== undefined
        ? cleanString(req.body.scheduled_slot || '', 100) || null
        : existing.scheduled_slot;
    const estimatedMinutes =
      req.body?.estimated_minutes !== undefined
        ? validatePositiveInt(req.body.estimated_minutes, existing.estimated_minutes)
        : existing.estimated_minutes;
    const actualMinutes =
      req.body?.actual_minutes !== undefined
        ? validatePositiveInt(req.body.actual_minutes, existing.actual_minutes, 0, 2000)
        : existing.actual_minutes;

    const now = new Date().toISOString();
    const completedAt =
      status === 'done'
        ? existing.completed_at || now
        : null;

    db.prepare(
      `UPDATE tasks
       SET title = ?, description = ?, priority = ?, category = ?, status = ?, due_at = ?, scheduled_slot = ?, estimated_minutes = ?, actual_minutes = ?, updated_at = ?, completed_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      title,
      description,
      priority,
      category,
      status,
      dueAt,
      scheduledSlot,
      estimatedMinutes,
      actualMinutes,
      now,
      completedAt,
      existing.id,
      req.user.id
    );

    if (existing.status !== 'done' && status === 'done') {
      logActivity(db, {
        userId: req.user.id,
        actionType: 'TASK_COMPLETED',
        entityType: 'task',
        entityId: existing.id,
        title: `Completed "${title}"`
      });
    }

    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(existing.id);
    const subtasks = db
      .prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC')
      .all(existing.id);

    return res.json({ task: { ...updated, subtasks } });
  });

  router.post('/:id/snooze', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const snoozeMinutes = validatePositiveInt(req.body?.minutes, 60, 10, 10080);
    const baseMs = existing.due_at
      ? Math.max(Date.now(), new Date(existing.due_at).getTime())
      : Date.now();
    const nextDue = new Date(baseMs + snoozeMinutes * 60000).toISOString();
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE tasks
       SET snooze_count = snooze_count + 1, last_snoozed_at = ?, due_at = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(now, nextDue, now, existing.id, req.user.id);

    logActivity(db, {
      userId: req.user.id,
      actionType: 'TASK_SNOOZED',
      entityType: 'task',
      entityId: existing.id,
      title: `Snoozed "${existing.title}" (+${snoozeMinutes}m, total snoozes: ${(existing.snooze_count || 0) + 1})`
    });

    const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(existing.id);
    const subtasks = db
      .prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY sort_order ASC')
      .all(existing.id);

    return res.json({ task: { ...updated, subtasks } });
  });

  router.delete('/:id', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Task not found' });
    }

    db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(
      existing.id,
      req.user.id
    );

    logActivity(db, {
      userId: req.user.id,
      actionType: 'TASK_DELETED',
      entityType: 'task',
      entityId: existing.id,
      title: `Removed task "${existing.title}"`
    });

    return res.json({ ok: true });
  });

  router.post('/:id/subtasks', (req, res) => {
    const task = db
      .prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const title = cleanString(req.body?.title, 200);
    if (!title) {
      return res.status(400).json({ error: 'Subtask title is required' });
    }

    const countRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM subtasks WHERE task_id = ?')
      .get(task.id);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const estimatedMinutes = validatePositiveInt(req.body?.estimated_minutes, 15);

    db.prepare(
      `INSERT INTO subtasks (id, task_id, user_id, title, is_done, sort_order, estimated_minutes, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
    ).run(id, task.id, req.user.id, title, countRow.cnt, estimatedMinutes, now);

    const subtask = db.prepare('SELECT * FROM subtasks WHERE id = ?').get(id);
    return res.status(201).json({ subtask });
  });

  router.patch('/:taskId/subtasks/:subId', (req, res) => {
    const existing = db
      .prepare('SELECT * FROM subtasks WHERE id = ? AND task_id = ? AND user_id = ?')
      .get(req.params.subId, req.params.taskId, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Subtask not found' });
    }

    const isDone =
      req.body?.is_done !== undefined
        ? req.body.is_done
          ? 1
          : 0
        : existing.is_done;
    const title =
      req.body?.title !== undefined
        ? cleanString(req.body.title, 200) || existing.title
        : existing.title;

    db.prepare(
      'UPDATE subtasks SET is_done = ?, title = ? WHERE id = ? AND user_id = ?'
    ).run(isDone, title, existing.id, req.user.id);

    const subtask = db.prepare('SELECT * FROM subtasks WHERE id = ?').get(existing.id);
    return res.json({ subtask });
  });

  router.delete('/:taskId/subtasks/:subId', (req, res) => {
    const result = db
      .prepare('DELETE FROM subtasks WHERE id = ? AND task_id = ? AND user_id = ?')
      .run(req.params.subId, req.params.taskId, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Subtask not found' });
    }
    return res.json({ ok: true });
  });

  return router;
}
