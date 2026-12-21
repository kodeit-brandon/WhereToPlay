/**
 * 반복 일정과 날짜별 '게스트 필요' 테스트 (2026-12-21)
 *   lib/repeat.js 의 날짜 펼치기 (매주·격주, 여러 요일, 끝나는 날, 한도)
 *   POST /api/clubs/:clubId/schedules 에 repeat → 날짜마다 일정 하나씩 (게스트·투표 마감은 함께 못 정함)
 *   PUT  /api/schedules/:id/guest-slots → 그 날짜만 '게스트 필요' 켜기·끄기
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 총무 서연(일정 관리만), 일반 회원 유나. 동현(5)은 회원이 아니다.
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');
const { expandRepeatDates, MAX_REPEAT_COUNT } = require('../lib/repeat');

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** 지금부터 dayOffset 일 뒤의 Date (시각은 19:00) */
const dayAfter = (dayOffset) => {
  const d = new Date(Date.now() + dayOffset * 86400000);
  d.setHours(19, 0, 0, 0);
  return d;
};

describe('반복 날짜 펼치기 (lib/repeat.js)', () => {
  // 2027-01-04 월, 01-05 화, 01-07 목
  test('매주 화·목', () => {
    expect(expandRepeatDates('2027-01-05', { weekdays: [2, 4], interval_weeks: 1, until: '2027-01-31' }).dates).toEqual([
      '2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14', '2027-01-19', '2027-01-21', '2027-01-26', '2027-01-28',
    ]);
  });

  test('격주는 첫 날짜가 있는 주부터 한 주 걸러 만든다', () => {
    expect(expandRepeatDates('2027-01-05', { weekdays: [2, 4], interval_weeks: 2, until: '2027-01-31' }).dates).toEqual([
      '2027-01-05', '2027-01-07', '2027-01-19', '2027-01-21',
    ]);
    // 목요일에 시작하면 그 주 화요일(지난 날)은 빼고, 2주 뒤 화·목부터
    expect(expandRepeatDates('2027-01-07', { weekdays: [2, 4], interval_weeks: 2, until: '2027-01-31' }).dates).toEqual([
      '2027-01-07', '2027-01-19', '2027-01-21',
    ]);
  });

  test('interval_weeks 를 빼면 매주, 같은 요일을 두 번 줘도 한 번', () => {
    expect(expandRepeatDates('2027-01-09', { weekdays: [6, 6], until: '2027-01-23' }).dates).toEqual([
      '2027-01-09', '2027-01-16', '2027-01-23',
    ]);
  });

  test('잘못된 조건은 이유를 돌려준다', () => {
    const base = { weekdays: [2], interval_weeks: 1, until: '2027-02-01' };
    expect(expandRepeatDates('2027-01-05', { ...base, weekdays: [] }).error).toContain('요일');
    expect(expandRepeatDates('2027-01-05', { ...base, weekdays: [7] }).error).toContain('요일');
    expect(expandRepeatDates('2027-01-05', { ...base, interval_weeks: 3 }).error).toContain('매주 또는 격주');
    expect(expandRepeatDates('2027-01-05', { ...base, until: '2027-01-04' }).error).toContain('끝나는 날');
    expect(expandRepeatDates('2027-01-05', { ...base, until: '2027-02-30' }).error).toContain('끝나는 날');
    expect(expandRepeatDates('2027-01-05', { ...base, until: '2027-08-01' }).error).toContain('6개월');
    expect(expandRepeatDates('2027-01-05', { weekdays: [4], until: '2027-01-06' }).error).toContain('해당 요일이 없어요');
    expect(
      expandRepeatDates('2027-01-05', { weekdays: [0, 1, 2, 3, 4, 5, 6], until: '2027-03-31' }).error
    ).toContain(`${MAX_REPEAT_COUNT}개까지만`);
  });
});

