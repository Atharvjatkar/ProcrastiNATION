import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Maximum Sarvam AI integration: model selector, Saaras keyterms, auto-language Bulbul TTS, and Mayura artifact translation', async () => {
  let capturedModel = null;
  let capturedKeyterms = null;
  let capturedSpeakLang = null;

  const mockSarvam = {
    async chatCompletions({ model }) {
      capturedModel = model;
      return {
        choices: [
          {
            message: {
              content: JSON.stringify({
                assistant_reply: 'Planned with GLM 5.3 Flash!',
                plan_summary: 'Open-Weight Model Plan',
                tasks: [
                  {
                    title: 'Revise Distributed Consensus',
                    priority: 'high',
                    estimated_minutes: 30,
                    subtasks: [{ title: 'Read Raft section 5', estimated_minutes: 15 }]
                  }
                ],
                proposed_actions: [
                  {
                    tool: 'create_task',
                    description: 'Revise Distributed Consensus',
                    params: {
                      title: 'Revise Distributed Consensus',
                      priority: 'high',
                      estimated_minutes: 30,
                      subtasks: [{ title: 'Read Raft section 5', estimated_minutes: 15 }]
                    }
                  },
                  {
                    tool: 'generate_draft',
                    description: 'Draft study notes',
                    params: {
                      draft_type: 'study_notes',
                      topic: 'Raft Consensus',
                      task_title: 'Revise Distributed Consensus'
                    }
                  }
                ]
              })
            }
          }
        ]
      };
    },
    async speechToText({ keyterms }) {
      capturedKeyterms = keyterms;
      return {
        transcript: 'Revise Distributed Consensus notes',
        language_code: 'en-IN',
        request_id: 'stt-k'
      };
    },
    async identifyLanguage() {
      return { language_code: 'mr-IN', script_code: 'Deva' };
    },
    async textToSpeech({ languageCode }) {
      capturedSpeakLang = languageCode;
      return {
        request_id: 'tts-auto',
        audios: [Buffer.from('WAV_OK').toString('base64')]
      };
    },
    async translateText({ input, targetLanguageCode }) {
      return {
        translated_text: `[${targetLanguageCode}] ${input}`,
        source_language_code: 'en-IN',
        target_language_code: targetLanguageCode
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

    // 1. Plan using Token Factory open-weight model glm5.3-flash
    const planRes = await fetch(`${base}/api/agent/plan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: 'Plan Raft revision and draft study notes',
        model: 'glm5.3-flash'
      })
    }).then((r) => r.json());
    assert.equal(capturedModel, 'glm5.3-flash');

    // 2. Approve plan to create task & study notes artifact
    const execRes = await fetch(
      `${base}/api/agent/plans/${planRes.plan.id}/approve`,
      { method: 'POST', headers, body: JSON.stringify({}) }
    ).then((r) => r.json());
    const artifact = execRes.artifacts[0];
    assert.ok(artifact);

    // 3. Translate artifact to Marathi (mr-IN)
    const transRes = await fetch(
      `${base}/api/agent/artifacts/${artifact.id}/translate`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ target_language_code: 'mr-IN' })
      }
    );
    assert.equal(transRes.status, 201);
    const transData = await transRes.json();
    assert.match(transData.artifact.content_markdown, /^\[mr-IN\]/);

    // 4. Voice transcribe passes active task keyterms to Saaras v4
    const form = new FormData();
    form.append('audio', new Blob(['fake'], { type: 'audio/webm' }), 'mic.webm');
    await fetch(`${base}/api/voice/transcribe`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form
    });
    assert.ok(capturedKeyterms.includes('Distributed'));
    assert.ok(capturedKeyterms.includes('Consensus'));

    // 5. Auto-language Bulbul TTS detects Marathi via identifyLanguage
    await fetch(`${base}/api/voice/speak`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'काम सुरू करा!', language_code: 'auto' })
    });
    assert.equal(capturedSpeakLang, 'mr-IN');
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
