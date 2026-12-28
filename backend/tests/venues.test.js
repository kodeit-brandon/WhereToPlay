/**
 * 종목·장소·장소 제보 API 테스트
 * GET /api/sports, GET /api/venues, GET /api/venues/:venueId/clubs, POST /api/venues
 * + 동호회 개설(POST /api/clubs)의 새 장소(new_venue) 처리 — 같은 장소 검증 함수를 쓴다.
 *
 * server.js 분리 3차(routes/venues.js, lib/venues.js)로 옮기기 전에 지금 동작을 고정해 둔다.
 * 샘플 장소(setup_db.js): 1 잠실 배드민턴 체육관, 2 성수 루프탑 풋살장, 3 올림픽공원 테니스장,
 *                         4 반포 한강 농구장, 5 마포 구민 체육센터, 6 강남 실내 풋살파크 (모두 승인)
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

/** 국내 좌표의 올바른 새 장소 입력값 (필요한 칸만 덮어써서 쓴다) */
const venueInput = (overrides = {}) => ({
  name: '테스트 공원 농구장',
  sport: '농구',
  address: '서울 어딘가 1',
  lat: 37.4,
  lng: 127.1,
  ...overrides,
});

const report = (userId, body) =>
  request(app).post('/api/venues').set('Authorization', authHeader(userId)).send(body);

