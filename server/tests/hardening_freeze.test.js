import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { validateExtractedDocumentPayload } from '../src/services/documentExtractor.js';

const FAKE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

test('Hardening Item 2: Overdue deadlines in extracted PDFs are flagged deadline_is_overdue and deadline_needs_review', () => {
  const now = new Date('2026-12-26T18:00:00+05:30');
  const rawDoc = '[Page 1]\n1. Past Assignment (Due: Dec 20, 2026 11:59 PM).\n2. Upcoming Quiz (Due: Dec 30, 2026 5:00 PM).';
  const result = validateExtractedDocumentPayload(
    {
      document_summary: 'Mixed Deadlines',
      document_issue_date_raw: 'not found',
      tasks: [
        {
          title: 'Past Assignment',
          deadline_raw: 'Dec 20, 2026 11:59 PM',
          priority: 'high',
          estimated_minutes: 30,
          source_text: 'Past Assignment (Due: Dec 20, 2026 11:59 PM).'
        },
        {
          title: 'Upcoming Quiz',
          deadline_raw: 'Dec 30, 2026 5:00 PM',
          priority: 'medium',
          estimated_minutes: 30,
          source_text: 'Upcoming Quiz (Due: Dec 30, 2026 5:00 PM).'
        }
      ]
    },
    rawDoc,
    { now }
  );

  assert.equal(result.tasks[0].deadline_is_overdue, true);
  assert.equal(result.tasks[0].deadline_needs_review, true);
  assert.equal(result.tasks[1].deadline_is_overdue, false);
});

test('Hardening Item 3: Bad LLM JSON retries once and fails cleanly (422) without mutating DB across voice, PDF, and start-for-me', async () => {
  let docAttempts = 0;
  let voiceAttempts = 0;
  let startAttempts = 0;

  const badJsonSarvam = {
    async parseDocument() {
      return { job_id: 'j1', status: 'completed', page_count: 1, raw_text: '1. Homework Due tomorrow.' };
    },
    async chatCompletions({ messages }) {
      const sys = messages[0].content || '';
      if (sys.includes('uploaded PDF')) {
        docAttempts += 1;
        return { choices: [{ finish_reason: 'stop', message: { content: '{bad-json' } }] };
      }
      if (sys.includes('overcome procrastination right this second')) {
        startAttempts += 1;
        return { choices: [{ finish_reason: 'stop', message: { content: 'not json at all' } }] };
      }
      voiceAttempts += 1;
      return { choices: [{ finish_reason: 'stop', message: { content: '{broken' } }] };
    },
    async textToSpeech() {
      return { audios: [Buffer.from('RIFFok').toString('base64')] };
    }
  };

  const { app, db } = createApp({ dbPath: ':memory:', sarvamClient: badJsonSarvam, sarvamRateLimit: false });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    const seed = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Existing Task', priority: 'high', estimated_minutes: 45 })
    }).then((r) => r.json()).then((d) => d.task);

    // 1. PDF bad JSON twice -> retries once (2 attempts), returns 422, ZERO plans inserted
    const pdfForm = new FormData();
    pdfForm.append('file', new Blob([FAKE_PDF], { type: 'application/pdf' }), 'bad.pdf');
    const docRes = await fetch(`${base}/api/agent/documents/extract`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: pdfForm
    });
    assert.equal(docRes.status, 422);
    assert.equal(docAttempts, 2);
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM agent_plans').get().c, 0);

    // 2. Voice command bad JSON twice -> retries once (2 attempts), returns 422, ZERO plans or task edits
    const voiceRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'Move this task to tomorrow' })
    });
    assert.equal(voiceRes.status, 422);
    assert.equal(voiceAttempts, 2);
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM agent_plans').get().c, 0);

    // 3. Start-for-me bad JSON twice -> retries once (2 attempts), returns 422, task stays 'todo' with 0 artifacts
    const startRes = await fetch(`${base}/api/agent/tasks/${seed.id}/start-for-me`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    });
    assert.equal(startRes.status, 422);
    assert.equal(startAttempts, 2);
    const taskAfter = db.prepare('SELECT status FROM tasks WHERE id = ?').get(seed.id);
    assert.equal(taskAfter.status, 'todo');
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM artifacts').get().c, 0);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});

test('Hardening Item 4: Rate limiting protects Sarvam routes with 429 while leaving read-only state unblocked', async () => {
  const { app, db } = createApp({
    dbPath: ':memory:',
    sarvamRateLimit: { windowMs: 60_000, max: 2 },
    sarvamClient: {
      async chatCompletions() {
        return {
          choices: [{ message: { content: JSON.stringify({ intent: 'what_next', response_language_code: 'en-IN', spoken_reply: 'Do Task 1.' }) } }]
        };
      },
      async textToSpeech() {
        return { audios: [Buffer.from('RIFFok').toString('base64')] };
      }
    }
  });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    const r1 = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'What next?' })
    });
    const r2 = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'What next?' })
    });
    const r3 = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'What next?' })
    });

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r3.status, 429);
    const body3 = await r3.json();
    assert.equal(body3.code, 'RATE_LIMITED');
    assert.ok(r3.headers.get('retry-after'));

    // Read-only /api/agent/state remains unblocked!
    const stateRes = await fetch(`${base}/api/agent/state`, { headers: { Cookie: cookie } });
    assert.equal(stateRes.status, 200);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});

