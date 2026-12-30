/**
 * 관리자 API 접근 권한 테스트 — /api/admin/* 13개 전부
 *
 * 모든 관리자 API는 authMiddleware + adminMiddleware 를 거친다.
 *   - 토큰 없음·잘못된 토큰·삭제된 계정 → 401
 *   - is_admin 이 아닌 사용자(동호회 회장·부회장 포함) → 403
 *   - 관리자 → 통과 (권한 검사 다음 단계의 응답: 200·400·404 등)
 *   - 관리자 권한을 해제하면 이미 발급된 토큰으로도 바로 403
 *
 * 권한 없는 요청은 실제로 존재하는 ID로 보낸다. 권한 검사가 빠지면 데이터가 바뀌므로
 * 마지막에 DB가 그대로인지도 확인한다. 관리자의 통과 확인은 없는 ID(9999)나
 * 잘못된 입력으로 보내 샘플 데이터를 바꾸지 않는다.
 */
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let dbGet;
let dbRun;
let close;

beforeAll(() => {
  ({ app, dbGet, dbRun, close } = loadTestServer());
});

afterAll(() => close());

/**
 * [이름, 메서드, 권한 없는 사람이 보낼 요청(실제 ID), 관리자가 보낼 요청(데이터를 바꾸지 않음), 관리자 기대 상태]
 * 4번 장소(반포 한강 농구장)는 동호회 4번이 쓰고, 4번 종목(농구)은 그 장소가 쓴다.
 */
const ENDPOINTS = [
  ['통계', 'get', ['/api/admin/stats'], ['/api/admin/stats'], 200],
  ['장소 목록', 'get', ['/api/admin/venues'], ['/api/admin/venues?status=pending'], 200],
  ['장소 상세', 'get', ['/api/admin/venues/1'], ['/api/admin/venues/1'], 200],
  ['장소 수정·승인·반려', 'put', ['/api/admin/venues/1', { status: 'rejected' }], ['/api/admin/venues/9999', { status: 'approved' }], 404],
  ['장소 삭제', 'delete', ['/api/admin/venues/4?force=true'], ['/api/admin/venues/9999'], 404],
  ['동호회 목록', 'get', ['/api/admin/clubs'], ['/api/admin/clubs'], 200],
  ['동호회 삭제', 'delete', ['/api/admin/clubs/3'], ['/api/admin/clubs/9999'], 404],
  ['회원 목록', 'get', ['/api/admin/users'], ['/api/admin/users'], 200],
  ['관리자 권한 부여·해제', 'put', ['/api/admin/users/1/admin', { is_admin: true }], ['/api/admin/users/9999/admin', { is_admin: true }], 404],
  ['종목 목록', 'get', ['/api/admin/sports'], ['/api/admin/sports'], 200],
  ['종목 추가', 'post', ['/api/admin/sports', { name: '스쿼시', icon: '🎾' }], ['/api/admin/sports', { name: '' }], 400],
  ['종목 수정', 'put', ['/api/admin/sports/1', { is_active: false }], ['/api/admin/sports/9999', { is_active: false }], 404],
  ['종목 삭제', 'delete', ['/api/admin/sports/9'], ['/api/admin/sports/9999'], 404],
];

const send = (method, [url, body], authorization) => {
  let req = request(app)[method](url);
  if (authorization) req = req.set('Authorization', authorization);
  if (body !== undefined) req = req.send(body);
  return req;
};

/** 권한 없는 요청이 데이터를 바꾸지 않았는지 확인할 스냅숏 */
const snapshot = async () => ({
  venue1: (await dbGet('SELECT status FROM venues WHERE id = 1')).status,
  venue4: !!(await dbGet('SELECT id FROM venues WHERE id = 4')),
  club3: !!(await dbGet('SELECT id FROM clubs WHERE id = 3')),
  minsuAdmin: (await dbGet('SELECT is_admin FROM users WHERE id = 1')).is_admin,
  sportCount: (await dbGet('SELECT COUNT(*) AS n FROM sports')).n,
  sport1Active: (await dbGet('SELECT is_active FROM sports WHERE id = 1')).is_active,
  sport9: !!(await dbGet('SELECT id FROM sports WHERE id = 9')),
});

