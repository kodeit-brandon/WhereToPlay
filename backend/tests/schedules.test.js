/**
 * 일정 조회·참석 투표 테스트 (server.js 분리 4차 준비)
 *   GET  /api/clubs/:clubId/schedules
 *   GET  /api/schedules/:scheduleId
 *   POST /api/schedules/:scheduleId/rsvp
 *   GET  /api/users/me/schedules
 *   GET  /api/meetups
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 부회장 현우, 총무 서연(일정 관리만), 일반 회원 유나, 가입 대기 지영
 * 동호회 3(올팍 테니스 클럽)은 비공개, 동호회 4(반포 3on3)는 공개.
 * 샘플 일정은 모두 지난 날짜라 미래 일정은 테스트에서 직접 넣는다.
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

const pad2 = (n) => String(n).padStart(2, '0');
/** 지금부터 dayOffset 일 뒤의 현지 시각 'YYYY-MM-DD HH:MM:SS' */
function localAfter(dayOffset, hours = 0) {
  const d = new Date(Date.now() + dayOffset * 86400000 + hours * 3600000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:00`;
}

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
const list = (clubId, userId, scope) =>
  as(request(app).get(`/api/clubs/${clubId}/schedules${scope ? `?scope=${scope}` : ''}`), userId);
const detail = (id, userId) => as(request(app).get(`/api/schedules/${id}`), userId);
const rsvp = (id, body, userId) => as(request(app).post(`/api/schedules/${id}/rsvp`).send(body), userId);

let seq = 0;
/** 미래 일정을 DB에 바로 넣고 id 를 돌려준다 */
async function insertSchedule(clubId, { days = 3, capacity = 10, deadline = null, venueId = 1 } = {}) {
  seq += 1;
  const title = `테스트 일정 ${seq}`;
  await dbRun(
    `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at, capacity, fee, rsvp_deadline)
     VALUES (?, ?, 1, ?, ?, ?, 0, ?)`,
    [clubId, venueId, title, localAfter(days), capacity, deadline]
  );
  return (await dbGet('SELECT id FROM schedules WHERE title = ?', [title])).id;
}

describe('일정 목록 GET /api/clubs/:clubId/schedules', () => {
  let futureId;
  beforeAll(async () => {
    futureId = await insertSchedule(1, { days: 2 });
  });

  test('로그인하지 않으면 401, 비회원·가입 대기자는 403', async () => {
    expect((await list(1)).status).toBe(401);
    expect((await list(1, USERS.donghyun)).status).toBe(403);
    expect((await list(1, USERS.jiyoung)).status).toBe(403);
  });

  test('잘못된 동호회 ID는 400, 없는 동호회는 404', async () => {
    expect((await list('abc', USERS.minsu)).status).toBe(400);
    expect((await list(9999, USERS.minsu)).status).toBe(404);
  });

  test('기본(upcoming)은 시작 전 일정만, past 는 지난 일정만 최근 순으로', async () => {
    const up = await list(1, USERS.yuna);
    expect(up.status).toBe(200);
    expect(up.body.schedules.map((s) => s.id)).toEqual([futureId]);

    const past = await list(1, USERS.yuna, 'past');
    expect(past.status).toBe(200);
    const starts = past.body.schedules.map((s) => s.start_at);
    expect(starts.length).toBe(4);
    expect([...starts].sort().reverse()).toEqual(starts);
  });

  test('지난 일정은 참석 집계와 마감 사유가 붙는다', async () => {
    const res = await list(1, USERS.yuna, 'past');
    const s1 = res.body.schedules.find((s) => s.id === 1);
    expect(s1.counts).toEqual({ attend: 2, maybe: 1, absent: 1 });
    expect(s1.my_response).toBe('absent');
    expect(s1.is_closed).toBe(true);
    expect(s1.close_reason).toBe('started');
    expect(s1.can_vote).toBe(false);
    expect(s1.venue).toEqual({ id: 1, name: '잠실 배드민턴 체육관', address: '서울 송파구 올림픽로 25' });
    expect(s1.created_by).toEqual({ id: 1, nickname: '민수' });
  });

  test('can_manage 는 일정 관리 권한이 있을 때만 true', async () => {
    expect((await list(1, USERS.seoyeon)).body.can_manage).toBe(true);
    expect((await list(1, USERS.minsu)).body.can_manage).toBe(true);
    const member = await list(1, USERS.yuna);
    expect(member.body.can_manage).toBe(false);
    expect(member.body.club).toMatchObject({ id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴', member_count: 4 });
    expect(member.body.my_role_label).toBe('회원');
  });
});

describe('일정 상세 GET /api/schedules/:scheduleId', () => {
  test('잘못된 ID 400, 없는 일정 404, 비회원 403, 비로그인 401', async () => {
    expect((await detail('x', USERS.minsu)).status).toBe(400);
    expect((await detail(9999, USERS.minsu)).status).toBe(404);
    expect((await detail(1, USERS.donghyun)).status).toBe(403);
    expect((await detail(1)).status).toBe(401);
  });

  test('회원은 응답자 명단을 닉네임·한마디로 본다 (이메일·전화번호 없음)', async () => {
    const res = await detail(1, USERS.yuna);
    expect(res.status).toBe(200);
    const { attendees } = res.body.schedule;
    expect(attendees.attend.map((p) => p.nickname)).toEqual(['민수', '서연']);
    expect(attendees.attend[1].comment).toBe('셔틀콕 챙겨갈게요');
    expect(attendees.maybe.map((p) => p.nickname)).toEqual(['현우']);
    expect(attendees.absent.map((p) => p.nickname)).toEqual(['유나']);
    expect(JSON.stringify(res.body)).not.toMatch(/@test\.com|010-/);
  });
});

describe('참석 투표 POST /api/schedules/:scheduleId/rsvp', () => {
  test('잘못된 응답 값 400, 잘못된 ID 400, 없는 일정 404, 비회원 403', async () => {
    const id = await insertSchedule(1);
    expect((await rsvp(id, { response: 'yes' }, USERS.yuna)).status).toBe(400);
    expect((await rsvp('x', { response: 'attend' }, USERS.yuna)).status).toBe(400);
    expect((await rsvp(9999, { response: 'attend' }, USERS.yuna)).status).toBe(404);
    expect((await rsvp(id, { response: 'attend' }, USERS.donghyun)).status).toBe(403);
    expect((await rsvp(id, { response: 'attend' })).status).toBe(401);
  });

  test('처음 투표하면 저장되고, 다시 보내면 바뀐다. 한마디는 비우지 않으면 유지된다', async () => {
    const id = await insertSchedule(1);
    const first = await rsvp(id, { response: 'attend', comment: '  갈게요  ' }, USERS.yuna);
    expect(first.status).toBe(200);
    expect(first.body.message).toBe('참석으로 투표했어요!');
    expect(first.body.schedule.my_response).toBe('attend');
    expect(first.body.schedule.counts.attend).toBe(1);
    expect(first.body.schedule.attendees.attend[0]).toMatchObject({ nickname: '유나', comment: '갈게요' });

    const second = await rsvp(id, { response: 'maybe' }, USERS.yuna);
    expect(second.status).toBe(200);
    expect(second.body.schedule.counts).toEqual({ attend: 0, maybe: 1, absent: 0 });
    expect(second.body.schedule.attendees.maybe[0].comment).toBe('갈게요');
    const row = await dbGet('SELECT COUNT(*) AS n FROM rsvps WHERE schedule_id = ? AND user_id = ?', [id, USERS.yuna]);
    expect(row.n).toBe(1);
  });

  test('한마디는 100자로 자른다', async () => {
    const id = await insertSchedule(1);
    const res = await rsvp(id, { response: 'absent', comment: '가'.repeat(150) }, USERS.yuna);
    expect(res.status).toBe(200);
    expect(res.body.schedule.attendees.absent[0].comment).toHaveLength(100);
  });

  test('지난 일정은 409', async () => {
    const res = await rsvp(1, { response: 'attend' }, USERS.yuna);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('이미 시작했거나 지난 일정입니다.');
  });

  test('투표 마감이 지난 일정은 409', async () => {
    const id = await insertSchedule(1, { deadline: localAfter(-1) });
    const res = await rsvp(id, { response: 'attend' }, USERS.yuna);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('참석 투표가 마감된 일정입니다.');
    const list1 = await detail(id, USERS.yuna);
    expect(list1.body.schedule.close_reason).toBe('deadline');
  });

  test('정원이 차면 참석은 409, 불참·미정은 가능, 이미 참석한 사람은 다시 참석으로 보내도 된다', async () => {
    const id = await insertSchedule(1, { capacity: 1 });
    expect((await rsvp(id, { response: 'attend' }, USERS.minsu)).status).toBe(200);

    const full = await rsvp(id, { response: 'attend' }, USERS.yuna);
    expect(full.status).toBe(409);
    expect(full.body.error).toMatch(/정원이 마감/);
    expect((await rsvp(id, { response: 'maybe' }, USERS.yuna)).status).toBe(200);
    expect((await rsvp(id, { response: 'attend', comment: '다시' }, USERS.minsu)).status).toBe(200);

    const view = await detail(id, USERS.yuna);
    expect(view.body.schedule.close_reason).toBe('full');
    expect(view.body.schedule.can_vote).toBe(true);
    expect(view.body.schedule.can_attend).toBe(false);
    const owner = await detail(id, USERS.minsu);
    expect(owner.body.schedule.can_attend).toBe(true);
  });
});

describe('내 일정 GET /api/users/me/schedules', () => {
  test('내가 참석으로 투표한 다가오는 일정만, 시작 시각 순', async () => {
    const later = await insertSchedule(1, { days: 5 });
    const sooner = await insertSchedule(1, { days: 1 });
    const maybeOnly = await insertSchedule(1, { days: 2 });
    await rsvp(later, { response: 'attend' }, USERS.seoyeon);
    await rsvp(sooner, { response: 'attend' }, USERS.seoyeon);
    await rsvp(maybeOnly, { response: 'maybe' }, USERS.seoyeon);

    const res = await as(request(app).get('/api/users/me/schedules'), USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(res.body.schedules.map((s) => s.id)).toEqual([sooner, later]);
    expect(res.body.schedules[0]).toMatchObject({
      my_response: 'attend',
      attend_count: 1,
      club: { id: 1, name: '잠실 셔틀콕즈', sport: '배드민턴' },
      venue: { id: 1, name: '잠실 배드민턴 체육관' },
    });

    const both = await as(request(app).get('/api/users/me/schedules?responses=attend,maybe'), USERS.seoyeon);
    expect(both.body.schedules.map((s) => s.id)).toEqual([sooner, maybeOnly, later]);
  });

  test('responses 에 쓸 수 있는 값이 없으면 400', async () => {
    const res = await as(request(app).get('/api/users/me/schedules?responses=foo'), USERS.seoyeon);
    expect(res.status).toBe(400);
  });

  test('탈퇴한 동호회의 일정은 빠진다', async () => {
    const id = await insertSchedule(2, { days: 1, venueId: 2 });
    await dbRun("INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, 'attend')", [id, USERS.donghyun]);
    const before = await as(request(app).get('/api/users/me/schedules'), USERS.donghyun);
    expect(before.body.schedules.map((s) => s.id)).toContain(id);
    await dbRun("UPDATE club_members SET status = 'left' WHERE club_id = 2 AND user_id = ?", [USERS.donghyun]);
    const after = await as(request(app).get('/api/users/me/schedules'), USERS.donghyun);
    expect(after.body.schedules.map((s) => s.id)).not.toContain(id);
  });
});

describe('번개 모임 GET /api/meetups', () => {
  test('로그인 없이 공개 동호회의 다가오는 일정만 보인다 (비공개 동호회 제외)', async () => {
    const publicId = await insertSchedule(4, { days: 1, venueId: 4 });
    const privateId = await insertSchedule(3, { days: 1, venueId: 3 });
    const res = await request(app).get('/api/meetups');
    expect(res.status).toBe(200);
    const ids = res.body.meetups.map((m) => m.id);
    expect(ids).toContain(publicId);
    expect(ids).not.toContain(privateId);
    const m = res.body.meetups.find((x) => x.id === publicId);
    expect(m).toMatchObject({
      club: { id: 4, name: '반포 3on3' },
      venue: { id: 4, name: '반포 한강 농구장' },
      sport: '농구',
      club_venue_id: 4,
      attend_count: 0,
      is_closed: false,
    });
    expect(m.lat).toBeCloseTo(37.5106);
    expect(m).not.toHaveProperty('description');
  });

  test('days 범위 밖 일정은 빠지고, 정원이 찬 일정은 is_closed', async () => {
    const far = await insertSchedule(4, { days: 10, venueId: 4 });
    const full = await insertSchedule(4, { days: 1, capacity: 1, venueId: 4 });
    await dbRun("INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, 'attend')", [full, USERS.donghyun]);

    const week = await request(app).get('/api/meetups');
    expect(week.body.meetups.map((m) => m.id)).not.toContain(far);
    expect(week.body.meetups.find((m) => m.id === full).is_closed).toBe(true);

    const month = await request(app).get('/api/meetups?days=30');
    expect(month.body.meetups.map((m) => m.id)).toContain(far);

    const one = await request(app).get('/api/meetups?days=30&limit=1');
    expect(one.body.meetups).toHaveLength(1);
  });

  test('일정 장소가 승인되지 않았으면 동호회 기본 장소를 보여준다', async () => {
    await dbRun(
      "INSERT INTO venues (name, sport, address, lat, lng, status) VALUES ('대기 장소', '농구', '서울 어딘가', 37.5, 127.0, 'pending')"
    );
    const pendingVenue = (await dbGet("SELECT id FROM venues WHERE name = '대기 장소'")).id;
    const id = await insertSchedule(4, { days: 1, venueId: pendingVenue });
    const res = await request(app).get('/api/meetups');
    expect(res.body.meetups.find((m) => m.id === id).venue).toMatchObject({ id: 4, name: '반포 한강 농구장' });
  });

  test('near 를 보내면 시작이 늦어도 가까운 모임이 먼저 오고, limit 도 가까운 순으로 자른다', async () => {
    // 부산에서 먼저 시작하는 모임이 limit 만큼 있어도 서울(반포) 모임이 밀려나지 않아야 한다
    const busan = (
      await dbGet(
        `INSERT INTO venues (name, sport, address, lat, lng, status)
         VALUES ('부산 테스트 농구장', '농구', '부산 해운대구', 35.1631, 129.1636, 'approved') RETURNING id`
      )
    ).id;
    const early = [];
    for (let i = 0; i < 3; i += 1) early.push(await insertSchedule(4, { days: 0.1, venueId: busan }));
    const seoulLate = await insertSchedule(4, { days: 6, venueId: 4 });
    const seoulSoon = await insertSchedule(4, { days: 5, venueId: 4 });
    const idsOf = async (qs) => (await request(app).get(`/api/meetups?${qs}`)).body.meetups.map((m) => m.id);

    // near 가 없으면 예전처럼 시작 시각 순
    expect(await idsOf('limit=3')).toEqual(early);

    // 잠실 기준: 서울 모임이 모두 부산보다 먼저, 같은 장소면 먼저 시작하는 것부터
    const jamsil = await idsOf('limit=50&near=37.5133,127.1001');
    expect(jamsil.slice(-3)).toEqual(early);
    expect(jamsil.indexOf(seoulSoon)).toBeLessThan(jamsil.indexOf(seoulLate));
    expect(jamsil.indexOf(seoulLate)).toBeLessThan(jamsil.indexOf(early[0]));

    // 해운대 기준: 부산 모임이 먼저
    expect(await idsOf('limit=3&near=35.16,129.16')).toEqual(early);
  });

  test('near 는 게스트 모집 목록(guest=1)에도 쓸 수 있다', async () => {
    const busan = (await dbGet("SELECT id FROM venues WHERE name = '부산 테스트 농구장'")).id;
    const far = await insertSchedule(4, { days: 0.1, venueId: busan });
    const close4 = await insertSchedule(4, { days: 5, venueId: 4 });
    await dbRun('UPDATE schedules SET guest_slots = 2 WHERE id IN (?, ?)', [far, close4]);
    const res = await request(app).get('/api/meetups?guest=1&limit=1&near=37.5133,127.1001');
    expect(res.body.meetups.map((m) => m.id)).toEqual([close4]);
  });

  test('잘못된 near 는 400', async () => {
    for (const near of ['', '37.5', 'a,b', '91,127', '37.5,181']) {
      const res = await request(app).get(`/api/meetups?near=${near}`);
      expect([near, res.status]).toEqual([near, 400]);
    }
  });
});
