import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

function createMockSarvam() {
  return {
    async chatCompletions({ messages }) {
      const sys = messages[0].content;
      if (sys.includes('Respond ONLY with valid JSON matching this exact')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  assistant_reply:
                    'Got your back. I broke down your assignment, quiz prep, presentation, and teammate email.',
                  plan_summary: '4-Part Anti-Procrastination Action Plan',
                  suggested_schedule: [
                    { time_block: 'Tonight 7:30 PM', focus: 'Assignment Draft' },
                    { time_block: 'Tonight 9:00 PM', focus: 'Quiz Flashcards' }
                  ],
                  proposed_actions: [
                    {
                      tool: 'create_task',
                      description: 'Submit Distributed Systems Assignment',
                      requiresExplicitApproval: false,
                      params: {
                        title: 'Submit Distributed Systems Assignment',
                        priority: 'critical',
                        category: 'study',
                        due_at: new Date(Date.now() + 12 * 3600000).toISOString(),
                        subtasks: ['Outline proofs', 'Run tests', 'Export PDF']
                      }
                    },
                    {
                      tool: 'generate_study_notes',
                      description: 'Generate Quiz Prep Study Notes',
                      requiresExplicitApproval: false,
                      params: {
                        topic: 'Raft Consensus & Paxos',
                        focus_areas: ['Leader election', 'Log replication']
                      }
                    },
                    {
                      tool: 'create_presentation_outline',
                      description: 'Create Presentation Outline',
                      requiresExplicitApproval: false,
                      params: {
                        topic: 'Edge AI Latency Optimization',
                        slide_count: 6
                      }
                    },
                    {
                      tool: 'generate_email_draft',
                      description: 'Draft teammate sync email',
                      requiresExplicitApproval: false,
                      params: {
                        to_hint: 'Maya',
                        subject: 'Slide deck split for tomorrow',
                        context: 'Confirming slides 4-6 are done'
                      }
                    },
                    {
                      tool: 'save_memory',
                      description: 'Remember study preference',
                      requiresExplicitApproval: false,
                      params: {
                        key: 'preferred_sprint',
                        value: '25-minute evening study sprints',
                        category: 'preference'
                      }
                    }
                  ]
                })
              }
            }
          ]
        };
      }

      if (sys.includes('Write a crisp, human email draft')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  to: 'maya@team.dev',
                  subject: 'Slide deck split for tomorrow',
                  body: 'Hey Maya, I drafted the outline and I am finishing slides 1-3 tonight.'
                })
              }
            }
          ]
        };
      }

      return {
        choices: [
          {
            message: {
              content: '# Generated Content\n- Key point 1\n- Key point 2'
            }
          }
        ]
      };
    },
    async speechToText() {
      return {
        request_id: 'stt-test',
        transcript: 'Remind me to finish the presentation tonight',
        language_code: 'en-IN',
        language_probability: 0.98
      };
    },
    async textToSpeech() {
      return {
        request_id: 'tts-test',
        audios: [Buffer.from('RIFF_TEST_WAV').toString('base64')]
      };
    }
  };
}

async function startTestServer() {
  const { app, db } = createApp({
    dbPath: ':memory:',
    sarvamClient: createMockSarvam()
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      })
  };
}

