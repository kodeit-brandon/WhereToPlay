/**
 * 동호회 가입 신청 API 테스트
 * POST /api/clubs/:clubId/join
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let dbGet;
let dbRun;
let close;

beforeAll(() => {
  ({ app, dbGet, dbRun, close } = loadTestServer());
});

afterAll(() => close());

const join = (clubId, userId) => {
  const req = request(app).post(`/api/clubs/${clubId}/join`);
  return userId ? req.set('Authorization', authHeader(userId)) : req;
};

const membership = (clubId, userId) =>
  dbGet('SELECT role, status, custom_role_id, joined_at FROM club_members WHERE club_id = ? AND user_id = ?', [
    clubId,
    userId,
  ]);

describe('POST /api/clubs/:clubId/join', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await join(1);
    expect(res.status).toBe(401);
  });

  test('잘못된 토큰이면 401', async () => {
    const res = await request(app).post('/api/clubs/1/join').set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });

  test('잘못된 동호회 ID면 400', async () => {
    const res = await join('abc', USERS.donghyun);
    expect(res.status).toBe(400);
  });

  test('없는 동호회면 404', async () => {
    const res = await join(9999, USERS.donghyun);
    expect(res.status).toBe(404);
  });

  test('처음 신청하면 201, 가입 대기(pending)로 저장되고 같은 신청을 반복하면 409', async () => {
    const res = await join(1, USERS.donghyun);
    expect(res.status).toBe(201);
    expect(res.body.membership).toEqual({ club_id: 1, user_id: USERS.donghyun, role: 'member', status: 'pending' });
    expect(await membership(1, USERS.donghyun)).toMatchObject({ role: 'member', status: 'pending', joined_at: null });

    const again = await join(1, USERS.donghyun);
    expect(again.status).toBe(409);
    expect(again.body.status).toBe('pending');
  });

  test('이미 가입된 회원이 신청하면 409', async () => {
    const res = await join(1, USERS.seoyeon);
    expect(res.status).toBe(409);
    expect(res.body.status).toBe('approved');
  });

  test('가입이 거절된 사람이 다시 신청하면 409', async () => {
    await dbRun("INSERT INTO club_members (club_id, user_id, role, status) VALUES (6, ?, 'member', 'rejected')", [
      USERS.hyunwoo,
    ]);
    const res = await join(6, USERS.hyunwoo);
    expect(res.status).toBe(409);
    expect(res.body.status).toBe('rejected');
    expect((await membership(6, USERS.hyunwoo)).status).toBe('rejected');
  });

  test('탈퇴했던 회원은 다시 신청할 수 있고, 예전 직책은 지워진다', async () => {
    const role = await dbGet("SELECT id FROM club_roles WHERE club_id = 6 AND name = '부회장'");
    await dbRun(
      "INSERT INTO club_members (club_id, user_id, role, status, custom_role_id, joined_at) VALUES (6, ?, 'member', 'left', ?, '2026-11-13 10:00:00')",
      [USERS.seoyeon, role.id]
    );
    const res = await join(6, USERS.seoyeon);
    expect(res.status).toBe(201);
    expect(await membership(6, USERS.seoyeon)).toEqual({
      role: 'member',
      status: 'pending',
      custom_role_id: null,
      joined_at: null,
    });
  });

  test('탈퇴했다가 다시 신청하면 신청일이 다시 신청한 날이 된다', async () => {
    // 예전 신청일이 남으면 운영진의 가입 대기 목록에 몇 달 전 날짜로, 먼저 신청한 사람보다 위에 나온다
    await dbRun(
      "INSERT INTO club_members (club_id, user_id, role, status, created_at) VALUES (6, ?, 'member', 'left', '2026-01-02 03:04:05')",
      [USERS.donghyun]
    );
    expect((await join(6, USERS.donghyun)).status).toBe(201);
    const row = await dbGet(
      "SELECT created_at, (created_at > (now() AT TIME ZONE 'UTC') - INTERVAL '1 hour') AS fresh FROM club_members WHERE club_id = 6 AND user_id = ?",
      [USERS.donghyun]
    );
    expect(row.fresh).toBe(true);
  });

  test('모집 마감된 동호회는 신청할 수 없다 (409)', async () => {
    const res = await join(4, USERS.minsu);
    expect(res.status).toBe(409);
    expect(await membership(4, USERS.minsu)).toBeUndefined();
  });

  test('정원이 가득 찬 동호회는 신청할 수 없다 (409)', async () => {
    // 동호회 8(강남 퇴근FC)의 승인 회원은 2명 → 정원을 2로 줄인다
    await dbRun('UPDATE clubs SET max_members = 2 WHERE id = 8');
    const res = await join(8, USERS.minsu);
    expect(res.status).toBe(409);
    expect(await membership(8, USERS.minsu)).toBeUndefined();
  });

  test('토큰은 유효하지만 계정이 없으면 401', async () => {
    const res = await join(1, 9999);
    expect(res.status).toBe(401);
  });
});
