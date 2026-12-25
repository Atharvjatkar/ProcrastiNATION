import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('Step 6: Voice nudge supports English, Hindi, Marathi (mr-IN), and Hinglish via Bulbul TTS', async () => {
  const seenTtsLanguages = [];
  const mockSarvam = {
    async chatCompletions({ messages }) {
      const sys = messages[0].content;
      if (sys.includes('Marathi')) {
        return { choices: [{ message: { content: 'फक्त 2 मिनिटे focus करा, काम नक्की पूर्ण होईल!' } }] };
      }
      if (sys.includes('Hinglish')) {
        return { choices: [{ message: { content: 'अभी focus mode start करो, सिर्फ 2 minutes में momentum बन जाएगा!' } }] };
      }
      if (sys.includes('Hindi')) {
        return { choices: [{ message: { content: 'अभी शुरुआत करें, केवल दो मिनट का फोकस काफी है।' } }] };
      }
      return { choices: [{ message: { content: 'Lock in for just two minutes right now!' } }] };
    },
    async textToSpeech({ text, languageCode }) {
      seenTtsLanguages.push({ text, languageCode });
      return {
        request_id: `tts-${languageCode}`,
        audios: [Buffer.from(`WAV:${languageCode}:${text}`).toString('base64')]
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

    await fetch(`${base}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ title: 'Revise Computer Networks', priority: 'high' })
    });

    const expected = [
      ['english', 'en-IN'],
      ['hindi', 'hi-IN'],
      ['marathi', 'mr-IN'],
      ['hinglish', 'hi-IN']
    ];

    for (const [language, expectedCode] of expected) {
      const res = await fetch(`${base}/api/voice/nudge`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ language, reason: 'manual' })
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.language, language);
      assert.equal(data.language_code, expectedCode);
      assert.ok(data.audioBase64);
      assert.ok(data.text.length > 5);
    }

    assert.deepEqual(
      seenTtsLanguages.map((x) => x.languageCode),
      ['en-IN', 'hi-IN', 'mr-IN', 'hi-IN']
    );
  } finally {
    await new Promise((r) => srv.close(r));
    db.close();
  }
});
