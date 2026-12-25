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

export function createApp({ dbPath, sarvamClient } = {}) {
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
  app.use(
    cors({
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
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

  const aiLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false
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

  app.use('/api/auth', authLimiter, createAuthRouter(db));

  const authGuard = requireAuth(db);
  app.use('/api/tasks', authGuard, createTasksRouter(db));
  app.use('/api/agent', authGuard, aiLimiter, createAgentRouter(db, { sarvamClient: resolvedSarvam }));
  app.use('/api/voice', authGuard, aiLimiter, createVoiceRouter(db, { sarvamClient: resolvedSarvam }));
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
