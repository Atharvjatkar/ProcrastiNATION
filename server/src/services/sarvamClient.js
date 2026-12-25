import { SarvamAIClient, SarvamAIError } from 'sarvamai';

export const ALLOWED_CHAT_MODELS = [
  { id: 'sarvam-105b', label: 'Sarvam 105B (Flagship Agent)', family: 'sarvam' },
  { id: 'sarvam-105b-conversations', label: 'Sarvam 105B Conversations', family: 'sarvam' },
  { id: 'glm5.3-flash', label: 'GLM 5.3 Flash (Fast Open-Weight)', family: 'openweight' },
  { id: 'glm5.3', label: 'GLM 5.3 (Deep Reasoning)', family: 'openweight' },
  { id: 'gemma4', label: 'Gemma 4 31B (Open-Weight)', family: 'openweight' },
  { id: 'deepseekv4.1-flash-1017', label: 'DeepSeek V4.1 Flash', family: 'openweight' },
  { id: 'qwen38-27b', label: 'Qwen 3.8 27B (Open-Weight)', family: 'openweight' }
];

export const ALLOWED_CHAT_MODEL_IDS = new Set(ALLOWED_CHAT_MODELS.map((m) => m.id));

export const BULBUL_V3_SPEAKERS = [
  'shubh',
  'priya',
  'ritu',
  'rahul',
  'kavya',
  'dev',
  'ishita',
  'kabir',
  'tanya',
  'aditya',
  'neha',
  'rohan',
  'simran',
  'anand'
];

export class SarvamApiError extends Error {
  constructor(message, { status = 500, code = 'SARVAM_ERROR', details = null } = {}) {
    super(message);
    this.name = 'SarvamApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function wrapSdkError(err, fallbackMsg) {
  if (err instanceof SarvamApiError) return err;
  if (err instanceof SarvamAIError) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 502;
    const msg =
      err.body?.error?.message ||
      err.body?.message ||
      err.message ||
      fallbackMsg;
    return new SarvamApiError(msg, {
      status: status >= 500 ? 502 : status,
      details: err.body || null
    });
  }
  return new SarvamApiError(err?.message || fallbackMsg, { status: 502 });
}

