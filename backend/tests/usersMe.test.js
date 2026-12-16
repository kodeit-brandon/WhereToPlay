/**
 * 내 정보 API 테스트
 * PUT /api/users/me (프로필 수정), PUT /api/users/me/password (비밀번호 변경)
 *
 * server.js 분리 2차(routes/users.js)로 옮기기 전에 지금 동작을 고정해 둔다.
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let dbGet;
let dbRun;
let close;

const SAMPLE_PASSWORD = 'password123';

beforeAll(() => {
  ({ app, dbGet, dbRun, close } = loadTestServer());
});

afterAll(() => close());

const updateProfile = (userId, body) =>
  request(app).put('/api/users/me').set('Authorization', authHeader(userId)).send(body);
const changePassword = (userId, body) =>
  request(app).put('/api/users/me/password').set('Authorization', authHeader(userId)).send(body);
const login = (email, password) => request(app).post('/api/auth/login').send({ email, password });

const profile = (userId) => dbGet('SELECT nickname, bio FROM users WHERE id = ?', [userId]);

describe('PUT /api/users/me', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await request(app).put('/api/users/me').send({ nickname: '누구' });
    expect(res.status).toBe(401);
  });

  test('닉네임과 소개를 바꾸면 저장되고, 새 닉네임이 담긴 토큰을 함께 준다', async () => {
    const res = await updateProfile(USERS.minsu, { nickname: '민수짱', bio: '평일 저녁도 가능' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: USERS.minsu, nickname: '민수짱', bio: '평일 저녁도 가능' });
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(await profile(USERS.minsu)).toEqual({ nickname: '민수짱', bio: '평일 저녁도 가능' });

    const check = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(check.status).toBe(200);
    expect(check.body.user.nickname).toBe('민수짱');
  });

  test('닉네임만 보내면 소개는 그대로 둔다', async () => {
    const res = await updateProfile(USERS.jiyoung, { nickname: '지영2' });
    expect(res.status).toBe(200);
    expect(await profile(USERS.jiyoung)).toEqual({ nickname: '지영2', bio: '풋살 3년차' });
  });

  test('소개만 보내면 닉네임은 그대로 둔다', async () => {
    const res = await updateProfile(USERS.hyunwoo, { bio: '테니스 2년차' });
    expect(res.status).toBe(200);
    expect(await profile(USERS.hyunwoo)).toEqual({ nickname: '현우', bio: '테니스 2년차' });
  });

  test.each([
    ['빈 문자열', ''],
    ['null', null],
  ])('소개를 %s로 보내면 소개를 지운다 (null 로 저장)', async (_label, bio) => {
    await updateProfile(USERS.seoyeon, { bio: '임시 소개' });
    const res = await updateProfile(USERS.seoyeon, { bio });
    expect(res.status).toBe(200);
    expect((await profile(USERS.seoyeon)).bio).toBeNull();
  });

  test('닉네임의 연속 공백은 하나로, 앞뒤 공백은 지운다', async () => {
    const res = await updateProfile(USERS.donghyun, { nickname: '  농구   동현  ' });
    expect(res.status).toBe(200);
    expect(res.body.user.nickname).toBe('농구 동현');
  });

  test.each([
    ['수정할 내용이 없으면', {}],
    ['닉네임이 공백뿐이면', { nickname: '    ' }],
    ['닉네임이 20자를 넘으면', { nickname: '가'.repeat(21) }],
    ['소개가 100자를 넘으면', { bio: '가'.repeat(101) }],
  ])('%s 400이고 바뀌지 않는다', async (_label, body) => {
    const before = await profile(USERS.yuna);
    const res = await updateProfile(USERS.yuna, body);
    expect(res.status).toBe(400);
    expect(await profile(USERS.yuna)).toEqual(before);
  });

  test('닉네임 20자, 소개 100자까지는 저장된다', async () => {
    const res = await updateProfile(USERS.yuna, { nickname: '가'.repeat(20), bio: '나'.repeat(100) });
    expect(res.status).toBe(200);
  });

  test('본문으로 is_admin·email 을 보내도 바뀌지 않는다', async () => {
    const res = await updateProfile(USERS.donghyun, { nickname: '동현', is_admin: 1, email: 'hacked@test.com' });
    expect(res.status).toBe(200);
    const row = await dbGet('SELECT email, is_admin FROM users WHERE id = ?', [USERS.donghyun]);
    expect(row).toEqual({ email: 'donghyun@test.com', is_admin: 0 });
  });

  test('토큰은 유효하지만 계정이 지워졌으면 401', async () => {
    const created = await request(app)
      .post('/api/auth/register')
      .send({ email: 'gone-profile@test.com', password: 'abcd1234', nickname: '지움' });
    await dbRun('DELETE FROM users WHERE id = ?', [created.body.user.id]);
    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ nickname: '유령' });
    expect(res.status).toBe(401);
  });
});

describe('PUT /api/users/me/password', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await request(app)
      .put('/api/users/me/password')
      .send({ current_password: SAMPLE_PASSWORD, new_password: 'newpass123' });
    expect(res.status).toBe(401);
  });

  test('현재 비밀번호가 맞으면 바뀌고, 새 비밀번호로만 로그인된다', async () => {
    const res = await changePassword(USERS.minsu, { current_password: SAMPLE_PASSWORD, new_password: 'newpass123' });
    expect(res.status).toBe(200);
    expect((await login('minsu@test.com', 'newpass123')).status).toBe(200);
    expect((await login('minsu@test.com', SAMPLE_PASSWORD)).status).toBe(401);
  });

  test('현재 비밀번호가 틀리면 400 (field: current_password)이고 바뀌지 않는다', async () => {
    const res = await changePassword(USERS.jiyoung, { current_password: 'wrong-pass', new_password: 'newpass123' });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe('current_password');
    expect((await login('jiyoung@test.com', SAMPLE_PASSWORD)).status).toBe(200);
  });

  test('새 비밀번호가 지금과 같으면 400 (field: new_password)', async () => {
    const res = await changePassword(USERS.hyunwoo, { current_password: SAMPLE_PASSWORD, new_password: SAMPLE_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe('new_password');
  });

  test.each([
    ['현재 비밀번호가 없으면', { new_password: 'newpass123' }],
    ['새 비밀번호가 없으면', { current_password: SAMPLE_PASSWORD }],
    ['새 비밀번호가 8자 미만이면', { current_password: SAMPLE_PASSWORD, new_password: 'short12' }],
    ['새 비밀번호가 72자를 넘으면', { current_password: SAMPLE_PASSWORD, new_password: 'a'.repeat(73) }],
  ])('%s 400이고 바뀌지 않는다', async (_label, body) => {
    const res = await changePassword(USERS.seoyeon, body);
    expect(res.status).toBe(400);
    expect((await login('seoyeon@test.com', SAMPLE_PASSWORD)).status).toBe(200);
  });

  test('새 비밀번호도 bcrypt 해시로 저장된다', async () => {
    await changePassword(USERS.donghyun, { current_password: SAMPLE_PASSWORD, new_password: 'hashcheck1' });
    const row = await dbGet('SELECT password_hash FROM users WHERE id = ?', [USERS.donghyun]);
    expect(row.password_hash).not.toBe('hashcheck1');
    expect(row.password_hash.startsWith('$2')).toBe(true);
  });

  test('토큰은 유효하지만 계정이 지워졌으면 401', async () => {
    const created = await request(app)
      .post('/api/auth/register')
      .send({ email: 'gone-pass@test.com', password: 'abcd1234', nickname: '지움2' });
    await dbRun('DELETE FROM users WHERE id = ?', [created.body.user.id]);
    const res = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ current_password: 'abcd1234', new_password: 'newpass123' });
    expect(res.status).toBe(401);
  });
});

describe('/api/users 라우터 연결 (routes/users.js 와 server.js 에 남은 라우트가 함께 동작)', () => {
  test('routes/schedules.js 로 옮긴 GET /api/users/me/schedules 도 그대로 동작한다', async () => {
    const res = await request(app).get('/api/users/me/schedules').set('Authorization', authHeader(USERS.yuna));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.schedules)).toBe(true);
  });

  test('GET /api/users/me/schedules 도 로그인하지 않으면 401', async () => {
    const res = await request(app).get('/api/users/me/schedules');
    expect(res.status).toBe(401);
  });

  test('없는 주소는 401이 아니라 404 (라우터가 다른 주소까지 막지 않음)', async () => {
    const res = await request(app).get('/api/users/unknown');
    expect(res.status).toBe(404);
  });
});
