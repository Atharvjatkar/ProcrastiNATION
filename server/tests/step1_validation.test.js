import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStructuredPlanPayload,
  ValidationError
} from '../src/utils/validation.js';
import { createApp } from '../src/app.js';

test('Step 1: Server validates structured JSON tasks, subtask estimates, priority, and deadlines', () => {
  const validated = validateStructuredPlanPayload({
    assistant_reply: 'Ready to crush this.',
    plan_summary: 'Exam & Deck Sprint',
    tasks: [
      {
        title: 'Prepare DBMS Quiz',
        priority: 'CRITICAL',
        category: 'study',
        due_at: '2026-12-26T18:00:00Z',
        estimated_minutes: 45,
        subtasks: [
          { title: 'Review 3NF/BCNF rules', estimated_minutes: 20 },
          { title: 'Solve 5 indexing questions', estimated_minutes: 25 }
        ]
      }
    ]
  });

  assert.equal(validated.tasks.length, 1);
  assert.equal(validated.tasks[0].priority, 'critical');
  assert.equal(validated.tasks[0].estimated_minutes, 45);
  assert.equal(validated.tasks[0].subtasks[0].estimated_minutes, 20);
  assert.equal(validated.proposed_actions[0].tool, 'create_task');
});

test('Step 1: Server rejects invalid deadline or empty task list with ValidationError (422)', () => {
  assert.throws(
    () =>
      validateStructuredPlanPayload({
        plan_summary: 'Bad Plan',
        tasks: [{ title: 'Broken Task', due_at: 'not-a-date' }]
      }),
    (err) => err instanceof ValidationError && err.status === 422
  );

  assert.throws(
    () =>
      validateStructuredPlanPayload({
        plan_summary: 'Empty Plan',
        tasks: [],
        proposed_actions: []
      }),
    (err) => err instanceof ValidationError && err.status === 422
  );
});

test('Step 1: POST /api/agent/plan returns 422 when Sarvam returns malformed JSON schema', async () => {
  const badSarvam = {
    async chatCompletions() {
      return {
        choices: [{ message: { content: 'Not valid JSON at all!' } }]
      };
    }
  };
  const { app, db } = createApp({ dbPath: ':memory:', sarvamClient: badSarvam });
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];

    const res = await fetch(`${base}/api/agent/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ prompt: 'Do my homework' })
    });
    assert.equal(res.status, 422);
    const body = await res.json();
    assert.match(body.error, /structured JSON/i);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
