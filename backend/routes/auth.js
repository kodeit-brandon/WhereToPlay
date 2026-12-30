/**
 * 인증 API — /api/auth/*
 *
 * server.js 에서 분리했다(동작은 그대로).
 *
 * 사용 예)
 *   app.use('/api/auth', createAuthRouter({ dbGet, dbRun, signToken }));
 *
 * deps
 *   dbGet, dbRun : db.js 의 헬퍼
 *   signToken    : lib/users.js 의 createSignToken(JWT_SECRET, JWT_EXPIRES_IN) 결과
 */
const express = require('express');
const { isConstraintError } = require('../db');
const bcrypt = require('bcrypt');
const authMiddleware = require('../middleware/authMiddleware');
const { EMAIL_RE, BCRYPT_ROUNDS, publicUser } = require('../lib/users');

function createAuthRouter({ dbGet, dbRun, signToken }) {
  const authRouter = express.Router();

  /**
   * POST /api/auth/register
   * Body: { email, password, nickname, phone? }
   * 201 → { token, user }
   */
  authRouter.post('/register', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const nickname = String(req.body?.nickname || '').trim();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: '올바른 이메일 형식이 아닙니다.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: '비밀번호는 8자 이상이어야 합니다.' });
    }
    if (!nickname || nickname.length > 20) {
      return res.status(400).json({ error: '닉네임은 1~20자로 입력해 주세요.' });
    }

    const exists = await dbGet('SELECT id FROM users WHERE email = ?', [email]);
    if (exists) {
      return res.status(409).json({ error: '이미 가입된 이메일입니다.' });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    try {
      const { lastID } = await dbRun(
        'INSERT INTO users (email, password_hash, nickname, phone) VALUES (?, ?, ?, ?)',
        [email, passwordHash, nickname, phone]
      );
      const user = await dbGet('SELECT * FROM users WHERE id = ?', [lastID]);
      return res.status(201).json({ token: signToken(user), user: publicUser(user) });
    } catch (err) {
      // 동시에 같은 이메일로 가입한 경우 UNIQUE 제약 위반
      if (isConstraintError(err)) {
        return res.status(409).json({ error: '이미 가입된 이메일입니다.' });
      }
      throw err;
    }
  });

  /**
   * POST /api/auth/login
   * Body: { email, password }
   * 200 → { token, user }
   */
  authRouter.post('/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: '이메일과 비밀번호를 입력해 주세요.' });
    }

    const user = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
    // bcrypt 해시가 아닌 값(더미 데이터 등)은 비교하지 않고 실패 처리
    const ok = user && user.password_hash.startsWith('$2') && (await bcrypt.compare(password, user.password_hash));
    if (!ok) {
      // 이메일 존재 여부를 노출하지 않도록 같은 메시지 사용
      return res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
    }

    return res.json({ token: signToken(user), user: publicUser(user) });
  });

  /**
   * GET /api/auth/me  (인증 필요)
   * authMiddleware 사용 예시 겸 현재 로그인한 사용자 정보 조회
   */
  authRouter.get('/me', authMiddleware, async (req, res) => {
    const user = await dbGet('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!user) {
      return res.status(404).json({ error: '사용자를 찾을 수 없습니다.' });
    }
    return res.json({ user: publicUser(user) });
  });

  return authRouter;
}

module.exports = createAuthRouter;
