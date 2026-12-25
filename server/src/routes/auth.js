import { Router } from 'express';
import crypto from 'node:crypto';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  SESSION_COOKIE_NAME,
  hashToken,
  setSessionCookie,
  verifyPassword
} from '../middleware/auth.js';
import { cleanString } from '../utils/validation.js';
import { logActivity } from '../db/database.js';

export function createAuthRouter(db) {
  const router = Router();
  const authGuard = requireAuth(db);

  router.post('/register', (req, res) => {
    const username = cleanString(req.body?.username, 40).toLowerCase();
    const displayName = cleanString(req.body?.display_name || username, 60);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      return res.status(400).json({
        error: 'Username must be 3-32 characters (letters, numbers, _, ., -)'
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        error: 'Password must be at least 6 characters'
      });
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(username);
    if (existing) {
      return res.status(409).json({ error: 'Username already exists' });
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, is_guest, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(userId, username, displayName, passwordHash, now);

    const { rawToken, expiresAt } = createSession(db, userId);
    setSessionCookie(res, rawToken, expiresAt);

    logActivity(db, {
      userId,
      actionType: 'ACCOUNT_CREATED',
      entityType: 'user',
      entityId: userId,
      title: `Created ProcrastiNATION account @${username}`
    });

    return res.status(201).json({
      user: {
        id: userId,
        username,
        display_name: displayName,
        is_guest: false,
        created_at: now
      }
    });
  });

  router.post('/login', (req, res) => {
    const username = cleanString(req.body?.username, 40).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(username);

    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const { rawToken, expiresAt } = createSession(db, user.id);
    setSessionCookie(res, rawToken, expiresAt);

    return res.json({
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        is_guest: user.is_guest === 1,
        created_at: user.created_at
      }
    });
  });

  router.post('/guest', (_req, res) => {
    const userId = crypto.randomUUID();
    const shortCode = userId.slice(0, 6);
    const username = `doer_${shortCode}`;
    const displayName = `Doer #${shortCode.toUpperCase()}`;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(crypto.randomBytes(16).toString('hex'));

    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, is_guest, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    ).run(userId, username, displayName, passwordHash, now);

    const { rawToken, expiresAt } = createSession(db, userId);
    setSessionCookie(res, rawToken, expiresAt);

    logActivity(db, {
      userId,
      actionType: 'WORKSPACE_STARTED',
      entityType: 'user',
      entityId: userId,
      title: 'Started a fresh ProcrastiNATION session'
    });

    return res.status(201).json({
      user: {
        id: userId,
        username,
        display_name: displayName,
        is_guest: true,
        created_at: now
      }
    });
  });

  router.post('/logout', (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  router.get('/me', authGuard, (req, res) => {
    return res.json({ user: req.user });
  });

  return router;
}