let before;
beforeAll(async () => {
  before = await snapshot();
});

describe('로그인하지 않으면 401', () => {
  test.each(ENDPOINTS)('%s', async (_name, method, real) => {
    expect((await send(method, real)).status).toBe(401);
  });

  test.each(ENDPOINTS)('%s — 다른 비밀키로 만든 토큰도 401', async (_name, method, real) => {
    const forged = jwt.sign({ userId: USERS.admin }, 'not-the-secret', { expiresIn: '1h' });
    expect((await send(method, real, `Bearer ${forged}`)).status).toBe(401);
  });

  test('만료된 관리자 토큰은 401', async () => {
    const expired = jwt.sign({ userId: USERS.admin }, 'test-only-secret', { expiresIn: -10 });
    const res = await send('get', ['/api/admin/stats'], `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/만료/);
  });
});

describe('관리자가 아니면 403', () => {
  test.each(ENDPOINTS)('%s — 일반 회원(유나)', async (_name, method, real) => {
    expect((await send(method, real, authHeader(USERS.yuna))).status).toBe(403);
  });

  test.each(ENDPOINTS)('%s — 동호회 회장(민수)', async (_name, method, real) => {
    expect((await send(method, real, authHeader(USERS.minsu))).status).toBe(403);
  });

  test.each(ENDPOINTS)('%s — 동호회 부회장·다른 동호회 회장(현우)', async (_name, method, real) => {
    expect((await send(method, real, authHeader(USERS.hyunwoo))).status).toBe(403);
  });

  test('권한 없는 요청 뒤에도 장소·동호회·종목·관리자 여부가 그대로다', async () => {
    expect(await snapshot()).toEqual(before);
  });
});

describe('관리자는 통과한다', () => {
  test.each(ENDPOINTS)('%s', async (_name, method, _real, safe, expected) => {
    expect((await send(method, safe, authHeader(USERS.admin))).status).toBe(expected);
  });

  test('관리자의 통과 확인도 샘플 데이터를 바꾸지 않았다', async () => {
    expect(await snapshot()).toEqual(before);
  });
});

describe('관리자 여부는 토큰이 아니라 매 요청 DB로 확인한다', () => {
  test('관리자 권한을 해제하면 이미 받은 토큰으로도 바로 403', async () => {
    // 동현(5)을 관리자로 만든 뒤 토큰을 먼저 발급해 둔다
    await dbRun('UPDATE users SET is_admin = 1 WHERE id = ?', [USERS.donghyun]);
    const token = authHeader(USERS.donghyun);
    expect((await send('get', ['/api/admin/stats'], token)).status).toBe(200);

    await dbRun('UPDATE users SET is_admin = 0 WHERE id = ?', [USERS.donghyun]);
    expect((await send('get', ['/api/admin/stats'], token)).status).toBe(403);
  });

  test('관리자 권한을 새로 받으면 기존 토큰으로도 바로 통과', async () => {
    const token = authHeader(USERS.seoyeon);
    expect((await send('get', ['/api/admin/users'], token)).status).toBe(403);
    await dbRun('UPDATE users SET is_admin = 1 WHERE id = ?', [USERS.seoyeon]);
    expect((await send('get', ['/api/admin/users'], token)).status).toBe(200);
    await dbRun('UPDATE users SET is_admin = 0 WHERE id = ?', [USERS.seoyeon]);
  });

  test('삭제된 계정의 토큰은 401', async () => {
    // 없는 사용자 ID로 만든 토큰 = 탈퇴·삭제된 계정
    const res = await send('get', ['/api/admin/stats'], authHeader(9999));
    expect(res.status).toBe(401);
  });
});
