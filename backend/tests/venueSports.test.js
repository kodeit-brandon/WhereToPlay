/**
 * 한 장소에 여러 종목(venue_sports) + 중복 방지 출처 칸(venues.source, source_id) 테스트
 * migrations/002_venue_sports_and_source.sql
 *
 * 샘플 장소(setup_db.js): 5 마포 구민 체육센터 = 대표 종목 배드민턴 + 추가 종목 탁구
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let dbGet;
let dbAll;
let dbRun;
let close;

beforeAll(() => {
  ({ app, dbGet, dbAll, dbRun, close } = loadTestServer());
});

afterAll(() => close());

const admin = (req) => req.set('Authorization', authHeader(USERS.admin));
const sportsOf = async (venueId) =>
  (await dbAll('SELECT sport FROM venue_sports WHERE venue_id = ? ORDER BY sport', [venueId])).map((r) => r.sport);

describe('장소 목록·상세의 sports', () => {
  test('모든 장소가 sports 배열을 주고, 대표 종목이 맨 앞이다', async () => {
    const res = await request(app).get('/api/venues');
    expect(res.status).toBe(200);
    res.body.forEach((v) => expect(v.sports[0]).toBe(v.sport));
    const mapo = res.body.find((v) => v.id === 5);
    expect(mapo.sports).toEqual(['배드민턴', '탁구']);
  });

  test('추가 종목으로 걸러도 그 장소가 나온다 (sport=탁구)', async () => {
    const res = await request(app).get(`/api/venues?sport=${encodeURIComponent('탁구')}`);
    expect(res.body.map((v) => v.id)).toEqual([5]);
    // 대표 종목으로도 그대로 걸린다
    const badminton = await request(app).get(`/api/venues?sport=${encodeURIComponent('배드민턴')}`);
    expect(badminton.body.map((v) => v.id).sort()).toEqual([1, 5]);
  });

  test('장소 메뉴판(GET /api/venues/:id/clubs)에도 sports 가 있다', async () => {
    const res = await request(app).get('/api/venues/5/clubs');
    expect(res.body.venue.sports).toEqual(['배드민턴', '탁구']);
  });
});

describe('대표 종목과 연결 표 맞추기 (트리거)', () => {
  test('새 장소를 넣으면 대표 종목이 연결 표에 자동으로 들어간다', async () => {
    const { lastID } = await dbRun(
      "INSERT INTO venues (name, sport, address, lat, lng, status) VALUES ('트리거 체육관', '농구', '서울 어딘가', 37.4, 127.0, 'approved')"
    );
    expect(await sportsOf(lastID)).toEqual(['농구']);
    await dbRun('DELETE FROM venues WHERE id = ?', [lastID]);
    expect(await sportsOf(lastID)).toEqual([]); // 장소를 지우면 연결도 지워진다
  });

  test('관리자가 대표 종목을 바꾸면 예전 대표 종목 줄만 바뀌고 추가 종목은 남는다', async () => {
    const res = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '농구' });
    expect(res.status).toBe(200);
    expect(res.body.venue.sport).toBe('농구');
    expect(await sportsOf(5)).toEqual(['농구', '탁구']);
    await admin(request(app).put('/api/admin/venues/5')).send({ sport: '배드민턴' });
    expect(await sportsOf(5)).toEqual(['배드민턴', '탁구']);
  });

  test('이미 하는 종목 중에서 대표만 바꾸면 예전 대표 종목도 추가 종목으로 남는다', async () => {
    // 가져온 실내 체육관은 배드민턴(대표) + 농구다. 대표를 농구로 바꿔도 배드민턴 검색에서 빠지면 안 된다
    const res = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '탁구' });
    expect(res.status).toBe(200);
    expect(res.body.venue).toMatchObject({ sport: '탁구', sports: ['탁구', '배드민턴'] });
    const back = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '배드민턴' });
    expect(back.body.venue.sports).toEqual(['배드민턴', '탁구']);
    // sports 를 함께 보내면 보낸 목록을 그대로 따른다
    const replaced = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '탁구', sports: [] });
    expect(replaced.body.venue.sports).toEqual(['탁구']);
    await admin(request(app).put('/api/admin/venues/5')).send({ sport: '배드민턴', sports: ['탁구'] });
  });
});

describe('관리자 PUT /api/admin/venues/:id 의 sports', () => {
  test('수정 화면처럼 대표 종목과 목록을 함께 보내면 둘 다 보낸 대로 바뀐다', async () => {
    const before = await dbGet('SELECT sport FROM venues WHERE id = 5');
    expect(before.sport).toBe('배드민턴');
    // 대표를 새 종목으로 바꾸면서 예전 대표는 추가 종목으로 남긴다
    const kept = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '농구', sports: ['배드민턴', '농구'] });
    expect(kept.status).toBe(200);
    expect(kept.body.venue).toMatchObject({ sport: '농구', sports: ['농구', '배드민턴'] });
    // 대표도 바꾸고 예전 종목은 뺀다
    const swapped = await admin(request(app).put('/api/admin/venues/5')).send({ sport: '탁구', sports: ['탁구', '축구'] });
    expect(swapped.body.venue).toMatchObject({ sport: '탁구', sports: ['탁구', '축구'] });
    await admin(request(app).put('/api/admin/venues/5')).send({ sport: '배드민턴', sports: ['배드민턴', '탁구'] });
    expect(await sportsOf(5)).toEqual(['배드민턴', '탁구']);
  });

  test('종목 목록을 통째로 바꾼다 (대표 종목은 빠져 있어도 남는다)', async () => {
    const res = await admin(request(app).put('/api/admin/venues/4')).send({ sports: ['배구', '배구', ' 축구 '] });
    expect(res.status).toBe(200);
    expect(res.body.venue.sports).toEqual(['농구', '축구', '배구']); // 대표 종목 먼저, 나머지는 종목 순서
    const cleared = await admin(request(app).put('/api/admin/venues/4')).send({ sports: [] });
    expect(cleared.body.venue.sports).toEqual(['농구']);
  });

  test('없는 종목·배열이 아닌 값·너무 많은 종목은 400 이고 아무것도 바뀌지 않는다', async () => {
    const before = await sportsOf(1);
    const unknown = await admin(request(app).put('/api/admin/venues/1')).send({ sports: ['스쿼시'] });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toContain('스쿼시');
    const notArray = await admin(request(app).put('/api/admin/venues/1')).send({ sports: '농구' });
    expect(notArray.status).toBe(400);
    const many = await admin(request(app).put('/api/admin/venues/1')).send({
      sports: ['풋살', '축구', '농구', '테니스', '배구', '야구', '탁구', '달리기', '클라이밍', '기타'],
    });
    expect(many.status).toBe(400);
    expect(await sportsOf(1)).toEqual(before);
  });

  test('관리자 장소 응답에 출처 칸(source, source_id)이 있다', async () => {
    const res = await admin(request(app).get('/api/admin/venues/1'));
    expect(res.body.venue).toMatchObject({ source: null, source_id: null, sports: ['배드민턴'] });
  });
});

describe('종목 이름 바꾸기·삭제와 연결 표', () => {
  test('종목 이름을 바꾸면 추가 종목으로 쓰는 장소도 함께 바뀐다', async () => {
    const sport = await dbGet("SELECT id FROM sports WHERE name = '탁구'");
    const res = await admin(request(app).put(`/api/admin/sports/${sport.id}`)).send({ name: '핑퐁' });
    expect(res.status).toBe(200);
    expect(res.body.synced_venues).toBe(1);
    expect(await sportsOf(5)).toEqual(['배드민턴', '핑퐁']);
    await admin(request(app).put(`/api/admin/sports/${sport.id}`)).send({ name: '탁구' });
    expect(await sportsOf(5)).toEqual(['배드민턴', '탁구']);
  });

  test('추가 종목으로만 쓰여도 장소 수에 세고, 삭제는 막는다', async () => {
    const list = await admin(request(app).get('/api/admin/sports'));
    expect(list.body.sports.find((s) => s.name === '탁구').venue_count).toBe(1);
    const sport = await dbGet("SELECT id FROM sports WHERE name = '탁구'");
    const res = await admin(request(app).delete(`/api/admin/sports/${sport.id}`));
    expect(res.status).toBe(409);
  });
});

describe('출처 칸으로 중복 막기', () => {
  const insert = (sourceId) =>
    dbRun(
      `INSERT INTO venues (name, sport, address, lat, lng, status, source, source_id)
       VALUES ('공공 체육관', '배구', '서울 어딘가', 37.45, 127.05, 'approved', 'test_source', ?)`,
      [sourceId]
    );

  test('같은 출처·번호는 한 번만 넣을 수 있고, 출처 없는 장소는 몇 개든 된다', async () => {
    await insert('A-1');
    await expect(insert('A-1')).rejects.toMatchObject({ code: '23505' });
    await insert('A-2');
    const rows = await dbAll("SELECT source_id FROM venues WHERE source = 'test_source' ORDER BY source_id");
    expect(rows.map((r) => r.source_id)).toEqual(['A-1', 'A-2']);
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM venues WHERE source IS NULL')).cnt).toBeGreaterThan(1);
    await dbRun("DELETE FROM venues WHERE source = 'test_source'");
  });

  test('출처 없이 번호만 넣을 수는 없다', async () => {
    await expect(
      dbRun(
        "INSERT INTO venues (name, sport, address, lat, lng, source_id) VALUES ('x', '배구', 'y', 37.4, 127.0, 'B-1')"
      )
    ).rejects.toMatchObject({ code: '23514' });
  });
});
