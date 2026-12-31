/**
 * 참석 통계 테스트 (lib/memberAttendance.js)
 *   회원별 GET /api/clubs/:clubId/attendance, 일정별 GET /api/clubs/:clubId/attendance/schedules
 *
 * 샘플 일정이 없는 '마포 배드민턴 클럽'(동호회 7, 회장 민수 · 회원 현우·서연)에
 * 오늘 기준 상대 시각으로 일정을 넣어 확인한다. (샘플 일정은 날짜가 고정돼 있다)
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

const MAPO_CLUB = 7;
const MAPO_VENUE = 5;
const HOUR = 1 / 24;

/** 지금 기준 daysAgo 일 전(음수면 뒤) 시각에 일정을 만든다 → { id, start_at }. deadlineDaysAgo: 투표 마감 시각 */
const addSchedule = (daysAgo, deadlineDaysAgo = null) =>
  dbGet(
    `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at, rsvp_deadline)
     VALUES (?, ?, ?, '테스트 일정', LOCALTIMESTAMP(0) - make_interval(secs => ?::float8 * 86400),
             LOCALTIMESTAMP(0) - make_interval(secs => ?::float8 * 86400))
     RETURNING id, start_at`,
    [MAPO_CLUB, MAPO_VENUE, USERS.minsu, daysAgo, deadlineDaysAgo]
  );

const rsvp = (schedule, userId, response) =>
  dbRun('INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, ?)', [schedule.id, userId, response]);

/** 회원의 가입일을 daysAgo 일 전으로 (서버처럼 UTC 로 저장) */
const joinedDaysAgo = (userId, daysAgo) =>
  dbRun(
    `UPDATE club_members SET joined_at = (now() AT TIME ZONE 'UTC') - make_interval(secs => ?::float8 * 86400)
     WHERE club_id = ? AND user_id = ?`,
    [daysAgo, MAPO_CLUB, userId]
  );

const getAttendance = (userId, query = '', clubId = MAPO_CLUB) => {
  const req = request(app).get(`/api/clubs/${clubId}/attendance${query}`);
  if (userId) req.set('Authorization', authHeader(userId));
  return req;
};

const addGuest = (schedule, userId, status) =>
  dbRun('INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, ?)', [schedule.id, userId, status]);

const getSchedules = (userId, query = '', clubId = MAPO_CLUB) => getAttendance(userId, `/schedules${query}`, clubId);

const loadMembers = async (query) => {
  const res = await getAttendance(USERS.minsu, query);
  expect(res.status).toBe(200);
  return Object.fromEntries(res.body.members.map((m) => [m.user_id, m]));
};

beforeEach(async () => {
  await joinedDaysAgo(USERS.minsu, 300);
  await joinedDaysAgo(USERS.hyunwoo, 290);
  await joinedDaysAgo(USERS.seoyeon, 280);
});

afterEach(() => dbRun('DELETE FROM schedules WHERE club_id = ?', [MAPO_CLUB]));

