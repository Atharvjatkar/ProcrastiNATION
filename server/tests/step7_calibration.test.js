import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 7: Tracks actual vs estimated time and snoozes, and adjusts future plan estimates', async () => {
  let capturedSystemPrompt = '';
  const mockSarvam = {
    async chatCompletions({ messages }) {
      capturedSystemPrompt = messages[0].content;
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                assistant_reply: 'Adjusted future plan based on your actual pace.',
                plan_summary: 'Calibrated Next Sprint',
                tasks: [
                  {
                    title: 'New Study Assignment',
                    priority: 'high',
                    category: 'study',
                    estimated_minutes: 30,
                    subtasks: [{ title: 'Read chapter', estimated_minutes: 10 }]
                  }
                ]
              })
            }
          }
        ]
      };
    }
  };

  const { app, db } = createApp({ dbPath: ':memory:', sarvamClient: mockSarvam });
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // 1. Create a task estimated at 30 minutes
    const { task } = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Write Algorithms Lab',
        category: 'study',
        estimated_minutes: 30
      })
    }).then((r) => r.json());

    // 2. Snooze it twice
    await fetch(`${base}/api/tasks/${task.id}/snooze`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ minutes: 60 })
    });
    const snooze2 = await fetch(`${base}/api/tasks/${task.id}/snooze`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ minutes: 60 })
    }).then((r) => r.json());
    assert.equal(snooze2.task.snooze_count, 2);

    // 3. Log 45 actual focus minutes on that task (1.5x estimated)
    await fetch(`${base}/api/focus`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ task_id: task.id, duration_minutes: 45, notes: 'Took longer' })
    });

    // 4. Verify calibration endpoint reflects 1.5x multiplier and 2 snoozes
    const calRes = await fetch(`${base}/api/calibration`, { headers }).then((r) =>
      r.json()
    );
    assert.equal(calRes.calibration.totalEstimatedMinutes, 30);
    assert.equal(calRes.calibration.totalActualMinutes, 45);
    assert.equal(calRes.calibration.timeMultiplier, 1.5);
    assert.equal(calRes.calibration.totalSnoozes, 2);
    assert.deepEqual(calRes.calibration.highSnoozeCategories, ['study']);

    // 5. Generate a new plan -> prompt receives calibration AND 30m estimate scales to 45m!
    const planRes = await fetch(`${base}/api/agent/plan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: 'Plan my next study assignment' })
    }).then((r) => r.json());

    assert.match(capturedSystemPrompt, /"timeMultiplier":1\.5/);
    assert.equal(planRes.plan.tasks[0].estimated_minutes, 45);
    assert.match(planRes.plan.calibration_note, /1\.5x/);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
