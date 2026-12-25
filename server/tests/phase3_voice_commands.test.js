import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import {
  normalizeMultilingualDatePhrase,
  normalizeVoiceLanguageCode
} from '../src/services/voiceCommand.js';

test('Phase 3 Helpers: normalizes Hindi/Marathi date phrases and detects Marathi Devanagari markers', () => {
  assert.equal(normalizeMultilingualDatePhrase('कल शाम'), 'tomorrow 6:00 PM');
  assert.equal(normalizeMultilingualDatePhrase('उद्या'), 'tomorrow');
  assert.equal(normalizeMultilingualDatePhrase('उद्यावर'), 'tomorrow');
  assert.equal(normalizeMultilingualDatePhrase('परवा'), 'in 2 days');
  assert.equal(normalizeVoiceLanguageCode('unknown', 'हे काम उद्यावर ढकल'), 'mr-IN');
  assert.equal(normalizeVoiceLanguageCode('unknown', 'आगे क्या करूं?'), 'hi-IN');
  assert.equal(normalizeVoiceLanguageCode('unknown', 'Move this task to tomorrow'), 'en-IN');
});

test('Phase 3 Voice Command: audio STT -> LLM -> Bulbul TTS, silence guard, text fallback, clarification, confirmation gate, and rescue reuse', async () => {
  let llmCalls = 0;
  let capturedKeyterms = [];
  let ttsLanguages = [];

  const mockSarvam = {
    async speechToText({ audioBuffer, keyterms }) {
      capturedKeyterms = keyterms || [];
      const marker = audioBuffer.toString('utf8');
      if (marker.includes('SILENCE_CLIP')) {
        return { transcript: '   ', language_code: 'en-IN', request_id: 'stt-silent' };
      }
      if (marker.includes('MARATHI_AUDIO')) {
        return {
          transcript: 'माझ्याकडे फक्त दोन तास आहेत',
          language_code: 'mr-IN',
          request_id: 'stt-mr'
        };
      }
      return {
        transcript: 'Move this task to tomorrow',
        language_code: 'en-IN',
        request_id: 'stt-en'
      };
    },
    async chatCompletions({ messages }) {
      llmCalls += 1;
      const userJson = JSON.parse(messages[1].content);
      const cmd = userJson.user_command || '';

      // Deadline rescue sub-call comes from runDeadlineRescue (has budget_minutes)
      if (typeof userJson.budget_minutes === 'number') {
        return {
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  rescue_summary: 'Ship OS lab core functions within 120m.',
                  keep_steps: [
                    { title: 'Finish scheduler loop', estimated_minutes: 45 },
                    { title: 'Run verification tests', estimated_minutes: 30 }
                  ],
                  cut_items: ['Skip extra formatting'],
                  two_minute_action: 'Open scheduler.c and compile baseline.',
                  starter_outline_title: 'MVP Rescue: 2-Hour Plan',
                  starter_outline_bullets: ['1. Core scheduler', '2. Smoke tests']
                })
              }
            }
          ]
        };
      }

      if (cmd.includes('What should I do next')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'what_next',
                  response_language_code: 'en-IN',
                  task_query: '',
                  spoken_reply: 'Start with OS Lab first.',
                  two_minute_action: 'Open terminal and check lab directory.'
                })
              }
            }
          ]
        };
      }

      if (cmd.includes('Summarise')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'summarise_pending',
                  response_language_code: 'en-IN',
                  spoken_reply: 'You have 2 pending tasks due soon.'
                })
              }
            }
          ]
        };
      }

      if (cmd.includes('दोन तास') || cmd.includes('two hours')) {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'time_budget_rescue',
                  response_language_code: 'mr-IN',
                  task_query: '',
                  available_minutes: 120,
                  spoken_reply: 'तुमच्याकडे फक्त दोन तास आहेत. मी MVP प्लॅन तयार केला आहे.'
                })
              }
            }
          ]
        };
      }

      if (cmd.includes('कल') || cmd.includes('tomorrow') || cmd.includes('उद्या')) {
        const isHi = cmd.includes('कल');
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'reschedule_task',
                  response_language_code: isHi ? 'hi-IN' : 'en-IN',
                  task_query: 'this task',
                  deadline_raw: isHi ? 'कल' : 'tomorrow',
                  spoken_reply: 'Preparing reschedule proposal.'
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
              content: JSON.stringify({
                intent: 'what_next',
                response_language_code: 'en-IN',
                spoken_reply: 'Focus on your top priority.'
              })
            }
          }
        ]
      };
    },
    async textToSpeech({ text, languageCode }) {
      ttsLanguages.push(languageCode);
      if (text.includes('SIMULATE_TTS_FAIL')) {
        throw new Error('Bulbul unavailable');
      }
      return { audios: [Buffer.from('RIFFfakewavdata').toString('base64')], request_id: 'tts-1' };
    }
  };

  const { app, db } = createApp({ dbPath: ':memory:', sarvamClient: mockSarvam });
  const srv = await new Promise((r) => {
    const s = app.listen(0, () => r(s));
  });

  try {
    const base = `http://127.0.0.1:${srv.address().port}`;
    const guest = await fetch(`${base}/api/auth/guest`, { method: 'POST' });
    const cookie = guest.headers.get('set-cookie').split(';')[0];
    const headers = { 'Content-Type': 'application/json', Cookie: cookie };

    // Create 2 distinct pending tasks
    const t1 = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Operating Systems Scheduler Lab', priority: 'high', estimated_minutes: 180 })
    }).then((r) => r.json()).then((d) => d.task);

    const t2 = await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Database Quiz Prep', priority: 'medium', estimated_minutes: 90 })
    }).then((r) => r.json()).then((d) => d.task);

    // 1. Silence clip stops cleanly before LLM
    const silentForm = new FormData();
    silentForm.append('audio', new Blob([Buffer.from('SILENCE_CLIP_PADDING_BYTES_OVER_100_' + '0'.repeat(120))], { type: 'audio/webm' }), 'silent.webm');
    const silentRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: silentForm
    }).then((r) => r.json());
    assert.equal(silentRes.status, 'silence');
    assert.equal(silentRes.transcript, '');
    assert.equal(llmCalls, 0);

    // 2. Spoken audio "Move this task to tomorrow" -> ambiguous because 2 tasks exist! Must ask, NOT mutate!
    const ambigForm = new FormData();
    ambigForm.append('audio', new Blob([Buffer.from('VOICE_CLIP_PADDING_' + '1'.repeat(120))], { type: 'audio/webm' }), 'cmd.webm');
    const ambigRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: ambigForm
    }).then((r) => r.json());

    assert.ok(capturedKeyterms.includes('Operating') || capturedKeyterms.includes('Scheduler'));
    assert.equal(ambigRes.input_mode, 'audio');
    assert.equal(ambigRes.transcript, 'Move this task to tomorrow');
    assert.equal(ambigRes.status, 'needs_clarification');
    assert.equal(ambigRes.needs_clarification, true);
    assert.equal(ambigRes.requires_confirmation, false);
    assert.equal(ambigRes.candidate_tasks.length, 2);
    assert.ok(ambigRes.audioBase64);

    // 3. Clarify with task 2 (Hindi phrasing text fallback "इस टास्क को कल कर दो") -> pending_confirmation ONLY (DB NOT mutated yet!)
    const confirmRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        text_command: 'इस टास्क को कल कर दो',
        clarify_task_id: t2.id,
        language_code: 'hi-IN'
      })
    }).then((r) => r.json());

    assert.equal(confirmRes.status, 'pending_confirmation');
    assert.equal(confirmRes.requires_confirmation, true);
    assert.equal(confirmRes.language_code, 'hi-IN');
    assert.equal(confirmRes.plan.status, 'pending_approval');
    assert.equal(confirmRes.plan.proposed_actions[0].tool, 'update_task');
    assert.ok(confirmRes.resolved_deadline.due_at);

    // Confirm task 2 due_at is STILL null before user clicks Approve!
    const beforeApprove = await fetch(`${base}/api/tasks`, { headers }).then((r) => r.json());
    assert.equal(beforeApprove.tasks.find((t) => t.id === t2.id).due_at, null);

    // Approve confirmation plan -> NOW DB updates!
    const approved = await fetch(`${base}/api/agent/plans/${confirmRes.plan.id}/approve`, {
      method: 'POST',
      headers,
      body: JSON.stringify({})
    }).then((r) => r.json());
    assert.equal(approved.status, 'executed');
    assert.ok(approved.tasks.find((t) => t.id === t2.id).due_at);

    // 4. Marathi spoken audio ("माझ्याकडे फक्त दोन तास आहेत") -> reuses Phase 2 rescue + pending_confirmation + mr-IN TTS!
    const mrForm = new FormData();
    mrForm.append('audio', new Blob([Buffer.from('MARATHI_AUDIO_BYTES_' + '2'.repeat(120))], { type: 'audio/webm' }), 'mr.webm');
    const mrRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: mrForm
    }).then((r) => r.json());

    assert.equal(mrRes.status, 'pending_confirmation');
    assert.equal(mrRes.intent, 'time_budget_rescue');
    assert.equal(mrRes.language_code, 'mr-IN');
    assert.equal(mrRes.rescue.budget_minutes, 120);
    assert.ok(mrRes.rescue.schedule.length >= 1);
    assert.ok(ttsLanguages.includes('mr-IN'));

    // 5. Read-only text fallbacks ("What should I do next?" and "Summarise my pending assignments")
    const nextRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'What should I do next?', language_code: 'en-IN' })
    }).then((r) => r.json());
    assert.equal(nextRes.status, 'answered');
    assert.equal(nextRes.intent, 'what_next');
    assert.equal(nextRes.requires_confirmation, false);
    // t2 now has tomorrow's deadline while t1 has no deadline, so t2 ranks first by urgency
    assert.equal(nextRes.recommended_task.id, t2.id);

    const sumRes = await fetch(`${base}/api/voice/command`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text_command: 'Summarise my pending assignments', language_code: 'en-IN' })
    }).then((r) => r.json());
    assert.equal(sumRes.status, 'answered');
    assert.equal(sumRes.intent, 'summarise_pending');
    assert.equal(sumRes.pending_count, 2);
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