describe('GET /api/clubs/:clubId/attendance — 권한과 입력', () => {
  test('비로그인 401, 비회원·일반 회원·가입 대기자 403', async () => {
    expect((await getAttendance(null)).status).toBe(401);
    expect((await getAttendance(USERS.donghyun)).status).toBe(403); // 비회원
    const member = await getAttendance(USERS.seoyeon); // 일반 회원
    expect(member.status).toBe(403);
    expect(member.body.members).toBeUndefined();
    expect((await getAttendance(USERS.jiyoung, '', 1)).status).toBe(403); // 잠실 셔틀콕즈 가입 대기
  });

  test('일정 관리 권한만, 회원 관리 권한만 있어도 볼 수 있고, 정보 관리 권한만 있으면 403', async () => {
    // 서연: 잠실 셔틀콕즈 총무 (일정 권한만)
    const res = await getAttendance(USERS.seoyeon, '', 1);
    expect(res.status).toBe(200);
    expect(res.body.club).toEqual({ id: 1, name: '잠실 셔틀콕즈' });

    const setPerms = (schedules, members, club) =>
      dbRun(
        `UPDATE club_roles SET can_manage_schedules = ?, can_manage_members = ?, can_manage_club = ?
         WHERE club_id = 1 AND name = '총무'`,
        [schedules, members, club]
      );
    try {
      await setPerms(0, 1, 0);
      expect((await getAttendance(USERS.seoyeon, '', 1)).status).toBe(200);
      await setPerms(0, 0, 1);
      expect((await getAttendance(USERS.seoyeon, '', 1)).status).toBe(403);
    } finally {
      await setPerms(1, 0, 0);
    }
  });

  test('없는 동호회 404, 잘못된 ID·기간 400, 기간을 생략하면 30일', async () => {
    expect((await getAttendance(USERS.minsu, '', 9999)).status).toBe(404);
    expect((await getAttendance(USERS.minsu, '', 'abc')).status).toBe(400);
    for (const q of ['?days=7', '?days=', '?days=abc', '?days=30&days=90']) {
      expect((await getAttendance(USERS.minsu, q)).status).toBe(400);
    }
    expect((await getAttendance(USERS.minsu)).body.days).toBe(30);
    expect((await getAttendance(USERS.minsu, '?days=90')).body.days).toBe(90);
  });
});

describe('GET /api/clubs/:clubId/attendance — 숫자', () => {
  test('일정이 없으면 모든 회원이 0번이고 참석률은 null, 회장이 먼저 나온다', async () => {
    const res = await getAttendance(USERS.minsu);
    expect(res.body.schedule_count).toBe(0);
    expect(res.body.members.map((m) => m.user_id)).toEqual([USERS.minsu, USERS.hyunwoo, USERS.seoyeon]);
    expect(res.body.members[0]).toEqual({
      user_id: USERS.minsu,
      nickname: '민수',
      profile_image: null,
      role: 'admin',
      custom_role_name: null,
      role_label: '회장',
      joined_at: expect.any(String),
      schedule_count: 0,
      attend: 0,
      absent: 0,
      maybe: 0,
      no_response: 0,
      attendance_rate: null,
      last_attended_at: null,
    });
  });

  test('응답별로 세고 많이 참석한 순으로 준다. 앞으로의 일정과 회원이 아닌 사람은 빠진다', async () => {
    const a = await addSchedule(2);
    const b = await addSchedule(9);
    const c = await addSchedule(16);
    const future = await addSchedule(-3);
    await rsvp(a, USERS.hyunwoo, 'attend');
    await rsvp(b, USERS.hyunwoo, 'attend');
    await rsvp(c, USERS.hyunwoo, 'absent');
    await rsvp(b, USERS.seoyeon, 'attend');
    await rsvp(c, USERS.seoyeon, 'maybe');
    await rsvp(future, USERS.minsu, 'attend');
    await rsvp(a, USERS.donghyun, 'attend'); // 탈퇴 등으로 지금은 회원이 아닌 사람의 옛 응답

    const { body } = await getAttendance(USERS.minsu);
    expect(body.schedule_count).toBe(3);
    expect(body.members.map((m) => m.user_id)).toEqual([USERS.hyunwoo, USERS.seoyeon, USERS.minsu]);
    expect(body.members[0]).toMatchObject({
      schedule_count: 3, attend: 2, absent: 1, maybe: 0, no_response: 0, attendance_rate: 67, last_attended_at: a.start_at,
    });
    expect(body.members[1]).toMatchObject({
      schedule_count: 3, attend: 1, absent: 0, maybe: 1, no_response: 1, attendance_rate: 33, last_attended_at: b.start_at,
    });
    expect(body.members[2]).toMatchObject({ schedule_count: 3, attend: 0, no_response: 3, attendance_rate: 0, last_attended_at: null });
  });

  test('30일은 최근 30일만, 90일은 90일까지 센다. 마지막 참석은 기간 밖이어도 알려 준다', async () => {
    await addSchedule(5);
    const old = await addSchedule(60);
    const older = await addSchedule(120);
    await rsvp(old, USERS.hyunwoo, 'attend');
    await rsvp(older, USERS.seoyeon, 'attend');

    const month = await loadMembers('?days=30');
    expect(month[USERS.hyunwoo]).toMatchObject({ schedule_count: 1, attend: 0, attendance_rate: 0, last_attended_at: old.start_at });
    const quarter = await loadMembers('?days=90');
    expect(quarter[USERS.hyunwoo]).toMatchObject({ schedule_count: 2, attend: 1, attendance_rate: 50 });
    expect(quarter[USERS.seoyeon]).toMatchObject({ schedule_count: 2, attend: 0, last_attended_at: older.start_at });
  });

  test('가입하기 전에 열린 일정은 세지 않는다 (가입일은 UTC, 일정은 현지 시각이라 시차를 맞춘다)', async () => {
    await joinedDaysAgo(USERS.seoyeon, 3);
    await addSchedule(3 + 2 * HOUR); // 가입 2시간 전 — 시차를 안 맞추면 가입 뒤로 잘못 센다
    await addSchedule(3 - 2 * HOUR); // 가입 2시간 뒤
    await addSchedule(20);

    const members = await loadMembers();
    expect(members[USERS.seoyeon]).toMatchObject({ schedule_count: 1, no_response: 1 });
    expect(members[USERS.hyunwoo]).toMatchObject({ schedule_count: 3 });
  });

  test('가입하기 전에 투표가 마감된 일정은 빼고, 게스트로 확정됐던 일정은 참석으로 센다', async () => {
    await joinedDaysAgo(USERS.seoyeon, 3);
    await addSchedule(2, 4); // 가입 전에 투표 마감
    const asGuest = await addSchedule(1, 4);
    const pendingGuest = await addSchedule(1.5, 4);
    await addGuest(asGuest, USERS.seoyeon, 'approved');
    await addGuest(pendingGuest, USERS.seoyeon, 'pending');

    const members = await loadMembers();
    expect(members[USERS.seoyeon]).toMatchObject({
      schedule_count: 1, attend: 1, no_response: 0, attendance_rate: 100, last_attended_at: asGuest.start_at,
    });
    expect(members[USERS.hyunwoo]).toMatchObject({ schedule_count: 3, no_response: 3 });
  });

  test('참석 횟수가 같으면 참석률이 높은 회원이 먼저다', async () => {
    await joinedDaysAgo(USERS.seoyeon, 5);
    const a = await addSchedule(2);
    await addSchedule(10);
    await rsvp(a, USERS.hyunwoo, 'attend'); // 2번 중 1번
    await rsvp(a, USERS.seoyeon, 'attend'); // 1번 중 1번
    const { body } = await getAttendance(USERS.minsu);
    expect(body.members.map((m) => m.user_id)).toEqual([USERS.seoyeon, USERS.hyunwoo, USERS.minsu]);
  });
});