describe('반복 일정 API', () => {
  let app;
  let dbAll;
  let close;

  beforeAll(() => {
    ({ app, dbAll, close } = loadTestServer());
  });
  afterAll(() => close());

  const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
  const createSchedule = (body, userId = USERS.minsu) =>
    as(request(app).post('/api/clubs/1/schedules').send(body), userId);
  const setGuests = (id, body, userId = USERS.minsu) =>
    as(request(app).put(`/api/schedules/${id}/guest-slots`).send(body), userId);
  const detail = (id, userId = USERS.minsu) => as(request(app).get(`/api/schedules/${id}`), userId);

  /** 2일 뒤 요일과 그 이틀 뒤 요일로 2주간 반복 → 날짜 4개 */
  function twoWeekRepeat(title) {
    const first = dayAfter(2);
    const wd = first.getDay();
    const until = new Date(first.getTime() + 13 * 86400000);
    return {
      title,
      start_at: `${ymd(first)}T19:00`,
      end_at: `${ymd(first)}T21:00`,
      capacity: 12,
      fee: 5000,
      description: '정기 운동',
      repeat: { weekdays: [wd, (wd + 2) % 7], interval_weeks: 1, until: ymd(until) },
    };
  }

  test('반복으로 등록하면 날짜마다 같은 내용의 일정이 따로 생긴다', async () => {
    const res = await createSchedule(twoWeekRepeat('화목 정기 운동'));
    expect(res.status).toBe(201);
    expect(res.body.count).toBe(4);
    expect(res.body.schedule_ids).toHaveLength(4);
    expect(res.body.message).toContain('4개');
    expect(res.body.schedule.id).toBe(res.body.schedule_ids[0]);

    const rows = await dbAll(
      `SELECT id, start_at, end_at, capacity, fee, description, guest_slots, rsvp_deadline, venue_id
       FROM schedules WHERE title = ? ORDER BY start_at`,
      ['화목 정기 운동']
    );
    expect(rows).toHaveLength(4);
    const first = dayAfter(2);
    expect(String(rows[0].start_at)).toContain(ymd(first));
    for (const r of rows) {
      expect(String(r.start_at)).toMatch(/19:00:00$/);
      expect(String(r.end_at)).toMatch(/21:00:00$/);
      expect(String(r.end_at).slice(0, 10)).toBe(String(r.start_at).slice(0, 10));
      expect(r).toMatchObject({ capacity: 12, fee: 5000, description: '정기 운동', guest_slots: null, rsvp_deadline: null, venue_id: 1 });
    }
    // 한 주 간격으로 같은 요일이 두 번씩
    const days = rows.map((r) => String(r.start_at).slice(0, 10));
    expect(new Set(days).size).toBe(4);
  });

  test('반복으로 만든 일정도 하나씩 수정·삭제된다', async () => {
    const res = await createSchedule(twoWeekRepeat('따로 고치기'));
    const [a, b] = res.body.schedule_ids;
    const original = await detail(b);
    const edited = await as(request(app).put(`/api/schedules/${a}`).send({ title: '이번 주만 장소 변경', start_at: original.body.schedule.start_at.slice(0, 16) }), USERS.minsu);
    expect(edited.status).toBe(200);
    expect((await detail(b)).body.schedule.title).toBe('따로 고치기');

    const del = await as(request(app).delete(`/api/schedules/${b}`), USERS.minsu);
    expect(del.status).toBe(200);
    const left = await dbAll('SELECT id FROM schedules WHERE title = ?', ['따로 고치기']);
    expect(left).toHaveLength(2);
  });

  test("반복 일정에는 '게스트 필요'와 투표 마감을 함께 정할 수 없다", async () => {
    const withGuest = await createSchedule({ ...twoWeekRepeat('게스트 같이'), guest_slots: 2 });
    expect(withGuest.status).toBe(400);
    expect(withGuest.body.error).toContain('게스트 필요');

    const withDeadline = await createSchedule({ ...twoWeekRepeat('마감 같이'), rsvp_deadline: `${ymd(dayAfter(1))}T12:00` });
    expect(withDeadline.status).toBe(400);
    expect(withDeadline.body.error).toContain('투표 마감');

    // guest_slots: null 은 '안 정함'과 같아서 괜찮다
    const nullGuest = await createSchedule({ ...twoWeekRepeat('게스트 null'), guest_slots: null });
    expect(nullGuest.status).toBe(201);

    const none = await dbAll("SELECT id FROM schedules WHERE title IN ('게스트 같이', '마감 같이')");
    expect(none).toHaveLength(0);
  });

  test('잘못된 반복 조건·한도 초과는 400 이고 하나도 만들지 않는다', async () => {
    const base = twoWeekRepeat('잘못된 반복');
    const cases = [
      { ...base, repeat: 'weekly' },
      { ...base, repeat: [1, 2] },
      { ...base, repeat: { ...base.repeat, weekdays: [] } },
      { ...base, repeat: { ...base.repeat, until: ymd(dayAfter(300)) } },
      { ...base, repeat: { weekdays: [0, 1, 2, 3, 4, 5, 6], until: ymd(dayAfter(100)) } },
      { ...base, title: '' },
    ];
    for (const body of cases) {
      // eslint-disable-next-line no-await-in-loop
      const res = await createSchedule(body);
      expect(res.status).toBe(400);
    }
    expect(await dbAll('SELECT id FROM schedules WHERE title = ?', ['잘못된 반복'])).toHaveLength(0);
  });

  test('반복 등록도 회장·일정 관리 권한만 된다', async () => {
    expect((await createSchedule(twoWeekRepeat('총무 반복'), USERS.seoyeon)).status).toBe(201);
    expect((await createSchedule(twoWeekRepeat('회원 반복'), USERS.yuna)).status).toBe(403);
    expect((await createSchedule(twoWeekRepeat('비회원 반복'), USERS.donghyun)).status).toBe(403);
    expect((await createSchedule(twoWeekRepeat('로그인 안 함'), null)).status).toBe(401);
  });

  test("일정 창에서 그 날짜만 '게스트 필요'를 켜고 끈다", async () => {
    const res = await createSchedule(twoWeekRepeat('이번 주만 게스트'));
    const [a, b] = res.body.schedule_ids;

    const on = await setGuests(a, { guest_slots: 3 });
    expect(on.status).toBe(200);
    expect(on.body.message).toContain('켰어요');
    expect(on.body.schedule.guest).toEqual({ slots: 3, approved: 0, pending: 0, open: true });
    // 다른 날짜는 그대로
    expect((await detail(b)).body.schedule.guest.slots).toBeNull();

    // 켠 날짜는 홈 게스트 목록에 나온다
    const meetups = await request(app).get('/api/meetups?guest=1&days=30');
    const ids = meetups.body.meetups.map((m) => m.id);
    expect(ids).toContain(a);
    expect(ids).not.toContain(b);

    // 비회원 신청 → 승인 → 확정 인원보다 적게는 못 줄인다
    const applied = await as(request(app).post(`/api/schedules/${a}/guest-applications`).send({}), USERS.donghyun);
    expect(applied.status).toBe(201);
    const apps = await as(request(app).get(`/api/schedules/${a}/guest-applications`), USERS.minsu);
    const ok = await as(
      request(app).put(`/api/schedules/${a}/guest-applications/${apps.body.applications[0].id}`).send({ status: 'approved' }),
      USERS.minsu
    );
    expect(ok.status).toBe(200);
    const tooFew = await setGuests(a, { guest_slots: 0 });
    expect(tooFew.status).toBe(400);

    const off = await setGuests(a, { guest_slots: null });
    expect(off.status).toBe(200);
    expect(off.body.message).toContain('껐어요');
    // 끄더라도 확정된 게스트는 남는다
    expect(off.body.schedule.guest).toMatchObject({ slots: null, approved: 1, open: false });
    expect(off.body.schedule.attendees.guests.map((g) => g.user_id)).toEqual([USERS.donghyun]);

    const again = await setGuests(a, { guest_slots: 2 });
    expect(again.status).toBe(200);
    expect(again.body.schedule.guest).toMatchObject({ slots: 2, approved: 1, open: true });
  });

  test("'게스트 필요' 값 검사", async () => {
    const res = await createSchedule(twoWeekRepeat('검사용'));
    const id = res.body.schedule_ids[0];
    expect((await setGuests(id, {})).status).toBe(400);
    expect((await setGuests(id, { guest_slots: 0 })).status).toBe(400);
    expect((await setGuests(id, { guest_slots: 100 })).status).toBe(400);
    expect((await setGuests(id, { guest_slots: 'two' })).status).toBe(400);
    const over = await setGuests(id, { guest_slots: 13 }); // 정원 12
    expect(over.status).toBe(400);
    expect(over.body.error).toContain('정원');
    expect((await setGuests(id, { guest_slots: 12 })).status).toBe(200);
  });

  test("'게스트 필요'도 회장·일정 관리 권한만, 지난 일정은 409, 없는 일정은 404", async () => {
    const res = await createSchedule(twoWeekRepeat('권한 검사'));
    const id = res.body.schedule_ids[0];
    expect((await setGuests(id, { guest_slots: 1 }, USERS.seoyeon)).status).toBe(200);
    expect((await setGuests(id, { guest_slots: 1 }, USERS.yuna)).status).toBe(403);
    expect((await setGuests(id, { guest_slots: 1 }, USERS.donghyun)).status).toBe(403);
    expect((await setGuests(id, { guest_slots: 1 }, null)).status).toBe(401);
    expect((await setGuests(999999, { guest_slots: 1 })).status).toBe(404);
    expect((await setGuests('abc', { guest_slots: 1 })).status).toBe(400);

    await dbAll("UPDATE schedules SET start_at = LOCALTIMESTAMP(0) - interval '1 hour' WHERE id = ? RETURNING id", [id]);
    expect((await setGuests(id, { guest_slots: 1 })).status).toBe(409);
  });
});