test('Auth, user isolation, tasks CRUD, focus sessions, and daily summary work end-to-end', async () => {
  const srv = await startTestServer();
  try {
    // 1. Rejects unauthenticated access
    const unauth = await fetch(`${srv.baseUrl}/api/tasks`);
    assert.equal(unauth.status, 401);

    // 2. Register user A
    const regA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'user_alpha',
        display_name: 'Alpha',
        password: 'password123'
      })
    });
    assert.equal(regA.status, 201);
    const cookieA = regA.headers.get('set-cookie').split(';')[0];

    // 3. Create task for User A
    const createRes = await fetch(`${srv.baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Write unit tests',
        priority: 'high',
        subtasks: ['Auth tests', 'Agent tests']
      })
    });
    assert.equal(createRes.status, 201);
    const { task } = await createRes.json();
    assert.equal(task.subtasks.length, 2);

    // 4. Register User B and verify User B cannot see or delete User A's task
    const regB = await fetch(`${srv.baseUrl}/api/auth/guest`, { method: 'POST' });
    const cookieB = regB.headers.get('set-cookie').split(';')[0];
    const delAttempt = await fetch(`${srv.baseUrl}/api/tasks/${task.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieB }
    });
    assert.equal(delAttempt.status, 404);

    // 5. Toggle subtask and task done for User A
    const subRes = await fetch(
      `${srv.baseUrl}/api/tasks/${task.id}/subtasks/${task.subtasks[0].id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ is_done: true })
      }
    );
    assert.equal(subRes.status, 200);
    const subData = await subRes.json();
    assert.equal(subData.subtask.is_done, 1);

    await fetch(`${srv.baseUrl}/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ status: 'done' })
    });

    // 6. Log focus sprint and verify summary
    const focusRes = await fetch(`${srv.baseUrl}/api/focus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ task_id: task.id, duration_minutes: 25, notes: 'Solid' })
    });
    assert.equal(focusRes.status, 201);

    const summaryRes = await fetch(`${srv.baseUrl}/api/summary/daily`, {
      headers: { Cookie: cookieA }
    });
    const { summary } = await summaryRes.json();
    assert.equal(summary.completedTasks, 1);
    assert.equal(summary.focusMinutesToday, 25);
    assert.equal(summary.completionRate, 100);
  } finally {
    await srv.close();
  }
});

test('AI Agent plan -> selective approval -> tool execution -> artifacts -> voice -> memory deletion', async () => {
  const srv = await startTestServer();
  try {
    const guest = await fetch(`${srv.baseUrl}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // 1. Plan with AI Agent
    const planRes = await fetch(`${srv.baseUrl}/api/agent/plan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt:
          'I have an assignment due tomorrow, need to prepare for a quiz, finish my presentation and email my teammate.'
      })
    });
    assert.equal(planRes.status, 200);
    const { plan } = await planRes.json();
    assert.equal(plan.status, 'pending_approval');
    assert.equal(plan.proposed_actions.length, 5);

    // 2. Approve & Execute all 5 tools
    const execRes = await fetch(`${srv.baseUrl}/api/agent/plans/${plan.id}/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ selectedActionIndices: [0, 1, 2, 3, 4] })
    });
    assert.equal(execRes.status, 200);
    const execData = await execRes.json();
    assert.equal(execData.status, 'executed');
    assert.equal(execData.tasks.length, 1);
    assert.equal(execData.tasks[0].subtasks.length, 3);
    assert.equal(execData.artifacts.length, 3);

    // 3. Re-approving same plan returns 409 Conflict
    const reApprove = await fetch(`${srv.baseUrl}/api/agent/plans/${plan.id}/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    });
    assert.equal(reApprove.status, 409);

    // 4. Email draft starts as 'draft' and can be approved
    const emailArt = execData.artifacts.find((a) => a.type === 'email_draft');
    assert.equal(emailArt.status, 'draft');
    const approveArt = await fetch(
      `${srv.baseUrl}/api/agent/artifacts/${emailArt.id}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'approved' })
      }
    );
    assert.equal(approveArt.status, 200);

    // 5. Memory was saved and user can delete it
    const memRes = await fetch(`${srv.baseUrl}/api/memory`, { headers });
    const { memories } = await memRes.json();
    assert.equal(memories.length, 1);
    const delMem = await fetch(`${srv.baseUrl}/api/memory/${memories[0].id}`, {
      method: 'DELETE',
      headers
    });
    assert.equal(delMem.status, 200);

    // 6. Voice STT + TTS endpoints
    const form = new FormData();
    form.append('audio', new Blob(['mock-audio'], { type: 'audio/webm' }), 'voice.webm');
    const sttRes = await fetch(`${srv.baseUrl}/api/voice/transcribe`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form
    });
    assert.equal(sttRes.status, 200);
    const sttData = await sttRes.json();
    assert.equal(sttData.transcript, 'Remind me to finish the presentation tonight');

    const ttsRes = await fetch(`${srv.baseUrl}/api/voice/daily-brief`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ language_code: 'en-IN' })
    });
    assert.equal(ttsRes.status, 200);
    const ttsData = await ttsRes.json();
    assert.ok(ttsData.audioBase64);
  } finally {
    await srv.close();
  }
});
