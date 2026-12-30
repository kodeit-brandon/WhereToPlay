/**
 * 내 정보 API — /api/users/me (프로필 수정), /api/users/me/password (비밀번호 변경)
 *
 * server.js 에서 분리했다(동작은 그대로).
 * GET /api/users/me/schedules 는 일정 쪽 함수에 기대므로 아직 server.js 에 있다(일정 분리 때 함께 옮긴다).
 * 그래서 이 라우터는 라우트마다 authMiddleware 를 붙인다 — router.use 로 걸면 server.js 에 남은 라우트나
 * 없는 주소까지 먼저 401 로 막아 버린다.
 *
 * 사용 예)
 *   app.use('/api/users', createUsersRouter({ dbGet, dbRun, signToken }));
 *
 * deps
 *   dbGet, dbRun : db.js 의 헬퍼
 *   signToken    : lib/users.js 의 createSignToken(JWT_SECRET, JWT_EXPIRES_IN) 결과
 */
const express = require('express');
const bcrypt = require('bcrypt');
const authMiddleware = require('../middleware/authMiddleware');
const { BCRYPT_ROUNDS, publicUser } = require('../lib/users');

function createUsersRouter({ dbGet, dbRun, signToken }) {
  const usersRouter = express.Router();

  const NICKNAME_MAX = 20;
  const BIO_MAX = 100;

  /**
   * PUT /api/users/me  (인증 필요)
   * Body: { nickname?, bio? }  — bio 를 빈 문자열/null 로 보내면 소개를 지운다
   * 닉네임이 바뀌면 토큰에 담긴 닉네임도 맞추기 위해 새 토큰을 함께 준다.
   * 200 → { message, user, token }
   */
  usersRouter.put('/me', authMiddleware, async (req, res) => {
    const me = await dbGet('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!me) return res.status(401).json({ error: '유효하지 않은 사용자입니다. 다시 로그인해 주세요.' });

    const b = req.body || {};
    const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
    if (!has('nickname') && !has('bio')) return res.status(400).json({ error: '수정할 내용이 없습니다.' });

    // 연속 공백은 하나로, 앞뒤 공백 제거
    const nickname = has('nickname') ? String(b.nickname ?? '').replace(/\s+/g, ' ').trim() : me.nickname;
    const bio = has('bio') ? (b.bio == null ? '' : String(b.bio).trim()) : me.bio || '';

    if (!nickname) return res.status(400).json({ error: '닉네임을 입력해 주세요. 공백만으로는 만들 수 없어요.' });
    if (nickname.length > NICKNAME_MAX) return res.status(400).json({ error: `닉네임은 ${NICKNAME_MAX}자 이내로 입력해 주세요.` });
    if (bio.length > BIO_MAX) return res.status(400).json({ error: `한 줄 소개는 ${BIO_MAX}자 이내로 입력해 주세요.` });

    await dbRun('UPDATE users SET nickname = ?, bio = ? WHERE id = ?', [nickname, bio || null, me.id]);
    const user = await dbGet('SELECT * FROM users WHERE id = ?', [me.id]);
    return res.json({ message: '프로필을 저장했습니다.', user: publicUser(user), token: signToken(user) });
  });

  /**
   * PUT /api/users/me/password  (인증 필요)
   * Body: { current_password, new_password }
   * 현재 비밀번호가 틀리면 400 (401은 '로그인 만료'로 쓰이므로 구분)
   */
  usersRouter.put('/me/password', authMiddleware, async (req, res) => {
    const current = String(req.body?.current_password ?? '');
    const next = String(req.body?.new_password ?? '');
    if (!current || !next) return res.status(400).json({ error: '현재 비밀번호와 새 비밀번호를 입력해 주세요.' });
    if (next.length < 8) return res.status(400).json({ error: '새 비밀번호는 8자 이상이어야 합니다.' });
    if (next.length > 72) return res.status(400).json({ error: '새 비밀번호는 72자 이하로 입력해 주세요.' }); // bcrypt 한계

    const me = await dbGet('SELECT id, password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!me) return res.status(401).json({ error: '유효하지 않은 사용자입니다. 다시 로그인해 주세요.' });

    const ok = me.password_hash.startsWith('$2') && (await bcrypt.compare(current, me.password_hash));
    if (!ok) return res.status(400).json({ error: '현재 비밀번호가 올바르지 않습니다.', field: 'current_password' });
    if (await bcrypt.compare(next, me.password_hash)) {
      return res.status(400).json({ error: '새 비밀번호가 현재 비밀번호와 같아요.', field: 'new_password' });
    }

    await dbRun('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(next, BCRYPT_ROUNDS), me.id]);
    return res.json({ message: '비밀번호를 변경했습니다.' });
  });

  return usersRouter;
}

module.exports = createUsersRouter;
