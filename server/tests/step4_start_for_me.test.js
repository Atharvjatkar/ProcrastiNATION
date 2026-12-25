import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 4: Start-for-me generates a starter draft artifact and one 2-minute next action', async () => {
  const mockSarvam = {
    async chatCompletions() {
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                two_minute_action:
                  'Open slides.new, paste the 5 slide headers below, and fill Slide 1 title.',
                starter_draft_title: 'Starter Draft: Pitch Deck Intro',
                starter_draft_markdown:
                  '# Slide 1: The Hook\n- Problem: Students stall before starting.\n# Slide 2: Solution\n- ProcrastiNATION turns vague intent into 2-minute starts.'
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

    const { task } = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Finish Hackathon Pitch Deck', priority: 'critical' })
    }).then((r) => r.json());

    const startRes = await fetch(`${base}/api/agent/tasks/${task.id}/start-for-me`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    }).then((r) => r.json());

    assert.match(startRes.two_minute_action, /paste the 5 slide headers/i);
    assert.ok(startRes.artifact.id);
    assert.equal(startRes.tasks[0].status, 'in_progress');
    assert.equal(startRes.toolCalls[0].tool_name, 'start_for_me');
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
