import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

import { createDatabase } from './db/database.js';
import { requireAuth } from './middleware/auth.js';
import {
  ALLOWED_CHAT_MODELS,
  BULBUL_V3_SPEAKERS,
  createSarvamClient
} from './services/sarvamClient.js';
import { createAuthRouter } from './routes/auth.js';
import { createTasksRouter } from './routes/tasks.js';
import { createProductivityRouter } from './routes/productivity.js';
import { createAgentRouter } from './routes/agent.js';
import { createVoiceRouter } from './routes/voice.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

export function isSarvamConfigured() {
  const key = process.env.SARVAM_API_KEY;
  return Boolean(key && key !== 'your_sarvam_api_key_here' && key.trim().length > 10);
}

export function createApp({ dbPath, sarvamClient, sarvamRateLimit, authCreationRateLimit } = {}) {
  const resolvedDbPath =
    dbPath ||
    path.resolve(
      path.join(rootDir, 'server'),
      process.env.DATABASE_PATH || './data/procrastination.db'
    );
  const db = createDatabase(resolvedDbPath);
  const resolvedSarvam = sarvamClient || createSarvamClient();

  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false
    })
  );
  const allowedOrigins = [
    process.env.CLIENT_URL,
    process.env.RENDER_EXTERNAL_URL,
    'http://localhost:5173'
  ].filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false
  });

  const authCreationWindowMs =
    authCreationRateLimit?.windowMs ??
    (Number(process.env.AUTH_CREATION_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000);
  const authCreationMax =
    authCreationRateLimit?.max ?? (Number(process.env.AUTH_CREATION_RATE_LIMIT_MAX) || 10);

  const accountCreationLimiter =
    authCreationRateLimit === false
      ? (_req, _res, next) => next()
      : rateLimit({
          windowMs: authCreationWindowMs,
          max: authCreationMax,
          standardHeaders: true,
          legacyHeaders: false,
          handler: (_req, res) => {
            const retryAfterSec = Math.max(1, Math.ceil(authCreationWindowMs / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            return res.status(429).json({
              error: `Too many accounts or guest sessions created from your IP (max ${authCreationMax} per ${retryAfterSec}s). Please wait before creating another.`,
              code: 'ACCOUNT_RATE_LIMITED',
              retryAfterSeconds: retryAfterSec
            });
          }
        });

  const sarvamWindowMs =
    sarvamRateLimit?.windowMs ?? (Number(process.env.SARVAM_RATE_LIMIT_WINDOW_MS) || 60 * 1000);
  const sarvamUserMax =
    sarvamRateLimit?.max ?? (Number(process.env.SARVAM_RATE_LIMIT_MAX) || 25);
  const sarvamIpMax =
    sarvamRateLimit?.ipMax ??
    (Number(process.env.SARVAM_IP_RATE_LIMIT_MAX) || Math.max(sarvamUserMax, 35));

  const sarvamRateLimitHandler = (maxLimit) => (_req, res) => {
    const retryAfterSec = Math.max(1, Math.ceil(sarvamWindowMs / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    return res.status(429).json({
      error: `Rate limit exceeded to protect Sarvam AI credits (max ${maxLimit} requests per ${retryAfterSec}s). Please wait before retrying.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds: retryAfterSec
    });
  };

  // IP-based limit (honors trust proxy = 1 on Render) so rotating guest accounts cannot bypass credits protection
  const sarvamIpLimiter =
    sarvamRateLimit === false
      ? (_req, _res, next) => next()
      : rateLimit({
          windowMs: sarvamWindowMs,
          max: sarvamIpMax,
          standardHeaders: true,
          legacyHeaders: false,
          handler: sarvamRateLimitHandler(sarvamIpMax)
        });

  // Per-user limit in addition to IP limit
  const sarvamUserLimiter =
    sarvamRateLimit === false
      ? (_req, _res, next) => next()
      : rateLimit({
          windowMs: sarvamWindowMs,
          max: sarvamUserMax,
          standardHeaders: true,
          legacyHeaders: false,
          keyGenerator: (req) => req.user?.id || 'anonymous',
          validate: false,
          handler: sarvamRateLimitHandler(sarvamUserMax)
        });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'ProcrastiNATION',
      version: '1.0.0',
      sarvamConfigured: isSarvamConfigured(),
      models: {
        chat: process.env.SARVAM_CHAT_MODEL || 'sarvam-105b',
        stt: process.env.SARVAM_STT_MODEL || 'saaras:v4',
        tts: process.env.SARVAM_TTS_MODEL || 'bulbul:v3'
      },
      availableChatModels: ALLOWED_CHAT_MODELS,
      availableSpeakers: BULBUL_V3_SPEAKERS,
      timestamp: new Date().toISOString()
    });
  });

  app.use(['/api/auth/register', '/api/auth/guest'], accountCreationLimiter);
  app.use('/api/auth', authLimiter, createAuthRouter(db));

  const authGuard = requireAuth(db);
  const sarvamAgentPaths = [
    '/api/agent/plan',
    '/api/agent/plans/:id/approve',
    '/api/agent/artifacts/:id/translate',
    '/api/agent/tasks/:taskId/start-for-me',
    '/api/agent/stuck',
    '/api/agent/deadline-rescue',
    '/api/agent/documents/extract'
  ];
  app.use(sarvamAgentPaths, authGuard, sarvamIpLimiter, sarvamUserLimiter);
  app.use('/api/tasks', authGuard, createTasksRouter(db));
  app.use('/api/agent', authGuard, createAgentRouter(db, { sarvamClient: resolvedSarvam }));
  app.use(
    '/api/voice',
    authGuard,
    sarvamIpLimiter,
    sarvamUserLimiter,
    createVoiceRouter(db, { sarvamClient: resolvedSarvam })
  );
  app.use('/api', authGuard, createProductivityRouter(db));

  // Serve built React app in production
  const clientDist = path.join(rootDir, 'client', 'dist');
  if (isProd && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error'
    });
  });

  return { app, db };
}
