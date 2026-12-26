/**
 * 동호회 활동 지표 테스트 — GET /api/venues/:venueId/clubs 의 activity (lib/clubActivity.js)
 *
 * 샘플 일정은 날짜가 고정돼 있어서(2026-11) 실행하는 날에 따라 최근 30일에 들어가기도 한다.
 * 그래서 샘플 일정이 없는 '마포 배드민턴 클럽'(동호회 7, 장소 5, 회원 민수·현우·서연 3명)에
 * 오늘 기준 상대 시각으로 일정을 넣어 확인한다.
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');
const { loadClubActivity, EMPTY_ACTIVITY } = require('../lib/clubActivity');

let app;
let dbGet;
let dbAll;
let dbRun;
let close;

beforeAll(() => {
  ({ app, dbGet, dbAll, dbRun, close } = loadTestServer());
});

afterAll(() => close());

const MAPO_CLUB = 7;
const MAPO_VENUE = 5;

/** 지금 기준 days 일 전(음수면 뒤) 시각에 마포 동호회 일정을 만든다 → 일정 id */
async function addSchedule(daysAgo, title = '테스트 일정') {
  const row = await dbGet(
    `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at)
     VALUES (?, ?, ?, ?, LOCALTIMESTAMP(0) - make_interval(days => ?::int))
     RETURNING id`,
    [MAPO_CLUB, MAPO_VENUE, USERS.minsu, title, daysAgo]
  );
  return row.id;
}

const rsvp = (scheduleId, userId, response) =>
  dbRun('INSERT INTO rsvps (schedule_id, user_id, response) VALUES (?, ?, ?)', [scheduleId, userId, response]);

const guest = (scheduleId, userId, status) =>
  dbRun('INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, ?)', [scheduleId, userId, status]);

const mapoClub = async (userId) => {
  const req = request(app).get(`/api/venues/${MAPO_VENUE}/clubs`);
  if (userId) req.set('Authorization', authHeader(userId));
  const res = await req;
  expect(res.status).toBe(200);
  return res.body.clubs.find((c) => c.id === MAPO_CLUB);
};

afterEach(() => dbRun('DELETE FROM schedules WHERE club_id = ?', [MAPO_CLUB]));

