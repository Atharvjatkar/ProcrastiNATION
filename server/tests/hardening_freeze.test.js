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
