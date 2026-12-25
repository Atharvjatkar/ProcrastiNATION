import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 3: Native Sarvam tool_calls (create_task, update_task, generate_draft, start_focus) execute and populate tool_calls log', async () => {
  let callIndex = 0;
  const mockSarvam = {
    async chatCompletions({ tools }) {
      callIndex += 1;
      if (callIndex === 1) {
        assert.ok(Array.isArray(tools) && tools.length === 4);
        return {
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Proposed 4 native tool calls.',
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'create_task',
                      arguments: JSON.stringify({
                        title: 'Finish Lab Report',
                        priority: 'high',
                        estimated_minutes: 40,
                        subtasks: [{ title: 'Write intro', estimated_minutes: 15 }]
                      })
                    }
                  },
                  {
                    id: 'call_2',
                    type: 'function',
                    function: {
                      name: 'update_task',
                      arguments: JSON.stringify({
                        task_title: 'Finish Lab Report',
                        priority: 'critical'
                      })
                    }
                  },
                  {
                    id: 'call_3',
                    type: 'function',
                    function: {
                      name: 'generate_draft',
                      arguments: JSON.stringify({
                        draft_type: 'starter_draft',
                        topic: 'Finish Lab Report',
                        task_title: 'Finish Lab Report'
                      })
                    }
                  },
                  {
                    id: 'call_4',
                    type: 'function',
                    function: {
                      name: 'start_focus',
                      arguments: JSON.stringify({
                        task_title: 'Finish Lab Report',
                        duration_minutes: 25,
                        goal: 'Finish intro section'
                      })
                    }
                  }
                ]
              }
            }
          ]
        };
      }
      return {
        choices: [
          {
            message: {
              content: '### Lab Report Starter\n- Objective:\n- Method:\n- Results:'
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
      body: JSON.stringify({ prompt: 'Create lab report, make it critical, draft intro, start focus' })
    }).then((r) => r.json());

    assert.equal(planRes.plan.proposed_actions.length, 4);

    const execRes = await fetch(`${base}/api/agent/plans/${planRes.plan.id}/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    }).then((r) => r.json());

    assert.equal(execRes.status, 'executed');
    assert.equal(execRes.tasks[0].priority, 'critical');
    assert.equal(execRes.tasks[0].status, 'in_progress');
    assert.equal(execRes.artifacts.length, 1);

    const focusResult = execRes.results.find((r) => r.tool === 'start_focus');
    assert.ok(focusResult.focusLaunch);
    assert.equal(focusResult.focusLaunch.duration_minutes, 25);

    const logRes = await fetch(`${base}/api/agent/tool-calls`, { headers }).then((r) =>
      r.json()
    );
    assert.equal(logRes.toolCalls.length, 4);
    assert.deepEqual(
      logRes.toolCalls.map((c) => c.tool_name).sort(),
      ['create_task', 'generate_draft', 'start_focus', 'update_task']
    );
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
