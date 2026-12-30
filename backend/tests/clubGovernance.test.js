/**
 * 강퇴·동호회 정보 수정·회장 위임·동호회 폐쇄 권한 테스트
 * DELETE /api/clubs/:clubId/members/:userId   (회장 또는 회원 관리 권한)
 * PUT    /api/clubs/:clubId                   (회장 또는 동호회 정보 관리 권한)
 * PUT    /api/clubs/:clubId/transfer          (회장 전용) { user_id }
 * DELETE /api/clubs/:clubId                   (회장 전용)
 *
 * 테스트끼리 영향을 주지 않도록 동호회를 나눠 쓴다.
 *   강퇴·정보 수정: 1번 잠실 셔틀콕즈 (회장 민수, 부회장 현우, 총무 서연, 회원 유나, 대기 지영)
 *   회장 위임:      7번 마포 배드민턴 클럽 (회장 민수, 회원 현우·서연)
 *   동호회 폐쇄:    2번 성수 FC (회장 지영, 부회장 동현, 회원 민수 — 일정·투표·장부·채팅 있음)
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

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
const kick = (clubId, targetId, userId) => as(request(app).delete(`/api/clubs/${clubId}/members/${targetId}`), userId);
const editClub = (clubId, body, userId) => as(request(app).put(`/api/clubs/${clubId}`).send(body), userId);
const transfer = (clubId, targetId, userId) =>
  as(request(app).put(`/api/clubs/${clubId}/transfer`).send({ user_id: targetId }), userId);
const closeClub = (clubId, userId) => as(request(app).delete(`/api/clubs/${clubId}`), userId);

const memberRow = (clubId, userId) =>
  dbGet('SELECT status, role, custom_role_id FROM club_members WHERE club_id = ? AND user_id = ?', [clubId, userId]);
const ownerOf = async (clubId) => (await dbGet('SELECT owner_id FROM clubs WHERE id = ?', [clubId]))?.owner_id;

describe('강퇴 DELETE /api/clubs/:clubId/members/:userId', () => {
  test('일반 회원은 다른 회원을 내보낼 수 없다 (403)', async () => {
    expect((await kick(1, USERS.seoyeon, USERS.yuna)).status).toBe(403);
    expect((await memberRow(1, USERS.seoyeon)).status).toBe('approved');
  });

  test('일정 관리 권한만 있는 총무는 내보낼 수 없다 (403)', async () => {
    expect((await kick(1, USERS.yuna, USERS.seoyeon)).status).toBe(403);
    expect((await memberRow(1, USERS.yuna)).status).toBe('approved');
  });

  test('비회원·서비스 관리자는 403', async () => {
    expect((await kick(1, USERS.yuna, USERS.donghyun)).status).toBe(403);
    expect((await kick(1, USERS.yuna, USERS.admin)).status).toBe(403);
  });

  test('부회장은 회장을 내보낼 수 없다 (403)', async () => {
    expect((await kick(1, USERS.minsu, USERS.hyunwoo)).status).toBe(403);
    expect((await memberRow(1, USERS.minsu)).status).toBe('approved');
  });

  test('부회장은 직책이 있는 운영진(총무)을 내보낼 수 없다 (403)', async () => {
    expect((await kick(1, USERS.seoyeon, USERS.hyunwoo)).status).toBe(403);
    expect((await memberRow(1, USERS.seoyeon)).status).toBe('approved');
  });

  test('본인은 내보낼 수 없다 (400), 승인되지 않은 사람은 404', async () => {
    expect((await kick(1, USERS.hyunwoo, USERS.hyunwoo)).status).toBe(400);
    expect((await kick(1, USERS.jiyoung, USERS.hyunwoo)).status).toBe(404);
    expect((await kick(1, USERS.donghyun, USERS.hyunwoo)).status).toBe(404);
  });

  test('부회장은 일반 회원을 내보내고, 그 회원의 다가오는 일정 투표가 지워지며 다시 가입 신청할 수 없다', async () => {
    const nextYear = new Date().getFullYear() + 1;
    await dbRun(
      `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at, capacity, fee)
       VALUES (1, 1, 1, '강퇴 테스트 일정', ?, 10, 0)`,
      [`${nextYear}-04-01 10:00:00`]
    );
    const { id: futureId } = await dbGet("SELECT id FROM schedules WHERE title = '강퇴 테스트 일정'");
    await dbRun("INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, 'attend')", [futureId, USERS.yuna]);

    const res = await kick(1, USERS.yuna, USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect(await memberRow(1, USERS.yuna)).toMatchObject({ status: 'rejected', role: 'member', custom_role_id: null });

    // 다가오는 일정 투표는 지워지고, 지난 일정 투표(1번 일정 불참)는 기록으로 남는다
    expect(await dbGet('SELECT 1 FROM rsvps WHERE schedule_id = ? AND user_id = ?', [futureId, USERS.yuna])).toBeUndefined();
    expect(await dbGet('SELECT 1 FROM rsvps WHERE schedule_id = 1 AND user_id = ?', [USERS.yuna])).toBeDefined();

    // 내보낸 회원은 회원 전용 API를 못 쓰고, 다시 신청해도 409
    expect((await as(request(app).get('/api/clubs/1/schedules'), USERS.yuna)).status).toBe(403);
    expect((await as(request(app).post('/api/clubs/1/join'), USERS.yuna)).status).toBe(409);
  });

  test('회장은 직책이 있는 운영진(총무)도 내보낼 수 있다', async () => {
    const res = await kick(1, USERS.seoyeon, USERS.minsu);
    expect(res.status).toBe(200);
    expect(await memberRow(1, USERS.seoyeon)).toMatchObject({ status: 'rejected', custom_role_id: null });
  });
});

describe('동호회 정보 수정 PUT /api/clubs/:clubId', () => {
  const nameOf = async () => (await dbGet('SELECT name FROM clubs WHERE id = 1')).name;

  test('정보 관리 권한이 없는 사람(비회원·가입 대기)은 403, 이름이 그대로', async () => {
    for (const u of [USERS.donghyun, USERS.jiyoung, USERS.yuna]) {
      expect((await editClub(1, { name: '바뀌면 안 됨' }, u)).status).toBe(403);
    }
    expect(await nameOf()).toBe('잠실 셔틀콕즈');
  });

  test('직책에서 정보 관리 권한을 끄면 부회장도 403', async () => {
    await dbRun("UPDATE club_roles SET can_manage_club = 0 WHERE club_id = 1 AND name = '부회장'");
    try {
      expect((await editClub(1, { name: '권한 없는 수정' }, USERS.hyunwoo)).status).toBe(403);
    } finally {
      await dbRun("UPDATE club_roles SET can_manage_club = 1 WHERE club_id = 1 AND name = '부회장'");
    }
    expect(await nameOf()).toBe('잠실 셔틀콕즈');
  });

  test('부회장(정보 관리 권한)은 수정할 수 있다', async () => {
    const res = await editClub(1, { description: '부회장이 고친 소개' }, USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect((await dbGet('SELECT description FROM clubs WHERE id = 1')).description).toBe('부회장이 고친 소개');
  });
});

describe('회장 위임 PUT /api/clubs/:clubId/transfer', () => {
  test('일반 회원은 자기에게 회장을 넘길 수 없다 (403)', async () => {
    expect((await transfer(7, USERS.hyunwoo, USERS.hyunwoo)).status).toBe(403);
    expect(await ownerOf(7)).toBe(USERS.minsu);
  });

  test('모든 관리 권한이 있는 부회장도 위임할 수 없다 (1번 동호회, 403)', async () => {
    expect((await transfer(1, USERS.hyunwoo, USERS.hyunwoo)).status).toBe(403);
    expect(await ownerOf(1)).toBe(USERS.minsu);
  });

  test('본인에게는 400, 비회원·대상 없음은 404/400', async () => {
    expect((await transfer(7, USERS.minsu, USERS.minsu)).status).toBe(400);
    expect((await transfer(7, USERS.donghyun, USERS.minsu)).status).toBe(404);
    expect((await as(request(app).put('/api/clubs/7/transfer').send({}), USERS.minsu)).status).toBe(400);
  });

  test('이미 동호회 10개의 회장인 회원에게는 위임할 수 없다 (409)', async () => {
    // 서연은 5번 동호회 회장. 9개를 더 만들어 10개로 맞춘다
    for (let i = 1; i <= 9; i += 1) {
      await dbRun(
        `INSERT INTO clubs (venue_id, owner_id, name, description, is_public, recruit_status, max_members)
         VALUES (1, ?, ?, '위임 한도 테스트', 1, 'recruiting', 10)`,
        [USERS.seoyeon, `한도 테스트 ${i}`]
      );
    }
    try {
      expect((await transfer(7, USERS.seoyeon, USERS.minsu)).status).toBe(409);
      expect(await ownerOf(7)).toBe(USERS.minsu);
    } finally {
      await dbRun("DELETE FROM clubs WHERE description = '위임 한도 테스트'");
    }
  });

  test('회장이 회원에게 위임하면 회장·회원 역할이 바뀌고, 이전 회장은 회장 권한을 잃는다', async () => {
    const res = await transfer(7, USERS.hyunwoo, USERS.minsu);
    expect(res.status).toBe(200);
    expect(await ownerOf(7)).toBe(USERS.hyunwoo);
    expect(await memberRow(7, USERS.hyunwoo)).toMatchObject({ role: 'admin', custom_role_id: null });
    expect(await memberRow(7, USERS.minsu)).toMatchObject({ status: 'approved', role: 'member', custom_role_id: null });

    // 이전 회장: 다시 위임·폐쇄·직책 관리 불가
    expect((await transfer(7, USERS.minsu, USERS.minsu)).status).toBe(403);
    expect((await closeClub(7, USERS.minsu)).status).toBe(403);
    expect((await as(request(app).get('/api/clubs/7/roles'), USERS.minsu)).status).toBe(403);
    // 새 회장: 직책 관리 가능
    expect((await as(request(app).get('/api/clubs/7/roles'), USERS.hyunwoo)).status).toBe(200);
  });
});

describe('동호회 폐쇄 DELETE /api/clubs/:clubId', () => {
  test('모든 관리 권한이 있는 부회장(동현)도 폐쇄할 수 없다 (403)', async () => {
    expect((await closeClub(2, USERS.donghyun)).status).toBe(403);
    expect(await ownerOf(2)).toBe(USERS.jiyoung);
  });

  test('일반 회원·비회원·서비스 관리자는 403, 비로그인은 401', async () => {
    for (const u of [USERS.minsu, USERS.hyunwoo, USERS.admin]) {
      expect((await closeClub(2, u)).status).toBe(403);
    }
    expect((await closeClub(2)).status).toBe(401);
    expect(await ownerOf(2)).toBe(USERS.jiyoung);
  });

  test('회장이 폐쇄하면 일정·투표·장부·채팅·회원·직책이 모두 지워진다', async () => {
    const count = async (sql) => (await dbGet(sql)).cnt;
    const related = () =>
      Promise.all([
        count('SELECT COUNT(*) AS cnt FROM schedules WHERE club_id = 2'),
        count('SELECT COUNT(*) AS cnt FROM rsvps WHERE schedule_id IN (SELECT id FROM schedules WHERE club_id = 2)'),
        count('SELECT COUNT(*) AS cnt FROM ledgers WHERE club_id = 2'),
        count("SELECT COUNT(*) AS cnt FROM chat_rooms WHERE club_id = 2"),
        count('SELECT COUNT(*) AS cnt FROM club_members WHERE club_id = 2'),
        count('SELECT COUNT(*) AS cnt FROM club_roles WHERE club_id = 2'),
      ]);
    // 폐쇄 전: 샘플 데이터가 있어야 의미 있는 테스트
    for (const n of await related()) expect(n).toBeGreaterThan(0);
    const roomId = (await dbGet("SELECT id FROM chat_rooms WHERE type = 'club' AND club_id = 2")).id;

    const res = await closeClub(2, USERS.jiyoung);
    expect(res.status).toBe(200);
    expect(await ownerOf(2)).toBeUndefined();
    expect(await related()).toEqual([0, 0, 0, 0, 0, 0]);
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM messages WHERE room_id = ?', [roomId])).cnt).toBe(0);

    // 다른 동호회 데이터는 그대로
    expect(await ownerOf(1)).toBe(USERS.minsu);
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM club_members WHERE club_id = 1')).cnt).toBeGreaterThan(0);

    // 폐쇄 후 다시 폐쇄 시도는 404
    expect((await closeClub(2, USERS.jiyoung)).status).toBe(404);
  });
});