describe('GET /api/sports', () => {
  test('활성 종목만 노출 순서대로 돌려준다', async () => {
    await dbRun("UPDATE sports SET is_active = 0 WHERE name = '탁구'");
    const res = await request(app).get('/api/sports');
    expect(res.status).toBe(200);
    const names = res.body.map((s) => s.name);
    expect(names).not.toContain('탁구');
    expect(names[0]).toBe('배드민턴');
    expect(res.body[0]).toEqual({ id: expect.any(Number), name: '배드민턴', icon: '🏸', sort_order: 10 });
    const orders = res.body.map((s) => s.sort_order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    await dbRun("UPDATE sports SET is_active = 1 WHERE name = '탁구'");
  });
});

describe('GET /api/venues', () => {
  test('승인된 장소만, 동호회 수와 동호회 목록을 함께 준다', async () => {
    const res = await request(app).get('/api/venues');
    expect(res.status).toBe(200);
    expect(res.body.map((v) => v.id)).toEqual([1, 2, 3, 4, 5, 6]);
    const jamsil = res.body[0];
    expect(jamsil).toMatchObject({ name: '잠실 배드민턴 체육관', sport: '배드민턴', club_count: 2 });
    expect(jamsil.clubs.map((c) => c.name)).toEqual(['잠실 셔틀콕즈', '잠실 새벽콕']);
    expect(jamsil.clubs[0]).toMatchObject({
      recruit_status: 'recruiting',
      recruit_status_label: '모집중',
      member_count: 4,
      max_members: 30,
      is_public: true,
      my_status: null,
    });
  });

  test('동호회는 모집중 → 마감임박 → 모집마감 순으로 정렬한다', async () => {
    const res = await request(app).get('/api/venues');
    const seongsu = res.body.find((v) => v.id === 2);
    expect(seongsu.clubs.map((c) => [c.name, c.recruit_status_label])).toEqual([
      ['성수 직장인 풋살회', '모집중'],
      ['성수 FC', '마감임박'],
    ]);
    const banpo = res.body.find((v) => v.id === 4);
    expect(banpo.clubs[0].recruit_status_label).toBe('모집마감');
  });

  test('제보 대기·반려 장소는 목록에 나오지 않는다', async () => {
    await dbRun(
      `INSERT INTO venues (name, sport, address, lat, lng, status) VALUES
       ('대기 장소', '농구', '주소', 37.1, 127.1, 'pending'),
       ('반려 장소', '농구', '주소', 37.2, 127.2, 'rejected')`
    );
    const res = await request(app).get('/api/venues');
    const names = res.body.map((v) => v.name);
    expect(names).not.toContain('대기 장소');
    expect(names).not.toContain('반려 장소');
  });

  test('sport 로 종목을 정확히 일치하게 거른다', async () => {
    const res = await request(app).get('/api/venues').query({ sport: '배드민턴' });
    expect(res.body.map((v) => v.id)).toEqual([1, 5]);
    const none = await request(app).get('/api/venues').query({ sport: '배드' });
    expect(none.body).toEqual([]);
  });

  test('q 는 장소명·주소·동호회명 중 하나라도 포함되면 찾는다', async () => {
    const byName = await request(app).get('/api/venues').query({ q: '테니스장' });
    expect(byName.body.map((v) => v.id)).toEqual([3]);
    const byAddress = await request(app).get('/api/venues').query({ q: '마포구' });
    expect(byAddress.body.map((v) => v.id)).toEqual([5]);
    const byClub = await request(app).get('/api/venues').query({ q: '퇴근FC' });
    expect(byClub.body.map((v) => v.id)).toEqual([6]);
  });

  test('q 의 %·_ 는 와일드카드가 아니라 글자 그대로 찾는다', async () => {
    const percent = await request(app).get('/api/venues').query({ q: '%' });
    expect(percent.body).toEqual([]);
    const underscore = await request(app).get('/api/venues').query({ q: '_' });
    expect(underscore.body).toEqual([]);
  });

  test('sport 와 q 를 함께 쓰면 둘 다 맞는 장소만 준다', async () => {
    const res = await request(app).get('/api/venues').query({ sport: '풋살', q: '강남' });
    expect(res.body.map((v) => v.id)).toEqual([6]);
  });

  test('로그인하면 동호회마다 내 가입 상태(my_status)를 넣어 준다', async () => {
    const res = await request(app).get('/api/venues').set('Authorization', authHeader(USERS.jiyoung));
    const clubs = res.body.find((v) => v.id === 1).clubs;
    expect(clubs.find((c) => c.name === '잠실 셔틀콕즈').my_status).toBe('pending');
    expect(clubs.find((c) => c.name === '잠실 새벽콕').my_status).toBeNull();
  });

  test('잘못된 토큰은 에러 없이 비로그인으로 처리한다', async () => {
    const res = await request(app).get('/api/venues').set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(200);
    expect(res.body[0].clubs[0].my_status).toBeNull();
  });
});

describe('GET /api/venues/:venueId/clubs', () => {
  test('장소 정보와 그 장소의 동호회 목록(회장·인원 포함)을 준다', async () => {
    const res = await request(app).get('/api/venues/1/clubs');
    expect(res.status).toBe(200);
    expect(res.body.venue).toMatchObject({ id: 1, name: '잠실 배드민턴 체육관', sport: '배드민턴' });
    expect(res.body.clubs.map((c) => c.name)).toEqual(['잠실 셔틀콕즈', '잠실 새벽콕']);
    expect(res.body.clubs[0]).toMatchObject({
      recruit_status_label: '모집중',
      member_count: 4,
      monthly_fee: 20000,
      owner: { id: USERS.minsu, nickname: '민수' },
      my_status: null,
    });
  });

  test('로그인하면 내 가입 상태를 넣어 준다', async () => {
    const res = await request(app).get('/api/venues/1/clubs').set('Authorization', authHeader(USERS.minsu));
    expect(res.body.clubs.map((c) => c.my_status)).toEqual(['approved', 'approved']);
  });

  test('숫자가 아닌 ID는 400, 없거나 승인되지 않은 장소는 404', async () => {
    expect((await request(app).get('/api/venues/abc/clubs')).status).toBe(400);
    expect((await request(app).get('/api/venues/0/clubs')).status).toBe(400);
    expect((await request(app).get('/api/venues/9999/clubs')).status).toBe(404);
    const pending = await dbGet("SELECT id FROM venues WHERE name = '대기 장소'");
    expect((await request(app).get(`/api/venues/${pending.id}/clubs`)).status).toBe(404);
  });
});

describe('POST /api/venues (장소 제보)', () => {
  test('로그인하지 않으면 401', async () => {
    const res = await request(app).post('/api/venues').send(venueInput());
    expect(res.status).toBe(401);
  });

  test('지워진 계정의 토큰은 401', async () => {
    const res = await report(99999, venueInput({ name: '없는 사람 제보' }));
    expect(res.status).toBe(401);
  });

  test('제보하면 201, 요청에 status 를 넣어도 항상 승인 대기(pending)로 저장된다', async () => {
    const res = await report(USERS.donghyun, venueInput({ name: '제보 농구장', status: 'approved' }));
    expect(res.status).toBe(201);
    expect(res.body.venue).toMatchObject({ name: '제보 농구장', sport: '농구', status: 'pending' });
    const row = await dbGet('SELECT status, submitted_by FROM venues WHERE id = ?', [res.body.venue.id]);
    expect(row).toEqual({ status: 'pending', submitted_by: USERS.donghyun });
  });

  test('이름·주소·설명 앞뒤 공백을 지우고, 위경도는 소수점 6자리로 저장한다', async () => {
    const res = await report(
      USERS.donghyun,
      venueInput({ name: '  반올림 테스트장 ', address: ' 주소 2 ', description: ' 설명 ', lat: '37.12345678', lng: 127.98765432 })
    );
    expect(res.status).toBe(201);
    expect(res.body.venue).toMatchObject({
      name: '반올림 테스트장',
      address: '주소 2',
      description: '설명',
      lat: 37.123457,
      lng: 127.987654,
    });
  });

  test.each([
    ['이름이 1자', { name: '가' }, '장소 이름은 2~30자로 입력해 주세요.'],
    ['이름이 31자', { name: '가'.repeat(31) }, '장소 이름은 2~30자로 입력해 주세요.'],
    ['종목 없음', { sport: '' }, '장소의 종목을 선택해 주세요.'],
    ['없는 종목', { sport: '컬링' }, '장소의 종목을 선택해 주세요.'],
    ['위도 없음', { lat: undefined }, '지도에서 장소 위치를 선택해 주세요.'],
    ['경도가 빈 문자열', { lng: '' }, '지도에서 장소 위치를 선택해 주세요.'],
    ['위도가 숫자가 아님', { lat: 'abc' }, '지도에서 장소 위치를 선택해 주세요.'],
    ['국외 좌표(도쿄)', { lat: 35.68, lng: 139.76 }, '국내 위치만 등록할 수 있어요.'],
    ['국외 좌표(위도 범위 밖)', { lat: 40.1 }, '국내 위치만 등록할 수 있어요.'],
    ['주소 없음', { address: '   ' }, '주소는 1~100자로 입력해 주세요.'],
    ['주소 101자', { address: '가'.repeat(101) }, '주소는 1~100자로 입력해 주세요.'],
    ['설명 201자', { description: '가'.repeat(201) }, '장소 설명은 200자 이내로 입력해 주세요.'],
  ])('잘못된 입력은 400 — %s', async (_label, overrides, message) => {
    const res = await report(USERS.donghyun, venueInput({ name: '검증용 장소', ...overrides }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  test('비활성 종목으로는 제보할 수 없다 (400)', async () => {
    await dbRun("UPDATE sports SET is_active = 0 WHERE name = '기타'");
    const res = await report(USERS.donghyun, venueInput({ name: '비활성 종목장', sport: '기타' }));
    expect(res.status).toBe(400);
    await dbRun("UPDATE sports SET is_active = 1 WHERE name = '기타'");
  });

  test('근처(약 100m)에 같은 이름의 승인된 장소가 있으면 409', async () => {
    const res = await report(USERS.donghyun, venueInput({ name: '잠실 배드민턴 체육관', lat: 37.5155, lng: 127.0731 }));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('이미 등록된 장소예요.');
  });

  test('근처에 같은 이름으로 이미 제보된 장소가 있으면 409 (다른 사람이 제보해도)', async () => {
    const res = await report(USERS.yuna, venueInput({ name: '제보 농구장', lat: 37.4005 }));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('이미 제보되어 승인을 기다리고 있는 장소예요.');
  });

  test('같은 이름이라도 멀리 떨어져 있으면 새로 제보할 수 있다', async () => {
    const res = await report(USERS.yuna, venueInput({ name: '잠실 배드민턴 체육관', lat: 35.1, lng: 129.0 }));
    expect(res.status).toBe(201);
  });

  test('승인 대기 제보가 10개면 더 제보할 수 없다 (409)', async () => {
    const userId = USERS.seoyeon;
    for (let i = 0; i < 10; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const ok = await report(userId, venueInput({ name: `도배 테스트 ${i}`, lat: 36 + i * 0.01 }));
      expect(ok.status).toBe(201);
    }
    const res = await report(userId, venueInput({ name: '도배 테스트 10', lat: 36.5 }));
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('10개 이상');

    // 하나가 승인되면 다시 제보할 수 있다
    await dbRun("UPDATE venues SET status = 'approved' WHERE name = '도배 테스트 0'");
    const again = await report(userId, venueInput({ name: '도배 테스트 11', lat: 36.6 }));
    expect(again.status).toBe(201);
  });
});

describe('POST /api/clubs 의 새 장소(new_venue)', () => {
  const clubInput = (overrides = {}) => ({
    name: '새 장소 동호회',
    description: '새 장소에서 운동해요',
    max_members: 20,
    monthly_fee: 0,
    ...overrides,
  });
  const createClub = (userId, body) =>
    request(app).post('/api/clubs').set('Authorization', authHeader(userId)).send(body);

  test('새 장소는 승인 대기로 만들어지고 동호회가 그 장소에 속한다', async () => {
    const res = await createClub(USERS.donghyun, clubInput({ new_venue: venueInput({ name: '동호회용 새 장소' }) }));
    expect(res.status).toBe(201);
    const venue = await dbGet("SELECT id, status, submitted_by FROM venues WHERE name = '동호회용 새 장소'");
    expect(venue).toMatchObject({ status: 'pending', submitted_by: USERS.donghyun });
    const club = await dbGet("SELECT venue_id FROM clubs WHERE name = '새 장소 동호회'");
    expect(club.venue_id).toBe(venue.id);
  });

  test('새 장소 입력이 잘못되면 장소 제보와 같은 400 메시지', async () => {
    const res = await createClub(
      USERS.donghyun,
      clubInput({ name: '국외 동호회', new_venue: venueInput({ name: '국외 장소', lat: 35.68, lng: 139.76 }) })
    );
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('국내 위치만 등록할 수 있어요.');
  });

  test('근처에 같은 이름의 승인된 장소가 있으면 409와 그 장소를 알려 준다', async () => {
    const res = await createClub(
      USERS.donghyun,
      clubInput({ name: '중복 장소 동호회', new_venue: venueInput({ name: '반포 한강 농구장', lat: 37.5107, lng: 126.9961 }) })
    );
    expect(res.status).toBe(409);
    expect(res.body.existing_venue).toEqual({ id: 4, name: '반포 한강 농구장' });
  });

  test('근처에 같은 이름의 승인 대기 장소가 있으면 새로 만들지 않고 그 장소를 쓴다', async () => {
    const before = await dbGet("SELECT COUNT(*) AS cnt FROM venues WHERE name = '제보 농구장'");
    const res = await createClub(
      USERS.yuna,
      clubInput({ name: '대기 장소 재사용 동호회', new_venue: venueInput({ name: '제보 농구장', lat: 37.4003 }) })
    );
    expect(res.status).toBe(201);
    const after = await dbGet("SELECT COUNT(*) AS cnt FROM venues WHERE name = '제보 농구장'");
    expect(after.cnt).toBe(before.cnt);
    const club = await dbGet("SELECT venue_id FROM clubs WHERE name = '대기 장소 재사용 동호회'");
    const venue = await dbGet("SELECT id FROM venues WHERE name = '제보 농구장'");
    expect(club.venue_id).toBe(venue.id);
  });

  test('승인 대기 장소가 10개인 사람은 새 장소로 동호회를 만들 수 없다 (409)', async () => {
    // 서연은 위 테스트에서 승인 대기 제보가 10개다
    const res = await createClub(
      USERS.seoyeon,
      clubInput({ name: '한도 초과 동호회', new_venue: venueInput({ name: '한도 초과 장소', lat: 36.9 }) })
    );
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('10개 이상');
  });
});

describe('라우터 연결', () => {
  test('/api/venues 아래 없는 주소는 404', async () => {
    expect((await request(app).get('/api/venues/1/unknown')).status).toBe(404);
    expect((await request(app).delete('/api/venues/1')).status).toBe(404);
    expect((await request(app).get('/api/sports/1')).status).toBe(404);
  });
});

describe('지도 영역 GET /api/venues?bounds=', () => {
  // 샘플 장소 좌표: 1 잠실(37.5154,127.0730) 2 성수(37.5445,127.0557) 3 올팍(37.5206,127.1215)
  //                 4 반포(37.5106,126.9960) 5 마포(37.5636,126.9087) 6 강남(37.5000,127.0365)
  const get = (qs) => request(app).get(`/api/venues?${qs}`);

  test('영역 안의 승인된 장소만 돌려준다 (경계 포함)', async () => {
    const res = await get('bounds=37.50,127.03,37.55,127.08');
    expect(res.status).toBe(200);
    expect(res.body.map((v) => v.id)).toEqual([1, 2, 6]);
    expect(res.headers['x-venues-truncated']).toBeUndefined();
    // 동호회 목록도 예전처럼 붙는다
    expect(res.body[0].clubs.map((c) => c.name)).toEqual(expect.arrayContaining(['잠실 셔틀콕즈']));

    const edge = await get('bounds=37.5154,127.0730,37.5154,127.0730');
    expect(edge.body.map((v) => v.id)).toEqual([1]);
  });

  test('종목·검색어 필터와 함께 쓸 수 있다', async () => {
    expect((await get('bounds=37.4,126.8,37.6,127.2&sport=%EB%B0%B0%EB%93%9C%EB%AF%BC%ED%84%B4')).body.map((v) => v.id)).toEqual([
      1, 5,
    ]);
    expect((await get(`bounds=37.50,127.03,37.55,127.08&q=${encodeURIComponent('풋살')}`)).body.map((v) => v.id)).toEqual([2, 6]);
  });

  test('영역 밖이거나 승인 안 된 장소는 빠진다', async () => {
    await dbRun(
      "INSERT INTO venues (name, sport, address, lat, lng, status) VALUES ('영역 테스트 대기', '농구', '서울', 37.52, 127.05, 'pending')"
    );
    const res = await get('bounds=37.50,127.03,37.55,127.08');
    expect(res.body.map((v) => v.name)).not.toContain('영역 테스트 대기');
    expect((await get('bounds=35.0,129.0,35.2,129.2')).body).toEqual([]);
  });

  test('limit 를 넘으면 limit 개만 주고 X-Venues-Truncated 헤더를 붙인다', async () => {
    const res = await get('bounds=37.4,126.8,37.6,127.2&limit=2');
    expect(res.status).toBe(200);
    expect(res.body.map((v) => v.id)).toEqual([1, 2]);
    expect(res.headers['x-venues-truncated']).toBe('1');
    expect(res.headers['access-control-expose-headers']).toMatch(/X-Venues-Truncated/);
    const exact = await get('bounds=37.4,126.8,37.6,127.2&limit=6');
    expect(exact.body).toHaveLength(6);
    expect(exact.headers['x-venues-truncated']).toBeUndefined();
  });

  test('잘못된 bounds·limit 는 400', async () => {
    for (const qs of [
      'bounds=',
      'bounds=37.5,127.0,37.6',
      'bounds=a,b,c,d',
      'bounds=37.6,127.0,37.5,127.1', // 남서가 북동보다 북쪽
      'bounds=37.5,127.1,37.6,127.0', // 남서가 북동보다 동쪽
      'bounds=-91,0,0,0',
      'bounds=0,0,0,181',
      'bounds=37.5,127,37.6,127.1&limit=0',
      'bounds=37.5,127,37.6,127.1&limit=501',
      'limit=abc',
    ]) {
      const res = await get(qs);
      expect([qs, res.status]).toEqual([qs, 400]);
    }
  });

  test('bounds 없이 부르면 예전처럼 승인된 장소 전부', async () => {
    const res = await request(app).get('/api/venues');
    const { n } = await dbGet("SELECT COUNT(*) AS n FROM venues WHERE status = 'approved'");
    expect(res.body).toHaveLength(n);
    expect(res.body.map((v) => v.id)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6]));
    expect(res.headers['x-venues-truncated']).toBeUndefined();
  });
});

describe('가까운 순 GET /api/venues?near=', () => {
  // 샘플 장소 좌표는 위 '지도 영역' 테스트 주석 참고. 기준점은 1 잠실 장소 좌표.
  const get = (qs) => request(app).get(`/api/venues?${qs}`);
  const JAMSIL = '37.5154,127.0730';

  /** 하버사인 거리(km) — API 의 평면 근사와 비교용 */
  function haversineKm(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const h =
      Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  test('가까운 순으로 정렬하고 distance_km 를 붙인다', async () => {
    const res = await get(`near=${JAMSIL}`);
    expect(res.status).toBe(200);
    // 서울 밖 샘플 장소는 그 뒤에 온다
    expect(res.body.map((v) => v.id).slice(0, 6)).toEqual([1, 2, 6, 3, 4, 5]);
    expect(res.body[0].distance_km).toBe(0);
    const ds = res.body.map((v) => v.distance_km);
    expect([...ds].sort((a, b) => a - b)).toEqual(ds);
    // 평면 근사지만 하버사인과 1% 안쪽으로 맞는다
    for (const v of res.body) {
      const exact = haversineKm({ lat: 37.5154, lng: 127.073 }, v);
      expect(Math.abs(v.distance_km - exact)).toBeLessThan(Math.max(0.02, exact * 0.01));
    }
    // 동호회 목록·종목 목록도 그대로 붙는다
    expect(res.body[0].clubs.map((c) => c.name)).toEqual(expect.arrayContaining(['잠실 셔틀콕즈']));
    expect(res.body[0].sports[0]).toBe(res.body[0].sport);
  });

  test('near 를 안 보내면 distance_km 가 없다 (예전 응답 그대로)', async () => {
    const res = await get('bounds=37.4,126.8,37.6,127.2');
    expect(res.body[0]).not.toHaveProperty('distance_km');
  });

  test('검색어·종목·limit 와 함께 쓸 수 있다 (장소 고르기 화면)', async () => {
    const q = await get(`near=${JAMSIL}&q=${encodeURIComponent('풋살')}`);
    expect(q.body.map((v) => v.id)).toEqual([2, 6]);
    const sport = await get(`near=37.5636,126.9087&sport=${encodeURIComponent('배드민턴')}`); // 마포 기준
    expect(sport.body.map((v) => v.id)).toEqual([5, 1]);

    const limited = await get(`near=${JAMSIL}&limit=2`);
    expect(limited.body.map((v) => v.id)).toEqual([1, 2]);
    expect(limited.headers['x-venues-truncated']).toBe('1');
  });

  test('limit 를 안 주면 300곳까지만 준다', async () => {
    const values = [];
    for (let i = 0; i < 305; i += 1) values.push(`('근처 테스트 ${i}', '농구', '서울', ${37.6 + i * 0.0001}, 127.2, 'approved')`);
    await dbRun(`INSERT INTO venues (name, sport, address, lat, lng, status) VALUES ${values.join(',')}`);
    const res = await get('near=37.6,127.2');
    expect(res.body).toHaveLength(300);
    expect(res.headers['x-venues-truncated']).toBe('1');
    expect(res.body[0].name).toBe('근처 테스트 0');
  });

  test('잘못된 near 는 400', async () => {
    for (const qs of ['near=', 'near=37.5', 'near=a,b', 'near=37.5,127,1', 'near=91,127', 'near=37.5,-181']) {
      const res = await get(qs);
      expect([qs, res.status]).toEqual([qs, 400]);
    }
  });
});

describe('GET /api/venues/:venueId/clubs 의 장소 좌표', () => {
  test('장소 화면이 내 동네에서의 거리를 보여 줄 수 있게 위도·경도를 준다', async () => {
    const res = await request(app).get('/api/venues/1/clubs');
    const row = await dbGet('SELECT lat, lng FROM venues WHERE id = 1');
    expect(res.body.venue).toMatchObject({ lat: row.lat, lng: row.lng });
  });
});
