import test from 'node:test';
import assert from 'node:assert/strict';
import { createSarvamClient, SarvamApiError } from '../src/services/sarvamClient.js';

function getHeader(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name);
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

test('Sarvam client rejects calls cleanly when API key is missing', async () => {
  const client = createSarvamClient({ apiKey: '' });
  await assert.rejects(
    () => client.chatCompletions({ messages: [{ role: 'user', content: 'hi' }] }),
    (err) => err instanceof SarvamApiError && err.status === 503 && err.code === 'SARVAM_NOT_CONFIGURED'
  );
});

test('Sarvam LLM client targets /v2/chat/completions with sarvam-105b and api-subscription-key', async () => {
  let capturedUrl = '';
  let capturedInit = null;

  const client = createSarvamClient({
    apiKey: 'test-sarvam-key-12345',
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });

  await client.chatCompletions({
    messages: [{ role: 'user', content: 'Plan my day' }],
    sessionAffinity: 'user-42'
  });

  assert.equal(capturedUrl, 'https://api.sarvam.ai/v2/chat/completions');
  assert.equal(capturedInit.method, 'POST');
  assert.equal(getHeader(capturedInit.headers, 'api-subscription-key'), 'test-sarvam-key-12345');
  assert.equal(getHeader(capturedInit.headers, 'x-session-affinity'), 'user-42');
  const body = JSON.parse(capturedInit.body);
  assert.equal(body.model, 'sarvam-105b');
});

test('Sarvam Saaras STT targets /speech-to-text with saaras:v4 multipart FormData', async () => {
  let capturedUrl = '';
  let capturedInit = null;

  const client = createSarvamClient({
    apiKey: 'test-sarvam-key-12345',
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({ transcript: 'Finish slides', language_code: 'en-IN' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });

  const res = await client.speechToText({
    audioBuffer: Buffer.from('fake-audio'),
    languageCode: 'en-IN',
    keyterms: ['ProcrastiNATION', 'DBMS']
  });

  assert.equal(capturedUrl, 'https://api.sarvam.ai/speech-to-text');
  assert.equal(getHeader(capturedInit.headers, 'api-subscription-key'), 'test-sarvam-key-12345');
  assert.ok(capturedInit.body instanceof FormData);
  assert.equal(capturedInit.body.get('model'), 'saaras:v4');
  assert.equal(res.transcript, 'Finish slides');
});

test('Sarvam Bulbul TTS targets /text-to-speech with bulbul:v3 JSON payload and lowercase speaker', async () => {
  let capturedUrl = '';
  let capturedInit = null;

  const client = createSarvamClient({
    apiKey: 'test-sarvam-key-12345',
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({ request_id: 'req-1', audios: ['UklGRg=='] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });

  const res = await client.textToSpeech({
    text: 'Stop scrolling. Start doing.',
    languageCode: 'en-IN',
    speaker: 'Priya'
  });

  assert.equal(capturedUrl, 'https://api.sarvam.ai/text-to-speech');
  const body = JSON.parse(capturedInit.body);
  assert.equal(body.model, 'bulbul:v3');
  assert.equal(body.language_code, 'en-IN');
  assert.equal(body.speaker, 'priya');
  assert.deepEqual(res.audios, ['UklGRg==']);
});
