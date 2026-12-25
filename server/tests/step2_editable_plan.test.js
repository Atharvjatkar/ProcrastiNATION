import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 2: User can edit a pending plan inline and execute the edited version', async () => {
  const mockSarvam = {
    async chatCompletions() {
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                assistant_reply: 'Drafted initial plan.',
                plan_summary: 'Initial Summary',
                tasks: [
                  {
                    title: 'Old Task Name',
                    priority: 'low',
                    estimated_minutes: 20,
                    subtasks: [{ title: 'Sub A', estimated_minutes: 10 }]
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

    const planRes = await fetch(`${base}/api/agent/plan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: 'Do work' })
    }).then((r) => r.json());

    const editedPlan = {
      ...planRes.plan,
      summary: 'Edited Sharp Plan',
      proposed_actions: [
        {
          tool: 'create_task',
          description: 'Ship Edited Task',
          requiresExplicitApproval: false,
          params: {
            title: 'Ship Edited Task',
            priority: 'critical',
            estimated_minutes: 60,
            subtasks: [
              { title: 'Step 1 edited', estimated_minutes: 20 },
              { title: 'Step 2 added', estimated_minutes: 40 }
            ]
          }
        }
      ]
    };

    const execRes = await fetch(
      `${base}/api/agent/plans/${planRes.plan.id}/approve`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          selectedActionIndices: [0],
          editedPlan
        })
      }
    ).then((r) => r.json());

    assert.equal(execRes.status, 'executed');
    assert.equal(execRes.tasks[0].title, 'Ship Edited Task');
    assert.equal(execRes.tasks[0].priority, 'critical');
    assert.equal(execRes.tasks[0].estimated_minutes, 60);
    assert.equal(execRes.tasks[0].subtasks.length, 2);
    assert.equal(execRes.tasks[0].subtasks[1].estimated_minutes, 40);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
