/**
 * 동호회 조건 검색 테스트 — GET /api/venues 의 skill·days·fee_max (lib/clubFilter.js)
 *
 * 샘플 동호회 (장소 / 실력 / 활동 시간 / 월 회비)
 *   1 잠실 셔틀콕즈      1  초보~중수      매주 토 09:00~12:00     20000
 *   2 성수 FC            2  중수 이상      매주 수 20:00~22:00     30000
 *   3 올팍 테니스 클럽   3  NTRP 2.5~3.5   매주 일 10:00~12:00     50000
 *   4 반포 3on3          4  중수~고수      매주 토 16:00~19:00     0
 *   5 잠실 새벽콕        1  C조 이상       평일 06:00~08:00        15000
 *   6 성수 직장인 풋살회 2  입문~초보      매주 금 19:30~21:30     25000
 *   7 마포 배드민턴 클럽 5  전 급수        매주 화·목 19:00~22:00  30000
 *   8 강남 퇴근FC        6  초보~중수      매주 화 20:00~22:00     35000
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');
const { parseSkillLevels, parseActivityDays, parseClubFilter } = require('../lib/clubFilter');

const B = 'beginner';
const I = 'intermediate';
const A = 'advanced';

describe('parseSkillLevels — 실력 글자 읽기', () => {
  test.each([
    ['초보~중수', [B, I]],
    ['입문~초보', [B]],
    ['중수 이상', [I, A]],
    ['중수~고수', [I, A]],
    ['초보 ~ 고수', [B, I, A]],
    ['중급 이하', [B, I]],
    ['초보, 고수', [B, A]],
    ['초중급', [B, I]],
    ['중고급', [I, A]],
    ['왕초보 환영', [B]],
    ['초보자 사절, 중수 이상', [I, A]],
    ['전 급수', [B, I, A]],
    ['누구나 환영', [B, I, A]],
    ['실력 무관', [B, I, A]],
    ['C조 이상', [I, A]],
    ['초심~D조', [B]],
    ['D~C조', [B, I]],
    ['A조', [A]],
    ['NTRP 2.5~3.5', [B, I]],
    ['NTRP 4.0 이상', [A]],
    ['ntrp 3 ~ 4', [I, A]],
    ['초보자~고수', [B, I, A]],
    ['초급자부터 상급자까지', [B, I, A]],
    ['중급자 이상', [I, A]],
    ['초보는 사절, 중수부터', [I, A]],
    ['3.0~3.5', [I]],
  ])('%s', (text, expected) => {
    expect(parseSkillLevels(text)).toEqual(expected);
  });

  test.each([[null], [''], ['   '], ['즐겁게'], ['5명 이상'], ['아무 말']])('읽을 수 없으면 빈 배열: %s', (text) => {
    expect(parseSkillLevels(text)).toEqual([]);
  });
});

describe('parseActivityDays — 활동 시간 글자에서 요일 읽기', () => {
  test.each([
    ['매주 토 09:00~12:00', [6]],
    ['매주 화·목 19:00~22:00', [2, 4]],
    ['평일 06:00~08:00', [1, 2, 3, 4, 5]],
    ['주말 오전', [0, 6]],
    ['매일 새벽', [0, 1, 2, 3, 4, 5, 6]],
    ['월~금 저녁', [1, 2, 3, 4, 5]],
    ['금요일 ~ 일요일', [0, 5, 6]],
    ['월, 수, 금 20시', [1, 3, 5]],
    ['화/목 8시', [2, 4]],
    ['화목 저녁', [2, 4]],
    ['화요일과 목요일', [2, 4]],
    ['매주토요일(오전)', [6]],
    ['토09:00', [6]],
    ['매월 첫째 일요일', [0]],
    ['일요일', [0]],
    ['매주 토요일 3시간', [6]],
    ['월요일 2번', [1]],
    ['토·일 3시간', [0, 6]],
    ['토 19-22, 일요일 10-12', [0, 6]],
    ['화 7~9 월 8~10', [1, 2]],
    ['토요일 월 2회', [6]],
  ])('%s', (text, expected) => {
    expect(parseActivityDays(text)).toEqual(expected);
  });

  test.each([[null], [''], ['월 2회'], ['월 1~2회 산행'], ['매월 15일'], ['12월부터'], ['일정 공지 후 모임'], ['공휴일'], ['수시'], ['19:00~22:00']])(
    '요일이 없으면 빈 배열: %s',
    (text) => {
      expect(parseActivityDays(text)).toEqual([]);
    }
  );
});

describe('parseClubFilter', () => {
  test('조건이 없거나 빈 값이면 null', () => {
    expect(parseClubFilter({})).toEqual({ filter: null });
    expect(parseClubFilter({ skill: '', days: '', fee_max: '' })).toEqual({ filter: null });
  });

  test('쉼표로 여러 개, 겹치면 한 번만', () => {
    expect(parseClubFilter({ skill: 'beginner, advanced,beginner', days: '0,6,6', fee_max: '0' })).toEqual({
      filter: { skills: [B, A], days: [0, 6], feeMax: 0 },
    });
  });

  test.each([
    [{ skill: '초보' }],
    [{ skill: 'beginner,pro' }],
    [{ days: '7' }],
    [{ days: '화' }],
    [{ days: '1.5' }],
    [{ fee_max: '-1' }],
    [{ fee_max: '3만' }],
    [{ fee_max: '99999999999' }],
  ])('잘못된 값은 오류: %j', (query) => {
    expect(parseClubFilter(query).error).toEqual(expect.any(String));
  });
});

describe('GET /api/venues — 동호회 조건', () => {
  let app;
  let dbGet;
  let dbRun;
  let close;

  beforeAll(() => {
    ({ app, dbGet, dbRun, close } = loadTestServer());
  });
  afterAll(() => close());

  // 샘플 일정은 날짜가 고정돼 있어 실행하는 날에 따라 '최근 30일'이 달라지지만,
  // 샘플 동호회는 모두 활동 시간에 요일이 적혀 있어 최근 일정까지 보지 않는다.
  const search = async (params, userId) => {
    const req = request(app).get('/api/venues').query(params);
    if (userId) req.set('Authorization', authHeader(userId));
    const res = await req;
    expect(res.status).toBe(200);
    return res;
  };
  /** 결과의 동호회 id (작은 순) */
  const clubIds = async (params) =>
    (await search(params)).body.flatMap((v) => v.clubs.map((c) => c.id)).sort((a, b) => a - b);

  test('실력: 고른 실력에 하나라도 걸치는 동호회만', async () => {
    expect(await clubIds({ skill: B })).toEqual([1, 3, 6, 7, 8]);
    expect(await clubIds({ skill: A })).toEqual([2, 4, 5, 7]);
    expect(await clubIds({ skill: `${B},${A}` })).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test('요일: 고른 요일 중 하나라도 모이는 동호회만', async () => {
    expect(await clubIds({ days: '6' })).toEqual([1, 4]);
    expect(await clubIds({ days: '2,4' })).toEqual([5, 7, 8]);
  });

  test('월 회비: 고른 금액 이하 (0 이면 회비 없는 동호회만)', async () => {
    expect(await clubIds({ fee_max: '20000' })).toEqual([1, 4, 5]);
    expect(await clubIds({ fee_max: '0' })).toEqual([4]);
  });

  test('조건은 모두 맞아야 하고, 장소에는 맞는 동호회만 담기고 club_count 도 그 수다', async () => {
    const res = await search({ skill: B, days: '6', fee_max: '20000' });
    expect(res.body).toHaveLength(1);
    const [venue] = res.body;
    expect(venue.id).toBe(1); // 잠실: 동호회 2개 중 셔틀콕즈만
    expect(venue.club_count).toBe(1);
    expect(venue.clubs).toEqual([
      expect.objectContaining({ id: 1, skill_level: '초보~중수', activity_time: '매주 토 09:00~12:00', monthly_fee: 20000 }),
    ]);
  });

  test('맞는 동호회가 없으면 빈 목록', async () => {
    expect((await search({ skill: A, days: '0' })).body).toEqual([]);
  });

  test('종목·지도 영역·거리순·검색어와 함께 쓸 수 있다', async () => {
    expect(await clubIds({ skill: B, sport: '풋살' })).toEqual([6, 8]);
    // 잠실·성수 쪽만 (강남·마포 제외)
    expect(await clubIds({ skill: B, bounds: '37.50,127.05,37.55,127.08' })).toEqual([1, 6]);
    const near = await search({ skill: B, near: '37.5133,127.1001' });
    expect(near.body.map((v) => v.id)).toEqual([3, 1, 2, 6, 5]);
    expect(near.body[0].distance_km).toEqual(expect.any(Number));
    expect(await clubIds({ skill: B, q: '성수' })).toEqual([6]);
  });

  test('동호회 이름으로 찾을 때 그 동호회가 조건에 안 맞으면 같은 장소의 다른 동호회로 대신하지 않는다', async () => {
    // '새벽콕'(C조 이상)은 초보 조건에 안 맞는다. 같은 장소의 셔틀콕즈가 맞아도 나오지 않아야 한다
    expect(await clubIds({ q: '새벽콕', skill: B })).toEqual([]);
    expect(await clubIds({ q: '새벽콕', skill: A })).toEqual([5]);
  });

  test('limit 를 넘으면 잘렸다고 알린다 (맞는 장소 기준)', async () => {
    const res = await search({ skill: B, limit: '2' });
    expect(res.body).toHaveLength(2);
    expect(res.headers['x-venues-truncated']).toBe('1');
    expect((await search({ fee_max: '0', limit: '2' })).headers['x-venues-truncated']).toBeUndefined();
  });

  test('로그인하면 내 가입 상태도 그대로 온다', async () => {
    const res = await search({ days: '6', fee_max: '20000', sport: '배드민턴' }, USERS.minsu);
    expect(res.body[0].clubs[0]).toEqual(expect.objectContaining({ id: 1, my_status: 'approved' }));
  });

  test('승인 전 장소의 동호회는 조건에 맞아도 나오지 않는다', async () => {
    await dbRun("UPDATE venues SET status = 'pending' WHERE id = 4");
    try {
      expect(await clubIds({ fee_max: '0' })).toEqual([]);
    } finally {
      await dbRun("UPDATE venues SET status = 'approved' WHERE id = 4");
    }
  });

  test('잘못된 조건은 400', async () => {
    for (const query of [{ skill: 'pro' }, { days: '9' }, { fee_max: 'abc' }]) {
      // eslint-disable-next-line no-await-in-loop
      const res = await request(app).get('/api/venues').query(query);
      expect([query, res.status]).toEqual([query, 400]);
    }
  });

  test('조건이 없으면 예전처럼 모든 장소와 동호회 수', async () => {
    const res = await search({});
    expect(res.body.map((v) => [v.id, v.club_count])).toEqual([[1, 2], [2, 2], [3, 1], [4, 1], [5, 1], [6, 1]]);
  });

  describe('요일은 반복 일정과 최근 모임에서도 읽는다', () => {
    const CLUB = 4; // 반포 3on3
    const addRepeat = (weekdays, extra = {}) =>
      dbGet(
        `INSERT INTO schedule_repeats (club_id, created_by, title, weekdays, start_date, until_date, start_time, stopped_at)
         VALUES (?, ?, '정기 운동', ?, LOCALTIMESTAMP(0)::date - 60, LOCALTIMESTAMP(0)::date + ?::int, '19:00:00', ?)
         RETURNING id`,
        [CLUB, USERS.donghyun, weekdays, extra.untilInDays ?? null, extra.stoppedAt ?? null]
      );
    const setActivityTime = (value) => dbRun('UPDATE clubs SET activity_time = ? WHERE id = ?', [value, CLUB]);

    afterEach(async () => {
      await dbRun('DELETE FROM schedule_repeats WHERE club_id = ?', [CLUB]);
      await dbRun('DELETE FROM schedules WHERE club_id = ?', [CLUB]);
      await setActivityTime('매주 토 16:00~19:00');
    });

    test('반복 일정의 요일을 활동 시간 글자의 요일과 합친다', async () => {
      await addRepeat([3]);
      expect(await clubIds({ days: '3', fee_max: '0' })).toEqual([CLUB]);
      expect(await clubIds({ days: '6', fee_max: '0' })).toEqual([CLUB]);
      expect(await clubIds({ days: '1', fee_max: '0' })).toEqual([]);
    });

    test('그만한 반복과 끝난 반복은 세지 않는다', async () => {
      await addRepeat([3], { stoppedAt: '2026-01-01 00:00:00' });
      await addRepeat([4], { untilInDays: -1 });
      expect(await clubIds({ days: '3,4', fee_max: '0' })).toEqual([]);
    });

    test('적은 요일도 반복도 없으면 최근 30일에 모인 요일로 본다 (앞으로의 일정·오래된 일정은 빼고)', async () => {
      await setActivityTime('월 2회');
      expect(await clubIds({ days: '0,1,2,3,4,5,6', fee_max: '0' })).toEqual([]);
      const add = async (daysAgo) =>
        (
          await dbGet(
            `INSERT INTO schedules (club_id, created_by, title, start_at)
             VALUES (?, ?, '번개', LOCALTIMESTAMP(0) - make_interval(days => ?::int))
             RETURNING EXTRACT(DOW FROM start_at)::int AS weekday`,
            [CLUB, USERS.donghyun, daysAgo]
          )
        ).weekday;
      const recent = await add(3);
      const old = await add(44); // 최근 요일과 다른 요일의 오래된 일정
      const future = await add(-2);
      expect(new Set([recent, old, future]).size).toBe(3);
      expect(await clubIds({ days: String(recent), fee_max: '0' })).toEqual([CLUB]);
      expect(await clubIds({ days: `${old},${future}`, fee_max: '0' })).toEqual([]);
    });
  });
});