describe('GET /api/venues/:venueId/clubs — 활동 지표', () => {
  test('최근 일정이 없으면 일정 0번, 평균·참석률은 null', async () => {
    const club = await mapoClub();
    expect(club.activity).toEqual({ recent_schedule_count: 0, avg_attendance: null, attendance_rate: null });
  });

  test('최근 30일에 시작한 일정만 세고, 평균 인원은 참석 응답 + 확정 게스트, 참석률은 지금 회원 기준', async () => {
    // 3일 전: 민수·현우 참석, 서연 불참, 확정 게스트 동현, 대기 게스트 유나
    const a = await addSchedule(3);
    await rsvp(a, USERS.minsu, 'attend');
    await rsvp(a, USERS.hyunwoo, 'attend');
    await rsvp(a, USERS.seoyeon, 'absent');
    await guest(a, USERS.donghyun, 'approved');
    await guest(a, USERS.yuna, 'pending');
    // 10일 전: 민수 참석, 지영(회원 아님) 참석, 현우 미정
    const b = await addSchedule(10);
    await rsvp(b, USERS.minsu, 'attend');
    await rsvp(b, USERS.jiyoung, 'attend');
    await rsvp(b, USERS.hyunwoo, 'maybe');
    // 40일 전과 앞으로의 일정은 세지 않는다
    const old = await addSchedule(40);
    await rsvp(old, USERS.minsu, 'attend');
    const future = await addSchedule(-3);
    await rsvp(future, USERS.minsu, 'attend');
    await rsvp(future, USERS.seoyeon, 'attend');

    const club = await mapoClub();
    // 평균: (2 + 게스트 1) + 2 = 5 / 2 = 2.5명
    // 참석률: 회원 참석 (2 + 1) / (일정 2 × 회원 3) = 50%
    expect(club.activity).toEqual({ recent_schedule_count: 2, avg_attendance: 2.5, attendance_rate: 50 });
  });

  test('로그인해도 같은 숫자 (내 가입 상태와 상관없다)', async () => {
    const a = await addSchedule(1);
    await rsvp(a, USERS.minsu, 'attend');
    const anon = await mapoClub();
    const member = await mapoClub(USERS.minsu);
    expect(member.activity).toEqual(anon.activity);
    expect(anon.activity).toEqual({ recent_schedule_count: 1, avg_attendance: 1, attendance_rate: 33 });
  });

  test('탈퇴한 회원의 참석 응답은 평균에는 들어가고 참석률에서는 빠진다', async () => {
    const a = await addSchedule(2);
    await rsvp(a, USERS.minsu, 'attend');
    await rsvp(a, USERS.seoyeon, 'attend');
    await dbRun("UPDATE club_members SET status = 'left' WHERE club_id = ? AND user_id = ?", [MAPO_CLUB, USERS.seoyeon]);
    try {
      const club = await mapoClub();
      // 회원 2명(민수·현우), 회원 참석 1 → 50%, 평균은 2명
      expect(club.activity).toEqual({ recent_schedule_count: 1, avg_attendance: 2, attendance_rate: 50 });
      expect(club.member_count).toBe(2);
    } finally {
      await dbRun("UPDATE club_members SET status = 'approved' WHERE club_id = ? AND user_id = ?", [
        MAPO_CLUB,
        USERS.seoyeon,
      ]);
    }
  });

  test('참석률은 100% 를 넘지 않고, 일정 제목·참석자 명단은 내보내지 않는다', async () => {
    const a = await addSchedule(5, '비밀 연습');
    await rsvp(a, USERS.minsu, 'attend');
    await rsvp(a, USERS.hyunwoo, 'attend');
    await rsvp(a, USERS.seoyeon, 'attend');
    await guest(a, USERS.donghyun, 'approved');
    const club = await mapoClub();
    expect(club.activity).toEqual({ recent_schedule_count: 1, avg_attendance: 4, attendance_rate: 100 });
    expect(JSON.stringify(club)).not.toContain('비밀 연습');
  });

  test('비공개 동호회도 숫자는 보인다(올팍 테니스 클럽)', async () => {
    const res = await request(app).get('/api/venues/3/clubs');
    expect(res.status).toBe(200);
    const club = res.body.clubs.find((c) => c.name === '올팍 테니스 클럽');
    expect(club.is_public).toBe(false);
    expect(club.activity).toEqual(
      expect.objectContaining({ recent_schedule_count: expect.any(Number) })
    );
  });
});

describe('loadClubActivity', () => {
  test('빈 목록·잘못된 id 는 DB 를 묻지 않고 빈 Map', async () => {
    const calls = [];
    const fakeDbAll = async (...args) => {
      calls.push(args);
      return [];
    };
    expect((await loadClubActivity(fakeDbAll, [])).size).toBe(0);
    expect((await loadClubActivity(fakeDbAll, [0, -1, 'x', null])).size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  test('여러 동호회를 한 번에 센다', async () => {
    const a = await addSchedule(4);
    await rsvp(a, USERS.minsu, 'attend');
    const map = await loadClubActivity(dbAll, [MAPO_CLUB, 4]);
    expect(map.get(MAPO_CLUB)).toEqual({ recent_schedule_count: 1, avg_attendance: 1, attendance_rate: 33 });
    expect(map.has(4)).toBe(false); // 반포 3on3: 일정 없음 → 라우트에서 EMPTY_ACTIVITY
    expect(EMPTY_ACTIVITY).toEqual({ recent_schedule_count: 0, avg_attendance: null, attendance_rate: null });
  });
});
