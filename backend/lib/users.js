/**
 * 계정 공용 함수 — 인증(routes/auth.js)과 내 정보(routes/users.js)가 함께 쓴다.
 *
 * server.js 에서 분리했다(동작은 그대로).
 *
 * 사용 예)
 *   const { createSignToken, publicUser } = require('./lib/users');
 *   const signToken = createSignToken(JWT_SECRET, JWT_EXPIRES_IN);
 */
const jwt = require('jsonwebtoken');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;

/** 로그인 토큰 발급 함수를 만든다. 토큰에는 userId·email·nickname 을 담는다. */
const createSignToken = (secret, expiresIn) => (user) =>
  jwt.sign({ userId: user.id, email: user.email, nickname: user.nickname }, secret, { expiresIn });

/** 응답으로 내보내도 되는 사용자 정보 (비밀번호 해시 제외) */
const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  nickname: u.nickname,
  phone: u.phone,
  profile_image: u.profile_image,
  bio: u.bio,
  is_admin: u.is_admin === 1,
  created_at: u.created_at,
});

module.exports = { EMAIL_RE, BCRYPT_ROUNDS, createSignToken, publicUser };
