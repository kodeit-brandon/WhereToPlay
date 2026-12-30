/**
 * 끝나는 날 없는 반복 일정 테스트 (2026-12-21 오후)
 *   반복 규칙 저장(schedule_repeats) + 앞으로 8주치 채우기(lib/repeatFill.js)
 *   POST /api/schedule-repeats/:id/stop  반복 그만하기
 *   PUT  /api/schedules/:id { scope: 'one' | 'following' }  이 날짜만 / 앞으로 전부
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 총무 서연(일정 관리만), 일반 회원 유나. 동현(5)은 회원이 아니다.
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');
const { parseRepeatRule, repeatDatesBetween, REPEAT_HORIZON_DAYS } = require('../lib/repeat');
const { createRepeatFiller } = require('../lib/repeatFill');

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dayAfter = (dayOffset) => {
  const d = new Date(Date.now() + dayOffset * 86400000);
  d.setHours(19, 0, 0, 0);
  return d;
};
/** 지금부터 dayOffset 일 뒤 정오의 현지 시각 문자열 (채우기의 '지금'으로 쓴다) */
const nowAfter = (dayOffset) => `${ymd(new Date(Date.now() + dayOffset * 86400000))} 12:00:00`;

describe('반복 규칙 (lib/repeat.js)', () => {
  test('끝나는 날이 없으면 until 이 null 인 규칙', () => {
    expect(parseRepeatRule('2027-01-05', { weekdays: [4, 2], interval_weeks: 1 }).rule).toEqual({
      weekdays: [2, 4],
      intervalWeeks: 1,
      startDate: '2027-01-05',
      until: null,
    });
    expect(parseRepeatRule('2027-01-05', { weekdays: [2], until: '' }).rule.until).toBeNull();
    expect(parseRepeatRule('2027-01-05', { weekdays: [2], until: 'x' }).error).toContain('끝나는 날');
  });

  test('기간 안의 날짜만, 격주는 첫 주 기준', () => {
    const rule = { weekdays: [2, 4], intervalWeeks: 2, startDate: '2027-01-05', until: null };
    expect(repeatDatesBetween(rule, '2027-01-01', '2027-01-31')).toEqual(['2027-01-05', '2027-01-07', '2027-01-19', '2027-01-21']);
    // 중간부터 채워도 격주 주차는 첫 날짜 기준
    expect(repeatDatesBetween(rule, '2027-01-15', '2027-02-05')).toEqual(['2027-01-19', '2027-01-21', '2027-02-02', '2027-02-04']);
  });
});