export function createSarvamClient({
  apiKey = undefined,
  chatModel = process.env.SARVAM_CHAT_MODEL || 'sarvam-105b',
  sttModel = process.env.SARVAM_STT_MODEL || 'saaras:v4',
  ttsModel = process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
  ttsSpeaker = process.env.SARVAM_TTS_SPEAKER || 'shubh',
  fetchImpl = undefined
} = {}) {
  function assertApiKey() {
    const resolvedKey = apiKey !== undefined ? apiKey : process.env.SARVAM_API_KEY;
    if (
      !resolvedKey ||
      resolvedKey === 'your_sarvam_api_key_here' ||
      resolvedKey.trim().length < 10
    ) {
      throw new SarvamApiError(
        'SARVAM_API_KEY is not configured on the backend. Add a valid key in .env.',
        { status: 503, code: 'SARVAM_NOT_CONFIGURED' }
      );
    }
    return resolvedKey.trim();
  }

  function getSdk() {
    const key = assertApiKey();
    return new SarvamAIClient({
      apiSubscriptionKey: key,
      ...(fetchImpl ? { fetch: fetchImpl } : {})
    });
  }

  async function chatCompletions({
    messages,
    model = chatModel,
    temperature = 0.35,
    max_tokens = 2048,
    tools = null,
    tool_choice = null,
    response_format = null,
    reasoning_effort = undefined,
    sessionAffinity = null
  }) {
    const sdk = getSdk();
    const resolvedModel = ALLOWED_CHAT_MODEL_IDS.has(model) ? model : chatModel;

    try {
      if (resolvedModel === 'sarvam-105b-conversations') {
        const req = {
          model: resolvedModel,
          messages,
          temperature,
          max_tokens,
          ...(Array.isArray(tools) && tools.length > 0 ? { tools } : {}),
          ...(Array.isArray(tools) && tools.length > 0 && tool_choice
            ? { tool_choice }
            : {}),
          ...(response_format ? { response_format } : {})
        };
        return await sdk.chat.completions(
          req,
          sessionAffinity
            ? { headers: { 'x-session-affinity': String(sessionAffinity) } }
            : undefined
        );
      }

      const reqV2 = {
        model: resolvedModel,
        messages,
        temperature,
        max_tokens,
        ...(sessionAffinity ? { 'x-session-affinity': String(sessionAffinity) } : {}),
        ...(reasoning_effort !== undefined ? { reasoning_effort } : {}),
        ...(Array.isArray(tools) && tools.length > 0 ? { tools } : {}),
        ...(Array.isArray(tools) && tools.length > 0 && tool_choice
          ? { tool_choice }
          : {}),
        ...(response_format ? { response_format } : {})
      };
      return await sdk.chat.completionsV2(reqV2);
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam LLM request failed');
    }
  }

  async function speechToText({
    audioBuffer,
    mimeType = 'audio/webm',
    filename = 'recording.webm',
    languageCode = 'unknown',
    mode = 'transcribe',
    keyterms = null,
    model = sttModel
  }) {
    const sdk = getSdk();
    try {
      const file = new Blob([audioBuffer], { type: mimeType });
      file.name = filename;

      const req = {
        file,
        model,
        mode,
        ...(languageCode ? { language_code: languageCode } : {}),
        ...(Array.isArray(keyterms) && keyterms.length > 0
          ? { keyterms: keyterms.slice(0, 50) }
          : {})
      };
      return await sdk.speechToText.transcribe(req);
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam Saaras STT failed');
    }
  }

  async function textToSpeech({
    text,
    languageCode = 'en-IN',
    speaker = ttsSpeaker,
    model = ttsModel,
    pace = 1.0,
    speechSampleRate = 22050
  }) {
    const sdk = getSdk();
    const clippedText = String(text || '').trim().slice(0, 2400);
    if (!clippedText) {
      throw new SarvamApiError('Text is required for speech synthesis', {
        status: 400,
        code: 'INVALID_TTS_INPUT'
      });
    }

    const normalizedSpeaker = String(speaker || 'shubh').toLowerCase().trim();
    const resolvedSpeaker = BULBUL_V3_SPEAKERS.includes(normalizedSpeaker)
      ? normalizedSpeaker
      : 'shubh';

    try {
      return await sdk.textToSpeech.convert({
        text: clippedText,
        language_code: languageCode,
        model,
        speaker: resolvedSpeaker,
        pace: Math.min(2.0, Math.max(0.5, Number(pace) || 1.0)),
        speech_sample_rate: speechSampleRate,
        enable_preprocessing: true
      });
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam Bulbul TTS failed');
    }
  }

  async function identifyLanguage({ input }) {
    const sdk = getSdk();
    const clipped = String(input || '').trim().slice(0, 950);
    if (!clipped) {
      return { language_code: 'en-IN', script_code: 'Latn' };
    }
    try {
      return await sdk.text.identifyLanguage({ input: clipped });
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam language identification failed');
    }
  }

  async function translateText({
    input,
    sourceLanguageCode = 'auto',
    targetLanguageCode = 'hi-IN',
    mode = 'modern-colloquial'
  }) {
    const sdk = getSdk();
    const text = String(input || '').trim();
    if (!text) {
      throw new SarvamApiError('Input text is required for translation', { status: 400 });
    }

    // Mayura:v1 supports auto source detection and up to 1000 chars per call; chunk safely at 850 chars
    const chunks = [];
    let current = '';
    for (const line of text.split('\n')) {
      if ((current + '\n' + line).length > 850 && current.length > 0) {
        chunks.push(current.trim());
        current = line;
      } else {
        current = current ? `${current}\n${line}` : line;
      }
    }
    if (current.trim()) chunks.push(current.trim());

    try {
      const translatedChunks = [];
      let detectedSource = sourceLanguageCode;
      for (const chunk of chunks) {
        const res = await sdk.text.translate({
          input: chunk.slice(0, 950),
          source_language_code: sourceLanguageCode,
          target_language_code: targetLanguageCode,
          mode,
          model: 'mayura:v1'
        });
        if (res?.source_language_code) detectedSource = res.source_language_code;
        translatedChunks.push(res?.translated_text || chunk);
      }

      return {
        translated_text: translatedChunks.join('\n\n'),
        source_language_code: detectedSource,
        target_language_code: targetLanguageCode
      };
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam translation failed');
    }
  }

  async function transliterateText({
    input,
    sourceLanguageCode = 'en-IN',
    targetLanguageCode = 'hi-IN',
    spokenForm = true
  }) {
    const sdk = getSdk();
    const clipped = String(input || '').trim().slice(0, 950);
    if (!clipped) return { transliterated_text: '' };
    try {
      return await sdk.text.transliterate({
        input: clipped,
        source_language_code: sourceLanguageCode,
        target_language_code: targetLanguageCode,
        spoken_form: spokenForm
      });
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam transliteration failed');
    }
  }

  async function parseDocument({
    pdfBuffer,
    filename = 'document.pdf',
    language = 'en-IN',
    maxWaitMs = 90000,
    pollIntervalMs = 1500
  }) {
    const sdk = getSdk();
    if (!pdfBuffer || !Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) {
      throw new SarvamApiError('Uploaded PDF file is empty', {
        status: 400,
        code: 'INVALID_PDF'
      });
    }
    const header = pdfBuffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new SarvamApiError('File does not have a valid PDF signature (%PDF-)', {
        status: 400,
        code: 'INVALID_PDF'
      });
    }

    try {
      const file = new Blob([pdfBuffer], { type: 'application/pdf' });
      file.name = filename;

      const startRes = await sdk.docAi.parse({
        file: [file],
        language,
        output_format: 'json',
        anchoring: true,
        auto_orient: true
      });

      const jobId = startRes?.job_id;
      if (!jobId) {
        throw new SarvamApiError('Sarvam Document AI did not return a job_id', {
          status: 502,
          code: 'DOCAI_NO_JOB'
        });
      }

      const deadlineMs = Date.now() + maxWaitMs;
      let statusRes = null;
      while (Date.now() < deadlineMs) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));
        statusRes = await sdk.docAi.getStatus(jobId);
        const st = statusRes?.status;
        if (st === 'completed' || st === 'partially_completed') break;
        if (st === 'failed' || st === 'rejected') {
          throw new SarvamApiError(
            statusRes?.error?.message || `Document AI job ${st}`,
            { status: 422, code: 'DOCAI_JOB_FAILED', details: statusRes?.error || null }
          );
        }
      }

      if (
        !statusRes ||
        (statusRes.status !== 'completed' && statusRes.status !== 'partially_completed')
      ) {
        throw new SarvamApiError(
          'Document AI timed out before finishing PDF extraction',
          { status: 504, code: 'DOCAI_TIMEOUT' }
        );
      }

      const results = await sdk.docAi.getResults(jobId, { format: 'json' });
      const doc = results?.documents?.[0];
      const pages = Array.isArray(doc?.pages) ? [...doc.pages] : [];
      pages.sort((a, b) => (a.page_num || 0) - (b.page_num || 0));

      const pageBlocks = [];
      for (const page of pages) {
        const blocks = Array.isArray(page.blocks) ? [...page.blocks] : [];
        blocks.sort((a, b) => (a.reading_order || 0) - (b.reading_order || 0));
        const pageLines = blocks
          .map((b) =>
            String(b.text || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          )
          .filter(Boolean);
        if (pageLines.length > 0) {
          pageBlocks.push(`[Page ${page.page_num || 1}]\n${pageLines.join('\n')}`);
        }
      }

      const rawText = pageBlocks.join('\n\n').trim();
      const pageCount = doc?.page_count || results?.usage?.pages_total || pages.length || 1;
      if (rawText.length < 15) {
        throw new SarvamApiError(
          'No readable text could be extracted from this PDF (it may be blank, encrypted, or unreadable even after OCR).',
          { status: 422, code: 'DOCAI_EMPTY_PDF' }
        );
      }

      return {
        job_id: jobId,
        status: statusRes.status,
        page_count: pageCount,
        raw_text: rawText,
        documents: results?.documents || []
      };
    } catch (err) {
      throw wrapSdkError(err, 'Sarvam Document AI PDF parsing failed');
    }
  }

  return {
    chatCompletions,
    speechToText,
    textToSpeech,
    identifyLanguage,
    translateText,
    transliterateText,
    parseDocument
  };
}
