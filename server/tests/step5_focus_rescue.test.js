import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 5: I am stuck unblock and Deadline Rescue scope-cut approval work end-to-end', async () => {
  const mockSarvam = {
    async chatCompletions({ messages }) {
      const sys = messages[0].content;
      if (sys.includes('clicked "I\'m stuck"')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  diagnosis: 'Trying to perfect slide design before locking the bullet points.',
                  micro_step: 'Write raw 5-word titles for Slides 1-3 in plain text right now.',
                  starter_hint: 'Slide 1: Problem -> Slide 2: Demo -> Slide 3: Impact'
                })
              }
            }
          ]
        };
      }
      if (sys.includes('DEADLINE RESCUE MODE')) {
        const userPayload = JSON.parse(messages[1].content);
        const taskId = userPayload.tasks[0].id;
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  rescue_summary: 'Ship working core demo and cut custom animations.',
                  keep_items: ['Core API demo', '3-slide summary'],
                  cut_items: ['Custom SVG animations', 'Bonus appendix'],
                  proposed_actions: [
                    {
                      tool: 'update_task',
                      description: 'Cut scope to 45m MVP',
                      requiresExplicitApproval: false,
                      params: {
                        task_id: taskId,
                        priority: 'critical',
                        estimated_minutes: 45
                      }
                    }
                  ]
                })
              }
            }
          ]
        };
      }
      return { choices: [{ message: { content: '{}' } }] };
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

    const { task } = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Build Demo Deck',
        priority: 'medium',
        estimated_minutes: 120
      })
    }).then((r) => r.json());

    // 1. Test "I'm stuck"
    const stuckRes = await fetch(`${base}/api/agent/stuck`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ task_id: task.id, blocker_note: 'Staring at blank slide' })
    }).then((r) => r.json());
    assert.match(stuckRes.micro_step, /Slides 1-3/i);

    // 2. Test Deadline Rescue -> returns pending approval plan
    const rescueRes = await fetch(`${base}/api/agent/deadline-rescue`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ task_id: task.id, available_minutes: 45 })
    }).then((r) => r.json());
    assert.equal(rescueRes.keep_items.length, 2);
    assert.equal(rescueRes.cut_items.length, 2);
    assert.equal(rescueRes.plan.status, 'pending_approval');

    // 3. Approve rescue scope cut -> updates task priority & estimated_minutes
    const execRes = await fetch(
      `${base}/api/agent/plans/${rescueRes.plan.id}/approve`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({})
      }
    ).then((r) => r.json());
    assert.equal(execRes.status, 'executed');
    assert.equal(execRes.tasks[0].priority, 'critical');
    assert.equal(execRes.tasks[0].estimated_minutes, 45);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