describe('GET /api/clubs/:clubId/attendance/schedules — 일정별 참석 인원', () => {
  test('권한과 입력 검사는 회원별 통계와 같다', async () => {
    expect((await getSchedules(null)).status).toBe(401);
    expect((await getSchedules(USERS.donghyun)).status).toBe(403); // 비회원
    const member = await getSchedules(USERS.seoyeon); // 일반 회원
    expect(member.status).toBe(403);
    expect(member.body.schedules).toBeUndefined();
    expect((await getSchedules(USERS.jiyoung, '', 1)).status).toBe(403); // 가입 대기
    expect((await getSchedules(USERS.seoyeon, '', 1)).status).toBe(200); // 총무 (일정 권한만)
    expect((await getSchedules(USERS.minsu, '', 9999)).status).toBe(404);
    expect((await getSchedules(USERS.minsu, '?days=7')).status).toBe(400);
  });

  test('일정이 없으면 빈 목록이고 평균은 null', async () => {
    const res = await getSchedules(USERS.minsu);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      club: { id: MAPO_CLUB, name: '마포 배드민턴 클럽' }, days: 30, schedule_count: 0, avg_attendance: null, schedules: [],
    });
  });

  test('기간 안의 지난 일정만 최근 순으로, 회원 참석과 확정 게스트를 합쳐 센다', async () => {
    const a = await addSchedule(9);
    const b = await addSchedule(2);
    const future = await addSchedule(-3);
    const old = await addSchedule(60);
    await rsvp(a, USERS.hyunwoo, 'attend');
    await rsvp(a, USERS.seoyeon, 'maybe');
    await rsvp(a, USERS.donghyun, 'attend'); // 그 뒤에 탈퇴한 사람 — 그날 온 사람으로 센다
    await rsvp(b, USERS.minsu, 'attend');
    await rsvp(b, USERS.hyunwoo, 'attend');
    await rsvp(b, USERS.seoyeon, 'absent');
    await addGuest(b, USERS.donghyun, 'approved');
    await addGuest(b, USERS.jiyoung, 'pending');
    await rsvp(future, USERS.minsu, 'attend');
    await dbRun('UPDATE schedules SET capacity = 10 WHERE id = ?', [b.id]);

    const { body } = await getSchedules(USERS.minsu);
    expect(body.schedule_count).toBe(2);
    expect(body.avg_attendance).toBe(2.5); // (3 + 2) ÷ 2
    expect(body.schedules.map((s) => s.id)).toEqual([b.id, a.id]);
    expect(body.schedules[0]).toEqual({
      id: b.id, title: '테스트 일정', start_at: b.start_at, capacity: 10, venue_name: expect.any(String),
      attend: 2, guests: 1, total: 3, maybe: 0, absent: 1, no_response: 0,
    });
    expect(body.schedules[1]).toMatchObject({ capacity: null, attend: 2, guests: 0, total: 2, maybe: 1, absent: 0, no_response: 1 });

    const quarter = (await getSchedules(USERS.minsu, '?days=90')).body;
    expect(quarter.schedules.map((s) => s.id)).toEqual([b.id, a.id, old.id]);
    expect(quarter.avg_attendance).toBe(1.7); // (3 + 2 + 0) ÷ 3
  });

  test("'응답 없음'은 그때 응답할 수 있었던 지금 회원만 세고, 회원별 통계의 합과 같다", async () => {
    await joinedDaysAgo(USERS.seoyeon, 3);
    const beforeJoin = await addSchedule(10);
    const closed = await addSchedule(2, 4); // 서연이 가입하기 전에 투표 마감
    const asGuest = await addSchedule(1, 4); // 서연이 게스트로 왔던 일정
    const open = await addSchedule(0.5);
    await addGuest(asGuest, USERS.seoyeon, 'approved');
    await rsvp(open, USERS.hyunwoo, 'attend');

    const { body } = await getSchedules(USERS.minsu);
    const silent = Object.fromEntries(body.schedules.map((s) => [s.id, s.no_response]));
    expect(silent).toEqual({ [beforeJoin.id]: 2, [closed.id]: 2, [asGuest.id]: 2, [open.id]: 2 });
    expect(body.schedules.find((s) => s.id === asGuest.id)).toMatchObject({ attend: 0, guests: 1, total: 1 });

    const members = Object.values(await loadMembers());
    expect(members.reduce((n, m) => n + m.no_response, 0)).toBe(8);
  });

  test('30일 평균은 동호회 카드의 평균 참가 인원과 같다', async () => {
    const a = await addSchedule(2);
    const b = await addSchedule(5);
    await addSchedule(8);
    await rsvp(a, USERS.hyunwoo, 'attend');
    await rsvp(a, USERS.seoyeon, 'attend');
    await rsvp(b, USERS.hyunwoo, 'attend');
    await addGuest(b, USERS.donghyun, 'approved');

    const { body } = await getSchedules(USERS.minsu);
    const venue = await request(app).get(`/api/venues/${MAPO_VENUE}/clubs`);
    const card = venue.body.clubs.find((c) => c.id === MAPO_CLUB);
    expect(body.avg_attendance).toBe(1.3);
    expect(card.activity).toMatchObject({ recent_schedule_count: 3, avg_attendance: body.avg_attendance });
  });
});
