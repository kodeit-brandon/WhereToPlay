/**
 * 일정 생성·수정·삭제 권한 테스트 (회장 또는 일정 관리 권한)
 * POST   /api/clubs/:clubId/schedules
 * PUT    /api/schedules/:scheduleId
 * DELETE /api/schedules/:scheduleId
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 부회장 현우, 총무 서연(일정 관리만), 일반 회원 유나
 * 동현은 4번 동호회 회장이지만 1번 동호회 회원이 아니다.
 * 샘플 일정은 모두 지난 날짜이므로 수정·삭제 테스트용 미래 일정은 테스트에서 직접 만든다.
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

const NEXT_YEAR = new Date().getFullYear() + 1;
const future = (mmdd, hhmm = '10:00') => `${NEXT_YEAR}-${mmdd}T${hhmm}`;

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
const create = (clubId, body, userId) => as(request(app).post(`/api/clubs/${clubId}/schedules`).send(body), userId);
const update = (id, body, userId) => as(request(app).put(`/api/schedules/${id}`).send(body), userId);
const remove = (id, userId) => as(request(app).delete(`/api/schedules/${id}`), userId);

/** DB에 바로 미래 일정을 넣는다 (권한과 무관하게 테스트 대상 준비) */
async function insertFutureSchedule(clubId, title) {
  const { changes } = await dbRun(
    `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at, capacity, fee)
     VALUES (?, 1, 1, ?, ?, 10, 0)`,
    [clubId, title, `${NEXT_YEAR}-05-01 10:00:00`]
  );
  expect(changes).toBe(1);
  return (await dbGet('SELECT id FROM schedules WHERE title = ?', [title])).id;
}

const scheduleCount = async (clubId) =>
  (await dbGet('SELECT COUNT(*) AS cnt FROM schedules WHERE club_id = ?', [clubId])).cnt;

describe('일정 등록 POST /api/clubs/:clubId/schedules', () => {
  const body = (title) => ({ title, start_at: future('03-01') });

  test('회장·부회장·총무(일정 관리 권한)는 등록할 수 있다', async () => {
    for (const [u, title] of [
      [USERS.minsu, '회장 일정'],
      [USERS.hyunwoo, '부회장 일정'],
      [USERS.seoyeon, '총무 일정'],
    ]) {
      const res = await create(1, body(title), u);
      expect(res.status).toBe(201);
      expect(res.body.schedule.title).toBe(title);
    }
  });

  test('일반 회원·비회원·다른 동호회 회장·서비스 관리자는 403, 일정이 생기지 않는다', async () => {
    const before = await scheduleCount(1);
    for (const u of [USERS.yuna, USERS.donghyun, USERS.admin, USERS.jiyoung]) {
      expect((await create(1, body('몰래 일정'), u)).status).toBe(403);
    }
    expect(await scheduleCount(1)).toBe(before);
  });

  test('비로그인은 401', async () => {
    expect((await create(1, body('익명 일정'))).status).toBe(401);
  });

  test('직책에서 일정 관리 권한을 끄면 총무도 403', async () => {
    await dbRun("UPDATE club_roles SET can_manage_schedules = 0 WHERE club_id = 1 AND name = '총무'");
    try {
      expect((await create(1, body('권한 꺼진 총무'), USERS.seoyeon)).status).toBe(403);
    } finally {
      await dbRun("UPDATE club_roles SET can_manage_schedules = 1 WHERE club_id = 1 AND name = '총무'");
    }
  });
});

describe('일정 수정 PUT /api/schedules/:scheduleId', () => {
  let id;
  beforeAll(async () => {
    id = await insertFutureSchedule(1, '수정 테스트 일정');
  });

  const body = (title) => ({ title, start_at: future('05-01') });
  const titleOf = async () => (await dbGet('SELECT title FROM schedules WHERE id = ?', [id])).title;

  test('일반 회원·비회원·다른 동호회 회장은 403, 내용이 바뀌지 않는다', async () => {
    for (const u of [USERS.yuna, USERS.donghyun, USERS.jiyoung]) {
      expect((await update(id, body('바뀌면 안 됨'), u)).status).toBe(403);
    }
    expect(await titleOf()).toBe('수정 테스트 일정');
  });

  test('총무(일정 관리 권한)는 수정할 수 있다', async () => {
    const res = await update(id, body('총무가 고친 일정'), USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(await titleOf()).toBe('총무가 고친 일정');
  });

  test('이미 지난 일정은 회장도 수정할 수 없다 (409)', async () => {
    expect((await update(1, body('지난 일정 수정'), USERS.minsu)).status).toBe(409);
  });

  test('지난 일정이라도 권한이 없으면 409가 아니라 403 (권한 검사가 먼저)', async () => {
    expect((await update(1, body('x'), USERS.yuna)).status).toBe(403);
  });

  test('다른 동호회 일정은 1번 동호회 운영진이 수정할 수 없다', async () => {
    const otherId = await insertFutureSchedule(2, '성수 FC 미래 일정');
    // 서연은 2번 동호회 회원이 아니다
    expect((await update(otherId, body('남의 일정'), USERS.seoyeon)).status).toBe(403);
    // 민수는 2번 동호회 일반 회원이다
    expect((await update(otherId, body('남의 일정'), USERS.minsu)).status).toBe(403);
  });

  test('없는 일정은 404, 잘못된 ID는 400', async () => {
    expect((await update(99999, body('x'), USERS.minsu)).status).toBe(404);
    expect((await update('abc', body('x'), USERS.minsu)).status).toBe(400);
  });
});

describe('일정 삭제 DELETE /api/schedules/:scheduleId', () => {
  let id;
  beforeAll(async () => {
    id = await insertFutureSchedule(1, '삭제 테스트 일정');
    await dbRun("INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, 'attend')", [id, USERS.yuna]);
  });

  test('일반 회원·비회원은 403, 일정이 남아 있다', async () => {
    for (const u of [USERS.yuna, USERS.donghyun]) {
      expect((await remove(id, u)).status).toBe(403);
    }
    expect(await dbGet('SELECT id FROM schedules WHERE id = ?', [id])).toBeDefined();
  });

  test('총무는 삭제할 수 있고, 참석 투표도 함께 지워진다', async () => {
    const res = await remove(id, USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(await dbGet('SELECT id FROM schedules WHERE id = ?', [id])).toBeUndefined();
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM rsvps WHERE schedule_id = ?', [id])).cnt).toBe(0);
  });
});
