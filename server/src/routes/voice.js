import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { cleanString } from '../utils/validation.js';
import { buildDailySummary } from './productivity.js';
import { logActivity } from '../db/database.js';
import { processVoiceCommand, normalizeVoiceLanguageCode } from '../services/voiceCommand.js';

const NUDGE_LANGUAGE_MAP = {
  english: {
    code: 'en-IN',
    instruction: 'Write in crisp, energetic Indian English (1-2 short sentences).'
  },
  hindi: {
    code: 'hi-IN',
    instruction: 'Write in natural, encouraging Hindi using Devanagari script (1-2 short sentences).'
  },
  marathi: {
    code: 'mr-IN',
    instruction: 'Write in natural, energetic Marathi using Devanagari script (1-2 short sentences). Light English task words like "task" or "focus" in Latin script are fine.'
  },
  hinglish: {
    code: 'hi-IN',
    instruction: 'Write in natural code-mixed Hinglish (write Hindi words in Devanagari script and English words like "focus", "start", "task", "minutes" in Latin script, 1-2 punchy sentences).'
  }
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10 MB
  }
});

function extractTaskKeyterms(db, userId) {
  const activeTasks = db
    .prepare(`SELECT title FROM tasks WHERE user_id = ? AND status != 'done' LIMIT 15`)
    .all(userId);
  return Array.from(
    new Set(
      activeTasks
        .flatMap((t) => String(t.title || '').split(/\s+/))
        .map((w) => w.replace(/[^a-zA-Z0-9-]/g, ''))
        .filter((w) => w.length >= 4 && w.length <= 40)
    )
  ).slice(0, 25);
}