describe('끝나는 날 없는 반복 API', () => {
  let app;
  let db;
  let dbAll;
  let dbGet;
  let close;
  let filler;

  beforeAll(() => {
    ({ app, db, dbAll, dbGet, close } = loadTestServer());
    filler = createRepeatFiller(db);
  });
  afterAll(() => close());

  const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
  const createSchedule = (body, userId = USERS.minsu) => as(request(app).post('/api/clubs/1/schedules').send(body), userId);
  const edit = (id, body, userId = USERS.minsu) => as(request(app).put(`/api/schedules/${id}`).send(body), userId);
  const stop = (repeatId, userId = USERS.minsu) => as(request(app).post(`/api/schedule-repeats/${repeatId}/stop`), userId);
  const detail = (id, userId = USERS.minsu) => as(request(app).get(`/api/schedules/${id}`), userId);
  const rowsOf = (repeatId) =>
    dbAll('SELECT id, title, start_at, end_at, capacity, repeat_date, repeat_custom FROM schedules WHERE repeat_id = ? ORDER BY start_at', [
      repeatId,
    ]);

  /** 2일 뒤 요일과 그 이틀 뒤 요일, 매주, 끝나는 날 없음 */
  function endlessRepeat(title, extra = {}) {
    const first = dayAfter(2);
    const wd = first.getDay();
    return {
      title,
      start_at: `${ymd(first)}T19:00`,
      end_at: `${ymd(first)}T21:00`,
      capacity: 12,
      fee: 5000,
      repeat: { weekdays: [wd, (wd + 2) % 7], interval_weeks: 1 },
      ...extra,
    };
  }

  test('끝나는 날 없이 등록하면 규칙이 저장되고 앞으로 8주치가 만들어진다', async () => {
    const res = await createSchedule(endlessRepeat('끝없는 정기 운동'));
    expect(res.status).toBe(201);
    expect(res.body.endless).toBe(true);
    expect(res.body.message).toContain('8주치');
    // 주 2회 × 8주 = 16개 (첫 날짜가 2일 뒤라 8주 창 안에 15~16개)
    expect(res.body.count).toBeGreaterThanOrEqual(15);
    expect(res.body.count).toBeLessThanOrEqual(16);

    const rule = await dbGet('SELECT * FROM schedule_repeats WHERE id = ?', [res.body.repeat_id]);
    expect(rule).toMatchObject({ until_date: null, start_time: '19:00:00', end_time: '21:00:00', interval_weeks: 1, stopped_at: null });

    const rows = await rowsOf(res.body.repeat_id);
    expect(rows).toHaveLength(res.body.count);
    const last = rows[rows.length - 1].repeat_date;
    expect(last <= ymd(new Date(Date.now() + (2 + REPEAT_HORIZON_DAYS) * 86400000))).toBe(true);

    // 일정 상세에 반복 정보가 붙는다
    const d = await detail(rows[0].id);
    expect(d.body.schedule.repeat).toEqual({
      id: res.body.repeat_id,
      weekdays: expect.any(Array),
      interval_weeks: 1,
      until: null,
      active: true,
      custom: false,
    });
  });

  test('날이 지나면 채우기가 이어서 만들고, 지운 날짜는 다시 만들지 않는다', async () => {
    const res = await createSchedule(endlessRepeat('이어서 채우기'));
    const id = res.body.repeat_id;
    const before = await rowsOf(id);

    // 지금 다시 돌려도 더 생기지 않는다 (겹치지 않음)
    expect(await filler.fillRepeat(id)).toEqual([]);

    // 운영진이 두 번째 날짜를 지운다
    await as(request(app).delete(`/api/schedules/${before[1].id}`), USERS.minsu);

    // 3주 뒤라고 치고 채우면 그만큼 뒤 날짜가 더 생긴다
    const created = await filler.fillAllRepeats({ now: nowAfter(21) });
    const after = await rowsOf(id);
    // 3주 × 주 2회 ≒ 6개가 더 생긴다 (다른 테스트의 반복도 함께 채워져서 created 는 그보다 크다)
    expect(after.length - (before.length - 1)).toBeGreaterThanOrEqual(5);
    expect(created).toBeGreaterThanOrEqual(after.length - (before.length - 1));
    expect(after.map((r) => r.repeat_date)).not.toContain(before[1].repeat_date);
    const lastDate = after[after.length - 1].repeat_date;
    expect(lastDate > before[before.length - 1].repeat_date).toBe(true);
    expect(lastDate <= ymd(new Date(Date.now() + (21 + REPEAT_HORIZON_DAYS) * 86400000))).toBe(true);
  });

  test('끝나는 날이 있는 반복은 끝나는 날까지만, 채우기가 더 만들지 않는다', async () => {
    const first = dayAfter(2);
    const res = await createSchedule({
      ...endlessRepeat('끝나는 날 있음'),
      repeat: { weekdays: [first.getDay()], interval_weeks: 1, until: ymd(new Date(first.getTime() + 14 * 86400000)) },
    });
    expect(res.status).toBe(201);
    expect(res.body.endless).toBe(false);
    expect(res.body.count).toBe(3);
    await filler.fillAllRepeats({ now: nowAfter(5) });
    expect(await rowsOf(res.body.repeat_id)).toHaveLength(3);
  });

  test('반복 그만하기: 손대지 않은 앞날짜는 지우고, 응답·게스트·따로 고친 날짜는 남긴다', async () => {
    const res = await createSchedule(endlessRepeat('그만할 반복'));
    const id = res.body.repeat_id;
    const rows = await rowsOf(id);
    // 0: 유나가 참석, 1: 게스트 필요 켬, 2: 이 날짜만 고침, 3: 동현이 게스트 신청
    await as(request(app).post(`/api/schedules/${rows[0].id}/rsvp`).send({ response: 'attend' }), USERS.yuna);
    await as(request(app).put(`/api/schedules/${rows[1].id}/guest-slots`).send({ guest_slots: 2 }), USERS.minsu);
    await edit(rows[2].id, { title: '이번만 다른 시간', start_at: `${rows[2].repeat_date}T18:00` });
    await as(request(app).put(`/api/schedules/${rows[3].id}/guest-slots`).send({ guest_slots: 1 }), USERS.minsu);
    await as(request(app).post(`/api/schedules/${rows[3].id}/guest-applications`).send({}), USERS.donghyun);
    await as(request(app).put(`/api/schedules/${rows[3].id}/guest-slots`).send({ guest_slots: null }), USERS.minsu);

    // 일반 회원은 못 한다
    expect((await stop(id, USERS.yuna)).status).toBe(403);

    const r = await stop(id, USERS.seoyeon);
    expect(r.status).toBe(200);
    expect(r.body.kept).toBe(4);
    expect(r.body.removed).toBe(rows.length - 4);
    expect(r.body.message).toContain('그만했어요');
    expect((await rowsOf(id)).map((x) => x.id)).toEqual(rows.slice(0, 4).map((x) => x.id));

    // 그만둔 반복은 더 채우지 않고, 다시 그만할 수 없다
    await filler.fillAllRepeats({ now: nowAfter(30) });
    expect(await rowsOf(id)).toHaveLength(4);
    expect((await stop(id)).status).toBe(409);
    expect((await detail(rows[0].id)).body.schedule.repeat.active).toBe(false);
    expect((await stop(999999)).status).toBe(404);
  });

  test("'이 날짜만' 수정은 그 날짜만 바꾸고 따로 고친 날짜로 표시한다", async () => {
    const res = await createSchedule(endlessRepeat('이 날짜만 테스트'));
    const rows = await rowsOf(res.body.repeat_id);
    const r = await edit(rows[1].id, { scope: 'one', title: '하루만 바꿈', start_at: `${rows[1].repeat_date}T20:00` });
    expect(r.status).toBe(200);
    expect(r.body.message).toContain('이 날짜');
    expect(r.body.schedule.repeat.custom).toBe(true);
    const after = await rowsOf(res.body.repeat_id);
    expect(after[0].title).toBe('이 날짜만 테스트');
    expect(after[2].title).toBe('이 날짜만 테스트');
  });

  test("'앞으로 전부' 수정은 이 날짜부터 뒤를 모두 바꾸고 규칙도 바꾼다 (앞 날짜·따로 고친 날짜는 그대로)", async () => {
    const res = await createSchedule(endlessRepeat('앞으로 전부 테스트'));
    const id = res.body.repeat_id;
    const rows = await rowsOf(id);
    // 4번째 날짜를 따로 고쳐 둔다
    await edit(rows[4].id, { title: '따로 고친 날', start_at: `${rows[4].repeat_date}T18:00` });
    // 2번째 날짜에 유나가 참석
    await as(request(app).post(`/api/schedules/${rows[2].id}/rsvp`).send({ response: 'attend' }), USERS.yuna);

    const r = await edit(rows[2].id, {
      scope: 'following',
      title: '시간 바뀐 정기 운동',
      start_at: `${rows[2].repeat_date}T20:00`,
      end_at: `${rows[2].repeat_date}T22:00`,
      capacity: 10,
      fee: 6000,
      guest_slots: 3, // 무시된다
    });
    expect(r.status).toBe(200);
    expect(r.body.skipped).toBe(1);
    expect(r.body.updated).toBe(rows.length - 3);
    expect(r.body.message).toContain('따로 고친 날짜 1개');

    const after = await rowsOf(id);
    expect(after[0].title).toBe('앞으로 전부 테스트');
    expect(after[1].title).toBe('앞으로 전부 테스트');
    expect(String(after[1].start_at)).toMatch(/19:00:00$/);
    expect(after[2]).toMatchObject({ title: '시간 바뀐 정기 운동', capacity: 10 });
    expect(String(after[2].start_at)).toMatch(/20:00:00$/);
    expect(String(after[2].end_at)).toMatch(/22:00:00$/);
    expect(after[4].title).toBe('따로 고친 날');
    expect(after[after.length - 1].title).toBe('시간 바뀐 정기 운동');
    // 참석 투표는 그대로, 게스트 필요는 켜지지 않았다
    const d2 = await detail(rows[2].id);
    expect(d2.body.schedule.counts.attend).toBe(1);
    expect(d2.body.schedule.guest.slots).toBeNull();

    // 새로 채워지는 날짜도 바뀐 값으로
    const rule = await dbGet('SELECT title, start_time, end_time, fee, capacity FROM schedule_repeats WHERE id = ?', [id]);
    expect(rule).toEqual({ title: '시간 바뀐 정기 운동', start_time: '20:00:00', end_time: '22:00:00', fee: 6000, capacity: 10 });
    await filler.fillAllRepeats({ now: nowAfter(14) });
    const filled = await rowsOf(id);
    const newest = filled[filled.length - 1];
    expect(newest.title).toBe('시간 바뀐 정기 운동');
    expect(String(newest.start_at)).toMatch(/20:00:00$/);
  });

  test("'앞으로 전부' 수정 검사: 날짜 옮기기·투표 마감·정원 부족·반복 아닌 일정은 400", async () => {
    const res = await createSchedule(endlessRepeat('검사용 반복', { capacity: null }));
    const rows = await rowsOf(res.body.repeat_id);
    const base = { scope: 'following', title: '검사용 반복', start_at: `${rows[1].repeat_date}T19:00` };

    const moved = await edit(rows[1].id, { ...base, start_at: `${rows[2].repeat_date}T19:00` });
    expect(moved.status).toBe(400);
    expect(moved.body.error).toContain('날짜를 옮길 수 없어요');

    const withDeadline = await edit(rows[1].id, { ...base, rsvp_deadline: `${rows[0].repeat_date}T12:00` });
    expect(withDeadline.status).toBe(400);
    expect(withDeadline.body.error).toContain('투표 마감');

    await as(request(app).post(`/api/schedules/${rows[3].id}/rsvp`).send({ response: 'attend' }), USERS.yuna);
    await as(request(app).post(`/api/schedules/${rows[3].id}/rsvp`).send({ response: 'attend' }), USERS.seoyeon);
    const tooSmall = await edit(rows[1].id, { ...base, capacity: 1 });
    expect(tooSmall.status).toBe(400);
    expect(tooSmall.body.error).toContain('2명이 잡혀 있어요');

    const badScope = await edit(rows[1].id, { ...base, scope: 'all' });
    expect(badScope.status).toBe(400);

    const single = await createSchedule({ title: '한 번만', start_at: `${ymd(dayAfter(3))}T19:00` });
    const notRepeat = await edit(single.body.schedule.id, { ...base, start_at: `${ymd(dayAfter(3))}T19:00` });
    expect(notRepeat.status).toBe(400);
    expect(single.body.schedule.repeat).toBeNull();
  });

  /** 채우기가 한동안 안 돈 것처럼 만든다: 두 번째 날짜 뒤를 지우고 generated_until 을 그날로 되돌린다 */
  async function pretendJobDidNotRun(repeatId) {
    const rows = await rowsOf(repeatId);
    const keep = rows[1].repeat_date;
    await db.dbRun('DELETE FROM schedules WHERE repeat_id = ? AND repeat_date > ?::date', [repeatId, keep]);
    await db.dbRun('UPDATE schedule_repeats SET generated_until = ?::date WHERE id = ?', [keep, repeatId]);
    return rows.length;
  }

  test('동호회 일정 목록을 열면 모자란 반복 날짜를 그 자리에서 채운다 (서버 타이머가 안 돌았어도)', async () => {
    const res = await createSchedule(endlessRepeat('열 때 채우기'));
    const id = res.body.repeat_id;
    const full = await pretendJobDidNotRun(id);
    expect(await rowsOf(id)).toHaveLength(2);

    const list = await as(request(app).get('/api/clubs/1/schedules'), USERS.yuna);
    expect(list.status).toBe(200);
    expect(await rowsOf(id)).toHaveLength(full);
    expect(list.body.schedules.filter((x) => x.title === '열 때 채우기').length).toBeGreaterThanOrEqual(3);

    // 다시 열어도 더 생기지 않고, 지난 일정 목록은 채우지 않는다
    await as(request(app).get('/api/clubs/1/schedules'), USERS.yuna);
    expect(await rowsOf(id)).toHaveLength(full);
    await pretendJobDidNotRun(id);
    await as(request(app).get('/api/clubs/1/schedules?scope=past'), USERS.yuna);
    expect(await rowsOf(id)).toHaveLength(2);
    // 그만둔 반복은 열어도 채우지 않는다
    await stop(id);
    await as(request(app).get('/api/clubs/1/schedules'), USERS.yuna);
    expect((await rowsOf(id)).length).toBeLessThanOrEqual(2);
  });

  test('홈 번개 모임 목록(로그인 없이)도 모자란 반복 날짜를 먼저 채우고, 10분 안에는 다시 돌지 않는다', async () => {
    const res = await createSchedule(endlessRepeat('홈에서 채우기'));
    const id = res.body.repeat_id;
    const full = await pretendJobDidNotRun(id);
    const r = await request(app).get('/api/meetups?days=30');
    expect(r.status).toBe(200);
    expect(await rowsOf(id)).toHaveLength(full);

    await pretendJobDidNotRun(id);
    await request(app).get('/api/meetups?guest=1');
    expect(await rowsOf(id)).toHaveLength(2); // 방금 돌렸으니 건너뛴다
  });

  test('만드는 순간 다른 회원이 일정을 열어도 등록이 실패하지 않는다 (2026-12-27)', async () => {
    const openList = () => as(request(app).get('/api/clubs/1/schedules'), USERS.yuna);
    for (let round = 0; round < 8; round += 1) {
      const [res] = await Promise.all([createSchedule(endlessRepeat(`동시에 열기 ${round}`)), ...Array.from({ length: 6 }, openList)]);
      expect(res.status).toBe(201);
      const rows = await rowsOf(res.body.repeat_id);
      expect(res.body.schedule_ids).toEqual(rows.map((r) => r.id));
      await stop(res.body.repeat_id);
    }
  });

  test('8주치 일정이 30개를 넘어도 다가오는 일정 목록에 모두 나온다 (2026-12-27)', async () => {
    const first = dayAfter(1);
    const res = await createSchedule({
      title: '평일 새벽 운동',
      start_at: `${ymd(first)} 06:00`,
      repeat: { weekdays: [1, 2, 3, 4, 5], interval_weeks: 1 },
    });
    expect(res.body.count).toBe(40);
    const list = await as(request(app).get('/api/clubs/1/schedules'), USERS.yuna);
    expect(list.body.schedules.filter((x) => x.title === '평일 새벽 운동')).toHaveLength(40);
    await stop(res.body.repeat_id);
  });

  test('동호회를 폐쇄하면 반복 규칙도 지워진다', async () => {
    const res = await createSchedule(endlessRepeat('폐쇄 전 반복'));
    expect(res.status).toBe(201);
    const del = await as(request(app).delete('/api/clubs/1'), USERS.minsu);
    expect(del.status).toBe(200);
    expect(await dbAll('SELECT id FROM schedule_repeats WHERE club_id = 1')).toEqual([]);
    expect(await filler.fillAllRepeats({ now: nowAfter(10) })).toBe(0);
  });
});
