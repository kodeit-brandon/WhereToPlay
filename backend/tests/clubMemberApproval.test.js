/**
 * 가입 승인·거절 권한 테스트
 * GET /api/clubs/:clubId/members      (관리 권한이 하나라도 있는 운영진)
 * PUT /api/clubs/:clubId/members/:userId  { status: 'approved' | 'rejected' }  (회장 또는 회원 관리 권한)
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 부회장 현우(회원 관리 O), 총무 서연(일정 관리만),
 *                         일반 회원 유나, 가입 대기 지영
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

const decide = (clubId, targetId, status, asUserId) => {
  const req = request(app).put(`/api/clubs/${clubId}/members/${targetId}`).send({ status });
  return asUserId ? req.set('Authorization', authHeader(asUserId)) : req;
};

const listMembers = (clubId, asUserId) =>
  request(app).get(`/api/clubs/${clubId}/members`).set('Authorization', authHeader(asUserId));

const statusOf = async (clubId, userId) =>
  (await dbGet('SELECT status FROM club_members WHERE club_id = ? AND user_id = ?', [clubId, userId]))?.status;

describe('가입 대기자 목록 GET /api/clubs/:clubId/members', () => {
  test('회원 관리 권한이 있는 부회장은 가입 대기자를 본다', async () => {
    const res = await listMembers(1, USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect(res.body.permissions.manage_members).toBe(true);
    expect(res.body.pending.map((m) => m.user_id)).toEqual([USERS.jiyoung]);
  });

  test('일정 관리 권한만 있는 총무는 목록에 들어오지만 가입 대기자는 빈 배열', async () => {
    const res = await listMembers(1, USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(res.body.permissions).toEqual({ manage_schedules: true, manage_members: false, manage_club: false });
    expect(res.body.pending).toEqual([]);
  });

  test('일반 회원과 비회원은 403', async () => {
    expect((await listMembers(1, USERS.yuna)).status).toBe(403);
    expect((await listMembers(1, USERS.donghyun)).status).toBe(403);
  });

  test('다른 회원의 이메일·전화번호는 내려주지 않는다', async () => {
    const res = await listMembers(1, USERS.minsu);
    for (const m of [...res.body.pending, ...res.body.members]) {
      expect(m).not.toHaveProperty('email');
      expect(m).not.toHaveProperty('phone');
    }
  });
});

describe('가입 승인·거절 PUT /api/clubs/:clubId/members/:userId — 권한 없는 사람', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await decide(1, USERS.jiyoung, 'approved');
    expect(res.status).toBe(401);
  });

  test.each([
    ['일반 회원 유나', USERS.yuna],
    ['일정 관리 권한만 있는 총무 서연', USERS.seoyeon],
    ['동호회 회원이 아닌 동현', USERS.donghyun],
    ['서비스 관리자(동호회 회원 아님)', USERS.admin],
    ['가입 대기 중인 본인 지영', USERS.jiyoung],
  ])('%s 은(는) 승인할 수 없다 (403)', async (_label, asUserId) => {
    const res = await decide(1, USERS.jiyoung, 'approved', asUserId);
    expect(res.status).toBe(403);
    expect(await statusOf(1, USERS.jiyoung)).toBe('pending');
  });

  test('다른 동호회의 회장은 이 동호회 신청을 처리할 수 없다 (403)', async () => {
    // 민수는 동호회 1의 회장이지만 동호회 3(올팍 테니스 클럽)과는 무관
    const res = await decide(3, USERS.yuna, 'approved', USERS.minsu);
    expect(res.status).toBe(403);
    expect(await statusOf(3, USERS.yuna)).toBe('pending');
  });
});

describe('가입 승인·거절 — 입력 검증', () => {
  test("status 가 'approved'/'rejected' 가 아니면 400", async () => {
    const res = await decide(1, USERS.jiyoung, 'admin', USERS.minsu);
    expect(res.status).toBe(400);
    expect(await statusOf(1, USERS.jiyoung)).toBe('pending');
  });

  test('신청 내역이 없는 사용자면 404', async () => {
    const res = await decide(1, USERS.donghyun, 'approved', USERS.minsu);
    expect(res.status).toBe(404);
  });

  test('이미 승인된 회원을 다시 처리하면 409', async () => {
    const res = await decide(1, USERS.yuna, 'rejected', USERS.minsu);
    expect(res.status).toBe(409);
    expect(await statusOf(1, USERS.yuna)).toBe('approved');
  });
});

describe('가입 승인·거절 — 권한 있는 사람', () => {
  test('회원 관리 권한이 있는 부회장은 승인할 수 있고, 같은 신청은 한 번만 처리된다', async () => {
    const res = await decide(1, USERS.jiyoung, 'approved', USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect(res.body.member).toMatchObject({ user_id: USERS.jiyoung, status: 'approved', role: 'member' });
    expect(res.body.member.joined_at).toBeTruthy();

    const again = await decide(1, USERS.jiyoung, 'rejected', USERS.minsu);
    expect(again.status).toBe(409);
    expect(await statusOf(1, USERS.jiyoung)).toBe('approved');
  });

  test('회장은 거절할 수 있고, 거절된 사람은 다시 신청할 수 없다', async () => {
    const res = await decide(3, USERS.yuna, 'rejected', USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect(res.body.member.status).toBe('rejected');
    expect(res.body.member.joined_at).toBeNull();

    const rejoin = await request(app).post('/api/clubs/3/join').set('Authorization', authHeader(USERS.yuna));
    expect(rejoin.status).toBe(409);
  });

  test('정원이 가득 차면 승인할 수 없다 (409) — 신청은 대기 상태로 남는다', async () => {
    const applied = await request(app).post('/api/clubs/1/join').set('Authorization', authHeader(USERS.donghyun));
    expect(applied.status).toBe(201);

    const { cnt } = await dbGet("SELECT COUNT(*) AS cnt FROM club_members WHERE club_id = 1 AND status = 'approved'");
    await dbRun('UPDATE clubs SET max_members = ? WHERE id = 1', [cnt]);

    const res = await decide(1, USERS.donghyun, 'approved', USERS.minsu);
    expect(res.status).toBe(409);
    expect(await statusOf(1, USERS.donghyun)).toBe('pending');

    await dbRun('UPDATE clubs SET max_members = 30 WHERE id = 1');
  });

  test('직책에서 회원 관리 권한을 빼면 부회장도 더 이상 처리할 수 없다 (403)', async () => {
    await dbRun("UPDATE club_roles SET can_manage_members = 0 WHERE club_id = 1 AND name = '부회장'");

    const res = await decide(1, USERS.donghyun, 'approved', USERS.hyunwoo);
    expect(res.status).toBe(403);
    expect(await statusOf(1, USERS.donghyun)).toBe('pending');

    // 회장은 직책과 무관하게 항상 처리할 수 있다
    const byPresident = await decide(1, USERS.donghyun, 'approved', USERS.minsu);
    expect(byPresident.status).toBe(200);
  });
});
