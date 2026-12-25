import { Router } from 'express';
import crypto from 'node:crypto';
import { logActivity } from '../db/database.js';
import { computeCalibrationMetrics } from '../services/calibration.js';
import {
  cleanString,
  VALID_MEMORY_CATEGORIES,
  validatePositiveInt
} from '../utils/validation.js';

export function buildDailySummary(db, userId) {
  const tasks = db
    .prepare('SELECT * FROM tasks WHERE user_id = ?')
    .all(userId);

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const completedToday = tasks.filter(
    (t) => t.status === 'done' && t.completed_at?.startsWith(todayPrefix)
  );
  const pending = tasks.filter((t) => t.status !== 'done');
  const criticalPending = pending.filter(
    (t) => t.priority === 'critical' || t.priority === 'high'
  );

  const focusRows = db
    .prepare('SELECT duration_minutes, ended_at FROM focus_sessions WHERE user_id = ?')
    .all(userId);
  const focusMinutesToday = focusRows
    .filter((f) => f.ended_at?.startsWith(todayPrefix))
    .reduce((sum, f) => sum + (f.duration_minutes || 0), 0);

  const totalCount = tasks.length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const completionRate = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const topPendingTitle = pending[0]?.title || null;
  const spokenSummary =
    pending.length === 0
      ? `Zero pending tasks! You completed ${doneCount} tasks and logged ${focusMinutesToday} focus minutes today. Clean sweep.`
      : `You have ${pending.length} active tasks, including ${criticalPending.length} high-priority items. ${
          topPendingTitle ? `Your top priority right now is: ${topPendingTitle}. ` : ''
        }You've completed ${doneCount} tasks and logged ${focusMinutesToday} focus minutes today. Let's lock in.`;

  return {
    totalTasks: totalCount,
    completedTasks: doneCount,
    completedToday: completedToday.length,
    pendingTasks: pending.length,
    urgentPending: criticalPending.length,
    focusMinutesToday,
    completionRate,
    spokenSummary
  };
}

export function createProductivityRouter(db) {
  const router = Router();

  router.get('/focus', (req, res) => {
    const sessions = db
      .prepare(
        'SELECT * FROM focus_sessions WHERE user_id = ? ORDER BY ended_at DESC LIMIT 50'
      )
      .all(req.user.id);
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const focusMinutesToday = sessions
      .filter((s) => s.ended_at?.startsWith(todayPrefix))
      .reduce((acc, s) => acc + s.duration_minutes, 0);
    res.json({ sessions, focusMinutesToday });
  });

  router.post('/focus', (req, res) => {
    const durationMinutes = validatePositiveInt(req.body?.duration_minutes, 25, 1, 240);
    const notes = cleanString(req.body?.notes || '', 500);
    let taskId = req.body?.task_id || null;
    let taskTitle = null;

    if (taskId) {
      const task = db
        .prepare('SELECT id, title FROM tasks WHERE id = ? AND user_id = ?')
        .get(taskId, req.user.id);
      if (!task) taskId = null;
      else taskTitle = task.title;
    }

    const id = crypto.randomUUID();
    const endedAt = new Date();
    const startedAt = new Date(endedAt.getTime() - durationMinutes * 60000);

    db.prepare(
      `INSERT INTO focus_sessions (id, user_id, task_id, duration_minutes, notes, status, started_at, ended_at)
       VALUES (?, ?, ?, ?, ?, 'completed', ?, ?)`
    ).run(
      id,
      req.user.id,
      taskId,
      durationMinutes,
      notes,
      startedAt.toISOString(),
      endedAt.toISOString()
    );

    if (taskId) {
      db.prepare(
        `UPDATE tasks
         SET actual_minutes = actual_minutes + ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(durationMinutes, endedAt.toISOString(), taskId, req.user.id);
    }

    logActivity(db, {
      userId: req.user.id,
      actionType: 'FOCUS_COMPLETED',
      entityType: 'focus_session',
      entityId: id,
      title: `Completed ${durationMinutes}m focus sprint${
        taskTitle ? ` on "${taskTitle}"` : ''
      }`,
      details: { durationMinutes, notes }
    });

    const session = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
    return res.status(201).json({ session });
  });

  router.get('/activity', (req, res) => {
    const activities = db
      .prepare(
        'SELECT * FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 80'
      )
      .all(req.user.id)
      .map((row) => ({
        ...row,
        details: JSON.parse(row.details_json || '{}')
      }));
    return res.json({ activities });
  });

  router.get('/summary/daily', (req, res) => {
    return res.json({
      summary: buildDailySummary(db, req.user.id),
      calibration: computeCalibrationMetrics(db, req.user.id)
    });
  });

  router.get('/calibration', (req, res) => {
    return res.json({ calibration: computeCalibrationMetrics(db, req.user.id) });
  });

  router.get('/memory', (req, res) => {
    const memories = db
      .prepare(
        'SELECT * FROM ai_memories WHERE user_id = ? ORDER BY updated_at DESC'
      )
      .all(req.user.id);
    return res.json({ memories });
  });

  router.post('/memory', (req, res) => {
    const key = cleanString(req.body?.key, 80);
    const value = cleanString(req.body?.value, 500);
    const category = VALID_MEMORY_CATEGORIES.has(req.body?.category)
      ? req.body.category
      : 'context';

    if (!key || !value) {
      return res.status(400).json({ error: 'Memory key and value are required' });
    }

    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id FROM ai_memories WHERE user_id = ? AND key = ?')
      .get(req.user.id, key);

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
         VALUES (?, ?, ?, ?, ?, 'user', ?, ?)`
      ).run(id, req.user.id, key, value, category, now, now);
    }

    const memory = db.prepare('SELECT * FROM ai_memories WHERE id = ?').get(id);
    return res.status(201).json({ memory });
  });

  router.delete('/memory/:id', (req, res) => {
    const result = db
      .prepare('DELETE FROM ai_memories WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Memory not found' });
    }
    return res.json({ ok: true });
  });

  router.delete('/memory', (req, res) => {
    db.prepare('DELETE FROM ai_memories WHERE user_id = ?').run(req.user.id);
    if (taskId) {
      db.prepare(
        `UPDATE tasks
         SET actual_minutes = actual_minutes + ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(durationMinutes, endedAt.toISOString(), taskId, req.user.id);
    }

    logActivity(db, {
      userId: req.user.id,
      actionType: 'MEMORY_CLEARED',
      entityType: 'memory',
      title: 'Cleared all AI memory entries'
    });
    return res.json({ ok: true });
  });

  return router;
}