test('Security: IP-based account creation & Sarvam credit limits enforce X-Forwarded-For behind Render proxy', async () => {
  const { app, db } = createApp({
    dbPath: ':memory:',
    authCreationRateLimit: { windowMs: 60_000, max: 2 },
    sarvamRateLimit: { windowMs: 60_000, max: 5, ipMax: 2 },
    sarvamClient: {
      async chatCompletions() {
        return {
          choices: [{ message: { content: JSON.stringify({ intent: 'what_next', response_language_code: 'en-IN', spoken_reply: 'Start Task.' }) } }]
        };
      },
      async textToSpeech() {
        return { audios: [Buffer.from('RIFFok').toString('base64')] };
      }
    }
  });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const ipAHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' };
    const ipBHeaders = { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.11' };

    // 1. Account/session creation limit on IP A: 1st guest (201), 2nd register (201), 3rd blocked (429)
    const g1 = await fetch(`${base}/api/auth/guest`, { method: 'POST', headers: ipAHeaders });
    assert.equal(g1.status, 201);
    const cookieA1 = g1.headers.get('set-cookie').split(';')[0];

    const reg2 = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: ipAHeaders,
      body: JSON.stringify({ username: 'user_proxy_a2', password: 'password123' })
    });
    assert.equal(reg2.status, 201);
    const cookieA2 = reg2.headers.get('set-cookie').split(';')[0];

    const g3Blocked = await fetch(`${base}/api/auth/guest`, { method: 'POST', headers: ipAHeaders });
    assert.equal(g3Blocked.status, 429);
    assert.equal((await g3Blocked.json()).code, 'ACCOUNT_RATE_LIMITED');

    // Different forwarded IP B still creates cleanly
    const gB = await fetch(`${base}/api/auth/guest`, { method: 'POST', headers: ipBHeaders });
    assert.equal(gB.status, 201);
    const cookieB = gB.headers.get('set-cookie').split(';')[0];

    // 2. Rotating accounts on same IP A shares Sarvam IP limit (ipMax: 2 vs user max: 5)
    const v1 = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { ...ipAHeaders, Cookie: cookieA1 },
      body: JSON.stringify({ text_command: 'What next?' })
    });
    const v2 = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { ...ipAHeaders, Cookie: cookieA2 },
      body: JSON.stringify({ text_command: 'What next?' })
    });
    const v3Blocked = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { ...ipAHeaders, Cookie: cookieA2 },
      body: JSON.stringify({ text_command: 'What next?' })
    });
    assert.equal(v1.status, 200);
    assert.equal(v2.status, 200);
    assert.equal(v3Blocked.status, 429);

    // IP B's Sarvam quota is unaffected
    const vB = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { ...ipBHeaders, Cookie: cookieB },
      body: JSON.stringify({ text_command: 'What next?' })
    });
    assert.equal(vB.status, 200);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});

test('Safe Demo Reset: requires confirmation, clears only current user demo data, and preserves other users and auth session', async () => {
  const { app, db } = createApp({ dbPath: ':memory:' });
  const srv = await new Promise((r) => { const s = app.listen(0, () => r(s)); });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const uA = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookieA = uA.headers.get('set-cookie').split(';')[0];
    const hA = { 'Content-Type': 'application/json', Cookie: cookieA };

    const uB = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookieB = uB.headers.get('set-cookie').split(';')[0];
    const hB = { 'Content-Type': 'application/json', Cookie: cookieB };

    // Populate User A & User B data
    const taskA = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ title: 'User A Demo Task', priority: 'high', subtasks: [{ title: 'Sub A', estimated_minutes: 10 }] })
    }).then((r) => r.json()).then((d) => d.task);
    await fetch(`${base}/api/focus`, { method: 'POST', headers: hA, body: JSON.stringify({ task_id: taskA.id, duration_minutes: 15 }) });
    await fetch(`${base}/api/memory`, { method: 'POST', headers: hA, body: JSON.stringify({ key: 'pref', value: 'morning' }) });

    await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers: hB,
      body: JSON.stringify({ title: 'User B Untouched Task', priority: 'medium' })
    });
    await fetch(`${base}/api/memory`, { method: 'POST', headers: hB, body: JSON.stringify({ key: 'lang', value: 'mr-IN' }) });

    // Missing confirmation rejects with 400 and deletes nothing
    const badReset = await fetch(`${base}/api/demo/reset`, {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({})
    });
    assert.equal(badReset.status, 400);
    assert.equal((await badReset.json()).code, 'CONFIRMATION_REQUIRED');
    assert.equal((await fetch(`${base}/api/tasks`, { headers: hA }).then((r) => r.json())).tasks.length, 1);

    // Explicit confirmation clears ONLY User A's demo data while preserving session
    const goodReset = await fetch(`${base}/api/demo/reset`, {
      method: 'POST',
      headers: hA,
      body: JSON.stringify({ confirm: 'RESET_DEMO' })
    });
    assert.equal(goodReset.status, 200);
    const resetBody = await goodReset.json();
    assert.equal(resetBody.ok, true);
    assert.equal(resetBody.deleted.tasks, 1);

    assert.equal((await fetch(`${base}/api/auth/me`, { headers: hA })).status, 200);
    assert.equal((await fetch(`${base}/api/tasks`, { headers: hA }).then((r) => r.json())).tasks.length, 0);
    assert.equal((await fetch(`${base}/api/memory`, { headers: hA }).then((r) => r.json())).memories.length, 0);
    assert.equal((await fetch(`${base}/api/focus`, { headers: hA }).then((r) => r.json())).sessions.length, 0);

    // User B's task and memory remain intact
    const bTasks = await fetch(`${base}/api/tasks`, { headers: hB }).then((r) => r.json());
    const bMems = await fetch(`${base}/api/memory`, { headers: hB }).then((r) => r.json());
    assert.equal(bTasks.tasks.length, 1);
    assert.equal(bTasks.tasks[0].title, 'User B Untouched Task');
    assert.equal(bMems.memories.length, 1);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