export function createVoiceRouter(db, { sarvamClient }) {
  const router = Router();

  router.post('/transcribe', upload.single('audio'), async (req, res, next) => {
    try {
      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        return res.status(400).json({ error: 'Audio file is required' });
      }

      const rawLang = cleanString(req.body?.language_code || 'unknown', 20) || 'unknown';
      const isHinglish = rawLang === 'hinglish';
      const languageCode = isHinglish ? 'hi-IN' : rawLang;
      const mode = isHinglish
        ? 'codemix'
        : cleanString(req.body?.mode || 'transcribe', 20) || 'transcribe';

      const keyterms = extractTaskKeyterms(db, req.user.id);

      const result = await sarvamClient.speechToText({
        audioBuffer: req.file.buffer,
        mimeType: req.file.mimetype || 'audio/webm',
        filename: req.file.originalname || 'voice.webm',
        languageCode,
        mode,
        keyterms
      });

      logActivity(db, {
        userId: req.user.id,
        actionType: 'VOICE_TRANSCRIBED',
        entityType: 'voice',
        title: 'Transcribed voice instruction via Sarvam Saaras',
        details: {
          language_code: result.language_code || languageCode,
          request_id: result.request_id || null
        }
      });

      return res.json({
        transcript: result.transcript || '',
        language_code: result.language_code || languageCode,
        language_probability: result.language_probability ?? null,
        request_id: result.request_id || null
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/speak', async (req, res, next) => {
    try {
      const text = cleanString(req.body?.text, 2400);
      if (!text) {
        return res.status(400).json({ error: 'Text is required for speech output' });
      }

      let languageCode = cleanString(req.body?.language_code || 'auto', 20) || 'auto';
      if ((languageCode === 'auto' || languageCode === 'unknown') && sarvamClient.identifyLanguage) {
        const detected = await sarvamClient.identifyLanguage({ input: text }).catch(() => null);
        const supportedBulbul = new Set([
          'en-IN', 'hi-IN', 'bn-IN', 'ta-IN', 'te-IN',
          'kn-IN', 'ml-IN', 'mr-IN', 'gu-IN', 'pa-IN', 'od-IN'
        ]);
        languageCode = supportedBulbul.has(detected?.language_code)
          ? detected.language_code
          : 'en-IN';
      } else if (languageCode === 'auto' || languageCode === 'unknown') {
        languageCode = 'en-IN';
      }

      const speaker = cleanString(req.body?.speaker || '', 40) || undefined;
      const pace = Number(req.body?.pace);

      const result = await sarvamClient.textToSpeech({
        text,
        languageCode,
        ...(speaker ? { speaker } : {}),
        pace: Number.isFinite(pace) && pace >= 0.5 && pace <= 2.0 ? pace : 1.0
      });

      const audioBase64 = Array.isArray(result?.audios) ? result.audios.join('') : '';
      if (!audioBase64) {
        return res.status(502).json({ error: 'Sarvam Bulbul returned no audio data' });
      }

      return res.json({
        request_id: result.request_id || null,
        language_code: languageCode,
        audioBase64,
        mimeType: 'audio/wav'
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/daily-brief', async (req, res, next) => {
    try {
      const summary = buildDailySummary(db, req.user.id);
      const languageCode = cleanString(req.body?.language_code || 'en-IN', 20) || 'en-IN';

      const result = await sarvamClient.textToSpeech({
        text: summary.spokenSummary,
        languageCode
      });

      const audioBase64 = Array.isArray(result?.audios) ? result.audios.join('') : '';
      if (!audioBase64) {
        return res.status(502).json({ error: 'Sarvam Bulbul returned no audio data' });
      }

      return res.json({
        summary,
        request_id: result.request_id || null,
        audioBase64,
        mimeType: 'audio/wav'
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/nudge', async (req, res, next) => {
    try {
      const rawLang = cleanString(req.body?.language || 'english', 20).toLowerCase();
      const langSpec = NUDGE_LANGUAGE_MAP[rawLang] || NUDGE_LANGUAGE_MAP.english;
      const reason = cleanString(req.body?.reason || 'idle', 40) || 'idle';
      const taskId = req.body?.task_id || null;

      let task = taskId
        ? db
            .prepare('SELECT id, title, priority, due_at FROM tasks WHERE id = ? AND user_id = ?')
            .get(taskId, req.user.id)
        : null;

      if (!task) {
        task = db
          .prepare(
            `SELECT id, title, priority, due_at FROM tasks
             WHERE user_id = ? AND status != 'done'
             ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END ASC, created_at DESC
             LIMIT 1`
          )
          .get(req.user.id);
      }

      const llmRes = await sarvamClient.chatCompletions({
        messages: [
          {
            role: 'system',
            content: `You are ProcrastiNATION's live voice coach ("Stop scrolling. Start doing.").
${langSpec.instruction}
Deliver a punchy, friendly, non-preachy anti-procrastination voice nudge (under 220 characters) urging the user to do just 2 minutes right now. Return plain text only (no quotes, no markdown).`
          },
          {
            role: 'user',
            content: JSON.stringify({
              reason,
              top_task: task ? { title: task.title, priority: task.priority, due_at: task.due_at } : null
            })
          }
        ],
        temperature: 0.65,
        max_tokens: 180,
        sessionAffinity: req.user.id
      });

      const nudgeText =
        cleanString(llmRes?.choices?.[0]?.message?.content || '', 300) ||
        'Stop scrolling and lock in for just two minutes on your top task right now.';

      const speaker = cleanString(req.body?.speaker || '', 40) || undefined;
      const pace = Number(req.body?.pace);
      const ttsRes = await sarvamClient.textToSpeech({
        text: nudgeText,
        languageCode: langSpec.code,
        ...(speaker ? { speaker } : {}),
        pace: Number.isFinite(pace) && pace >= 0.5 && pace <= 2.0 ? pace : 1.0
      });

      const audioBase64 = Array.isArray(ttsRes?.audios) ? ttsRes.audios.join('') : '';
      if (!audioBase64) {
        return res.status(502).json({ error: 'Sarvam Bulbul returned no audio data' });
      }

      logActivity(db, {
        userId: req.user.id,
        actionType: 'VOICE_NUDGE',
        entityType: 'voice',
        entityId: task?.id || null,
        title: `Voice nudge (${rawLang}): "${nudgeText.slice(0, 60)}"`
      });

      return res.json({
        text: nudgeText,
        language: NUDGE_LANGUAGE_MAP[rawLang] ? rawLang : 'english',
        language_code: langSpec.code,
        request_id: ttsRes.request_id || null,
        audioBase64,
        mimeType: 'audio/wav'
      });
    } catch (err) {
      return next(err);
    }
  });

  // Phase 3: Unified Voice Command endpoint (Saaras STT or text fallback -> LLM intent/tool router -> Bulbul TTS)
  router.post('/command', upload.single('audio'), async (req, res, next) => {
    try {
      const rawLang = cleanString(req.body?.language_code || 'unknown', 20) || 'unknown';
      const isHinglish = rawLang === 'hinglish';
      const sttLanguageCode = isHinglish ? 'hi-IN' : rawLang;
      const sttMode = isHinglish
        ? 'codemix'
        : cleanString(req.body?.mode || 'transcribe', 20) || 'transcribe';
      const clarifyTaskId = cleanString(req.body?.clarify_task_id || '', 80) || null;
      const contextTaskId = clarifyTaskId || cleanString(req.body?.context_task_id || '', 80) || null;
      const speaker = cleanString(req.body?.speaker || '', 40) || undefined;
      const textFallback = cleanString(req.body?.text_command || '', 1000);

      let transcript = '';
      let detectedLanguage = rawLang;
      let inputMode = 'text';

      if (req.file) {
        inputMode = 'audio';
        if (!req.file.buffer || req.file.buffer.length < 100) {
          return res.json({
            status: 'silence',
            input_mode: 'audio',
            transcript: '',
            language_code: normalizeVoiceLanguageCode(rawLang, ''),
            spoken_reply: 'No speech detected in that clip. Hold Push-to-Talk firmly or use the text command fallback.',
            audioBase64: null,
            mimeType: 'audio/wav'
          });
        }

        const keyterms = extractTaskKeyterms(db, req.user.id);
        const sttResult = await sarvamClient.speechToText({
          audioBuffer: req.file.buffer,
          mimeType: req.file.mimetype || 'audio/webm',
          filename: req.file.originalname || 'voice.webm',
          languageCode: sttLanguageCode,
          mode: sttMode,
          keyterms
        });

        transcript = cleanString(sttResult?.transcript || '', 1000);
        if (sttResult?.language_code) {
          detectedLanguage = sttResult.language_code;
        }

        if (!transcript) {
          return res.json({
            status: 'silence',
            input_mode: 'audio',
            transcript: '',
            language_code: normalizeVoiceLanguageCode(detectedLanguage, ''),
            spoken_reply: 'Silence detected — Saaras heard no clear words. Try speaking closer or type your command below.',
            audioBase64: null,
            mimeType: 'audio/wav'
          });
        }
      } else if (textFallback) {
        transcript = textFallback;
      } else {
        return res.status(400).json({ error: 'Provide either an audio recording or text_command.' });
      }

      const commandResult = await processVoiceCommand({
        db,
        sarvamClient,
        userId: req.user.id,
        transcript,
        languageHint: detectedLanguage !== 'unknown' ? detectedLanguage : rawLang,
        contextTaskId,
        isExplicitClarification: Boolean(clarifyTaskId)
      });

      const now = new Date().toISOString();
      let savedPlan = null;

      // Save user command + agent confirmation plan when mutation requires user approval
      if (commandResult.requires_confirmation && Array.isArray(commandResult.proposed_actions)) {
        const planId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO agent_plans (id, user_id, user_prompt, summary, structured_tasks_json, suggested_schedule_json, proposed_actions_json, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, '[]', ?, ?, 'pending_approval', ?, ?)`
        ).run(
          planId,
          req.user.id,
          transcript,
          commandResult.plan_summary || `Voice Command: ${commandResult.intent}`,
          JSON.stringify(commandResult.rescue?.schedule || []),
          JSON.stringify(commandResult.proposed_actions),
          now,
          now
        );

        const rawPlan = db.prepare('SELECT * FROM agent_plans WHERE id = ?').get(planId);
        savedPlan = {
          id: rawPlan.id,
          user_prompt: rawPlan.user_prompt,
          summary: rawPlan.summary,
          tasks: [],
          suggested_schedule: JSON.parse(rawPlan.suggested_schedule_json || '[]'),
          proposed_actions: JSON.parse(rawPlan.proposed_actions_json || '[]'),
          status: rawPlan.status,
          created_at: rawPlan.created_at,
          updated_at: rawPlan.updated_at
        };

        db.prepare(
          `INSERT INTO agent_messages (id, user_id, role, content, plan_id, created_at)
           VALUES (?, ?, 'user', ?, NULL, ?)`
        ).run(crypto.randomUUID(), req.user.id, `[Voice] ${transcript}`, now);

        db.prepare(
          `INSERT INTO agent_messages (id, user_id, role, content, plan_id, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?)`
        ).run(crypto.randomUUID(), req.user.id, commandResult.spoken_reply, planId, now);
      }

      // Synthesize Bulbul spoken reply (surface tts_warning cleanly if TTS transiently fails)
      let audioBase64 = null;
      let ttsWarning = null;
      const ttsLang = commandResult.language_code || 'en-IN';
      if (commandResult.spoken_reply) {
        try {
          const ttsRes = await sarvamClient.textToSpeech({
            text: commandResult.spoken_reply,
            languageCode: ttsLang,
            ...(speaker ? { speaker } : {})
          });
          audioBase64 = Array.isArray(ttsRes?.audios) ? ttsRes.audios.join('') : null;
          if (!audioBase64) {
            ttsWarning = 'Sarvam Bulbul returned empty audio data.';
          }
        } catch (ttsErr) {
          ttsWarning = ttsErr.message || 'Voice synthesis failed; showing text response.';
        }
      }

      logActivity(db, {
        userId: req.user.id,
        actionType: 'VOICE_COMMAND',
        entityType: 'voice',
        entityId: savedPlan?.id || commandResult.target_task?.id || null,
        title: `Voice (${inputMode}): "${transcript.slice(0, 60)}" → ${commandResult.intent} (${commandResult.status})`,
        details: {
          intent: commandResult.intent,
          status: commandResult.status,
          language_code: ttsLang,
          requires_confirmation: Boolean(commandResult.requires_confirmation)
        }
      });

      const messages = savedPlan
        ? db
            .prepare('SELECT * FROM agent_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 60')
            .all(req.user.id)
            .map((m) => ({
              ...m,
              tool_results: m.tool_results_json ? JSON.parse(m.tool_results_json) : null
            }))
        : null;

      return res.json({
        ...commandResult,
        input_mode: inputMode,
        audioBase64,
        mimeType: 'audio/wav',
        ...(ttsWarning ? { tts_warning: ttsWarning } : {}),
        ...(savedPlan ? { plan: savedPlan } : {}),
        ...(messages ? { messages } : {})
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
