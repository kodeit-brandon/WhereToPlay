/**
 * 인증 API 테스트
 * POST /api/auth/register, POST /api/auth/login, GET /api/auth/me
 *
 * server.js 분리 2차(routes/auth.js)로 옮기기 전에 지금 동작을 고정해 둔다.
 * 샘플 사용자의 비밀번호는 모두 setup_db.js 의 개발용 더미 비밀번호(password123)다.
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

const register = (body) => request(app).post('/api/auth/register').send(body);
const login = (body) => request(app).post('/api/auth/login').send(body);
const me = (token) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

describe('POST /api/auth/register', () => {
  test('가입하면 201과 토큰·사용자 정보를 주고, 그 토큰으로 바로 로그인 상태가 된다', async () => {
    const res = await register({ email: 'new1@test.com', password: 'abcd1234', nickname: '새회원', phone: '010-9999-0000' });
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({
      email: 'new1@test.com',
      nickname: '새회원',
      phone: '010-9999-0000',
      is_admin: false,
    });
    expect(res.body.user).not.toHaveProperty('password_hash');

    const check = await me(res.body.token);
    expect(check.status).toBe(200);
    expect(check.body.user.id).toBe(res.body.user.id);
  });

  test('비밀번호는 평문이 아니라 bcrypt 해시로 저장된다', async () => {
    await register({ email: 'new2@test.com', password: 'abcd1234', nickname: '해시확인' });
    const row = await dbGet('SELECT password_hash FROM users WHERE email = ?', ['new2@test.com']);
    expect(row.password_hash).not.toBe('abcd1234');
    expect(row.password_hash.startsWith('$2')).toBe(true);
  });

  test('이메일은 앞뒤 공백을 지우고 소문자로 저장한다', async () => {
    const res = await register({ email: '  MixedCase@Test.COM ', password: 'abcd1234', nickname: '대소문자' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('mixedcase@test.com');
  });

  test('전화번호 없이도 가입할 수 있다 (phone = null)', async () => {
    const res = await register({ email: 'nophone@test.com', password: 'abcd1234', nickname: '번호없음' });
    expect(res.status).toBe(201);
    expect(res.body.user.phone).toBeNull();
  });

  test('본문으로 is_admin 을 보내도 관리자가 되지 않는다', async () => {
    const res = await register({ email: 'sneaky@test.com', password: 'abcd1234', nickname: '몰래', is_admin: 1 });
    expect(res.status).toBe(201);
    expect(res.body.user.is_admin).toBe(false);
    const row = await dbGet('SELECT is_admin FROM users WHERE email = ?', ['sneaky@test.com']);
    expect(row.is_admin).toBe(0);
  });

  test.each([
    ['이메일 형식이 아니면', { email: 'not-an-email', password: 'abcd1234', nickname: '닉' }],
    ['이메일이 없으면', { password: 'abcd1234', nickname: '닉' }],
    ['비밀번호가 8자 미만이면', { email: 'short@test.com', password: 'abc1234', nickname: '닉' }],
    ['닉네임이 없으면', { email: 'nonick@test.com', password: 'abcd1234' }],
    ['닉네임이 공백뿐이면', { email: 'blank@test.com', password: 'abcd1234', nickname: '   ' }],
    ['닉네임이 20자를 넘으면', { email: 'longnick@test.com', password: 'abcd1234', nickname: '가'.repeat(21) }],
  ])('%s 400이고 계정이 만들어지지 않는다', async (_label, body) => {
    const before = await dbGet('SELECT COUNT(*) AS n FROM users');
    const res = await register(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
    const after = await dbGet('SELECT COUNT(*) AS n FROM users');
    expect(after.n).toBe(before.n);
  });

  test('이미 가입된 이메일이면 409 (대소문자만 달라도 같은 이메일)', async () => {
    const res = await register({ email: 'MINSU@test.com', password: 'abcd1234', nickname: '가짜민수' });
    expect(res.status).toBe(409);
  });
});

describe('POST /api/auth/login', () => {
  test('맞는 이메일·비밀번호면 200과 토큰·사용자 정보', async () => {
    const res = await login({ email: 'minsu@test.com', password: SAMPLE_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: USERS.minsu, nickname: '민수', is_admin: false });
    expect(res.body.user).not.toHaveProperty('password_hash');

    const check = await me(res.body.token);
    expect(check.status).toBe(200);
    expect(check.body.user.id).toBe(USERS.minsu);
  });

  test('이메일 대소문자·앞뒤 공백은 무시한다', async () => {
    const res = await login({ email: '  MINSU@TEST.COM ', password: SAMPLE_PASSWORD });
    expect(res.status).toBe(200);
  });

  test('관리자 계정은 is_admin: true', async () => {
    const res = await login({ email: 'admin@test.com', password: SAMPLE_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.is_admin).toBe(true);
  });

  test('비밀번호가 틀린 경우와 없는 이메일은 같은 401 메시지 (가입 여부를 드러내지 않음)', async () => {
    const wrong = await login({ email: 'minsu@test.com', password: 'wrong-password' });
    const unknown = await login({ email: 'nobody@test.com', password: SAMPLE_PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toBe(unknown.body.error);
    expect(wrong.body).not.toHaveProperty('token');
  });

  test.each([
    ['이메일이 없으면', { password: SAMPLE_PASSWORD }],
    ['비밀번호가 없으면', { email: 'minsu@test.com' }],
    ['본문이 비어 있으면', {}],
  ])('%s 400', async (_label, body) => {
    const res = await login(body);
    expect(res.status).toBe(400);
  });

  test('bcrypt 해시가 아닌 비밀번호가 저장된 계정은 어떤 값으로도 로그인되지 않는다', async () => {
    await register({ email: 'plain@test.com', password: 'abcd1234', nickname: '평문' });
    await dbRun("UPDATE users SET password_hash = 'plain-text' WHERE email = ?", ['plain@test.com']);
    const res = await login({ email: 'plain@test.com', password: 'plain-text' });
    expect(res.status).toBe(401);
  });

  test('가입한 비밀번호로 다시 로그인할 수 있다', async () => {
    await register({ email: 'roundtrip@test.com', password: 'roundtrip1', nickname: '왕복' });
    const res = await login({ email: 'roundtrip@test.com', password: 'roundtrip1' });
    expect(res.status).toBe(200);
    expect(res.body.user.nickname).toBe('왕복');
  });
});

describe('GET /api/auth/me', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  test('잘못된 토큰이면 401', async () => {
    const res = await me('not-a-token');
    expect(res.status).toBe(401);
  });

  test('내 정보를 주고 비밀번호 해시는 내보내지 않는다', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', authHeader(USERS.jiyoung));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: USERS.jiyoung, email: 'jiyoung@test.com', nickname: '지영', bio: '풋살 3년차' });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  test('토큰은 유효하지만 계정이 지워졌으면 404', async () => {
    const created = await register({ email: 'gone@test.com', password: 'abcd1234', nickname: '탈퇴' });
    await dbRun('DELETE FROM users WHERE id = ?', [created.body.user.id]);
    const res = await me(created.body.token);
    expect(res.status).toBe(404);
  });
});

describe('/api/auth 라우터 연결', () => {
  test('없는 주소는 404', async () => {
    const res = await request(app).post('/api/auth/unknown').send({});
    expect(res.status).toBe(404);
  });
});
