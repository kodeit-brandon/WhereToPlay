/**
 * 관리자 기능 동작 테스트 (접근 권한은 adminAccess.test.js)
 *   - 장소 제보 → 승인·반려 → 지도(공개 API) 노출 여부
 *   - 관리자 권한 부여·해제와 예외(본인 해제 400, 잘못된 값 400, 없는 회원 404)
 *   - 장소·동호회·종목 삭제의 안전장치(쓰는 곳이 있으면 409)와 함께 지워지는 범위
 *
 * 샘플 데이터: 장소 1~6 모두 승인됨, 4번 장소(반포 한강 농구장)에 동호회 4번(반포 3on3),
 *              종목 9번(달리기)은 쓰는 장소가 없다. 관리자는 7번 한 명.
 */
const request = require('supertest');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let dbGet;
let close;

beforeAll(() => {
  ({ app, dbGet, close } = loadTestServer());
});

afterAll(() => close());

const as = (req, userId) => req.set('Authorization', authHeader(userId));
const admin = (req) => as(req, USERS.admin);

/** 사용자가 장소를 제보한다 (항상 pending) */
const report = (userId, name, lat = 37.55, lng = 127.0) =>
  as(request(app).post('/api/venues'), userId).send({ name, sport: '배드민턴', address: '서울 어딘가 1', lat, lng });

const publicVenueIds = async () => (await request(app).get('/api/venues')).body.map((v) => v.id);

describe('장소 승인·반려', () => {
  let firstId;
  let secondId;

  beforeAll(async () => {
    const a = await report(USERS.yuna, '테스트 제보 체육관 A', 37.55, 127.0);
    const b = await report(USERS.donghyun, '테스트 제보 체육관 B', 37.56, 127.01);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    firstId = a.body.venue.id;
    secondId = b.body.venue.id;
  });

  test('제보된 장소는 승인 대기이고 지도·장소 상세에 나오지 않는다', async () => {
    expect((await dbGet('SELECT status FROM venues WHERE id = ?', [firstId])).status).toBe('pending');
    expect(await publicVenueIds()).not.toContain(firstId);
    expect((await request(app).get(`/api/venues/${firstId}/clubs`)).status).toBe(404);
  });

  test('승인 대기 목록은 먼저 들어온 제보부터, 제보자 정보와 함께 보인다', async () => {
    const res = await admin(request(app).get('/api/admin/venues?status=pending'));
    expect(res.status).toBe(200);
    expect(res.body.venues.map((v) => v.id)).toEqual([firstId, secondId]);
    expect(res.body.venues[0].submitted_by).toMatchObject({ id: USERS.yuna });
    expect(res.body.counts).toMatchObject({ pending: 2, approved: 6 });
  });

  test('관리자가 승인하면 지도에 나온다', async () => {
    const res = await admin(request(app).put(`/api/admin/venues/${firstId}`)).send({ status: 'approved' });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('장소를 승인했습니다.');
    expect(res.body.venue.status).toBe('approved');
    expect(await publicVenueIds()).toContain(firstId);
    expect((await request(app).get(`/api/venues/${firstId}/clubs`)).status).toBe(200);
  });

  test('관리자가 반려하면 지도에 나오지 않는다', async () => {
    const res = await admin(request(app).put(`/api/admin/venues/${secondId}`)).send({ status: 'rejected' });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('장소를 반려했습니다.');
    expect(await publicVenueIds()).not.toContain(secondId);
  });

  test('승인했던 장소를 반려하면 지도에서 다시 사라진다', async () => {
    await admin(request(app).put(`/api/admin/venues/${firstId}`)).send({ status: 'rejected' });
    expect(await publicVenueIds()).not.toContain(firstId);
  });

  test('잘못된 상태 값·빈 요청·잘못된 ID는 400, 없는 장소는 404', async () => {
    expect((await admin(request(app).put(`/api/admin/venues/${firstId}`)).send({ status: 'deleted' })).status).toBe(400);
    expect((await admin(request(app).put(`/api/admin/venues/${firstId}`)).send({})).status).toBe(400);
    expect((await admin(request(app).put('/api/admin/venues/abc')).send({ status: 'approved' })).status).toBe(400);
    expect((await admin(request(app).put('/api/admin/venues/9999')).send({ status: 'approved' })).status).toBe(404);
    expect((await admin(request(app).get('/api/admin/venues?status=unknown'))).status).toBe(400);
  });

  test('정보 수정도 제보와 같은 규칙으로 검증한다 (국외 좌표 400)', async () => {
    const res = await admin(request(app).put('/api/admin/venues/1')).send({ lat: 10, lng: 10 });
    expect(res.status).toBe(400);
    expect((await dbGet('SELECT lat FROM venues WHERE id = 1')).lat).toBeCloseTo(37.5154);
  });
});

describe('관리자 권한 부여·해제 PUT /api/admin/users/:id/admin', () => {
  const setAdmin = (targetId, value, byId = USERS.admin) =>
    as(request(app).put(`/api/admin/users/${targetId}/admin`), byId).send({ is_admin: value });
  const isAdmin = async (id) => (await dbGet('SELECT is_admin FROM users WHERE id = ?', [id])).is_admin === 1;

  test('관리자는 본인 권한을 해제할 수 없다 (400)', async () => {
    const res = await setAdmin(USERS.admin, false);
    expect(res.status).toBe(400);
    expect(await isAdmin(USERS.admin)).toBe(true);
  });

  test('is_admin 이 true/false 가 아니면 400, 없는 회원 404, 잘못된 ID 400', async () => {
    expect((await setAdmin(USERS.minsu, 'yes')).status).toBe(400);
    expect((await setAdmin(USERS.minsu, 1)).status).toBe(400);
    expect((await admin(request(app).put(`/api/admin/users/${USERS.minsu}/admin`)).send({})).status).toBe(400);
    expect((await setAdmin(9999, true)).status).toBe(404);
    expect((await setAdmin('abc', true)).status).toBe(400);
    expect(await isAdmin(USERS.minsu)).toBe(false);
  });

  test('권한을 부여받은 회원은 바로 관리자 API를 쓸 수 있다', async () => {
    expect((await as(request(app).get('/api/admin/stats'), USERS.minsu)).status).toBe(403);
    const res = await setAdmin(USERS.minsu, true);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: USERS.minsu, is_admin: true });
    expect((await as(request(app).get('/api/admin/stats'), USERS.minsu)).status).toBe(200);
  });

  test('관리자 목록에 반영된다', async () => {
    const res = await admin(request(app).get('/api/admin/users?q=민수'));
    expect(res.body.users).toEqual([expect.objectContaining({ id: USERS.minsu, is_admin: true })]);
  });

  test('새 관리자도 본인 권한은 해제할 수 없지만, 다른 관리자의 권한은 해제할 수 있다', async () => {
    expect((await setAdmin(USERS.minsu, false, USERS.minsu)).status).toBe(400);
    expect((await setAdmin(USERS.admin, false, USERS.minsu)).status).toBe(200);
    expect(await isAdmin(USERS.admin)).toBe(false);
    // 권한이 해제된 기존 관리자는 바로 막힌다
    expect((await as(request(app).get('/api/admin/stats'), USERS.admin)).status).toBe(403);
    // 원래대로 돌려 둔다 (민수가 관리자 7번에게 다시 부여, 관리자 7번이 민수 해제)
    expect((await setAdmin(USERS.admin, true, USERS.minsu)).status).toBe(200);
    expect((await setAdmin(USERS.minsu, false)).status).toBe(200);
  });

  test('관리자가 한 명만 남으면 아무도 그 권한을 해제할 수 없다', async () => {
    // 요청자는 항상 관리자이고 본인 해제는 400 이므로, 남은 한 명은 해제할 길이 없다
    expect((await dbGet('SELECT COUNT(*) AS n FROM users WHERE is_admin = 1')).n).toBe(1);
    expect((await setAdmin(USERS.admin, false)).status).toBe(400);
    expect(await isAdmin(USERS.admin)).toBe(true);
  });
});

describe('삭제 안전장치', () => {
  test('동호회가 있는 장소는 그냥 지우면 409, force=true 면 동호회·일정까지 함께 삭제', async () => {
    const blocked = await admin(request(app).delete('/api/admin/venues/4'));
    expect(blocked.status).toBe(409);
    expect(blocked.body.club_count).toBe(1);
    expect(await dbGet('SELECT id FROM clubs WHERE id = 4')).toBeTruthy();

    const res = await admin(request(app).delete('/api/admin/venues/4?force=true'));
    expect(res.status).toBe(200);
    expect(res.body.deleted_clubs).toBe(1);
    expect(await dbGet('SELECT id FROM venues WHERE id = 4')).toBeUndefined();
    expect(await dbGet('SELECT id FROM clubs WHERE id = 4')).toBeUndefined();
    expect((await dbGet('SELECT COUNT(*) AS n FROM club_members WHERE club_id = 4')).n).toBe(0);
    // 다른 장소·동호회는 그대로
    expect((await dbGet('SELECT COUNT(*) AS n FROM clubs')).n).toBe(7);
  });

  test('관리자가 동호회를 지우면 회원·일정·투표·채팅방이 함께 지워지고 장소는 남는다', async () => {
    const res = await admin(request(app).delete('/api/admin/clubs/2'));
    expect(res.status).toBe(200);
    for (const table of ['club_members', 'schedules', 'chat_rooms', 'club_roles', 'ledgers']) {
      expect((await dbGet(`SELECT COUNT(*) AS n FROM ${table} WHERE club_id = 2`)).n).toBe(0);
    }
    expect(
      (await dbGet('SELECT COUNT(*) AS n FROM rsvps r LEFT JOIN schedules s ON s.id = r.schedule_id WHERE s.id IS NULL')).n
    ).toBe(0);
    expect(await dbGet('SELECT id FROM venues WHERE id = 2')).toBeTruthy();
    expect((await admin(request(app).delete('/api/admin/clubs/2'))).status).toBe(404);
  });

  test('장소가 쓰는 종목은 삭제할 수 없고(409), 쓰는 곳이 없으면 삭제된다', async () => {
    const blocked = await admin(request(app).delete('/api/admin/sports/1'));
    expect(blocked.status).toBe(409);
    expect(blocked.body.can_deactivate).toBe(true);
    expect(await dbGet('SELECT id FROM sports WHERE id = 1')).toBeTruthy();

    expect((await admin(request(app).delete('/api/admin/sports/9'))).status).toBe(200);
    expect(await dbGet('SELECT id FROM sports WHERE id = 9')).toBeUndefined();
  });

  test('종목 이름을 바꾸면 장소의 종목명도 함께 바뀐다, 중복 이름은 409', async () => {
    expect((await admin(request(app).put('/api/admin/sports/2')).send({ name: '배드민턴' })).status).toBe(409);
    const res = await admin(request(app).put('/api/admin/sports/2')).send({ name: '실내풋살' });
    expect(res.status).toBe(200);
    expect(res.body.synced_venues).toBe(2);
    expect((await dbGet("SELECT COUNT(*) AS n FROM venues WHERE sport = '풋살'")).n).toBe(0);
    expect((await dbGet("SELECT COUNT(*) AS n FROM venues WHERE sport = '실내풋살'")).n).toBe(2);
  });

  test('비활성 종목은 공개 종목 목록에서 빠지지만 관리자 목록에는 남는다', async () => {
    expect((await admin(request(app).put('/api/admin/sports/10')).send({ is_active: false })).status).toBe(200);
    const pub = await request(app).get('/api/sports');
    expect(pub.body.map((s) => s.id)).not.toContain(10);
    const all = await admin(request(app).get('/api/admin/sports'));
    expect(all.body.sports.find((s) => s.id === 10)).toMatchObject({ is_active: false });
  });
});

describe('가져온 체육시설이 많을 때의 관리자 장소 화면', () => {
  const longName = '내수생활체육공원(체육관,축구장,그라운드골프장,족구장,암벽장,야구장)'; // 실제 공공 데이터의 이름(30자 초과)

  test('이름이 30자를 넘는 가져온 장소도 다른 칸을 고쳐 저장할 수 있다', async () => {
    const { id } = await dbGet(
      `INSERT INTO venues (name, sport, address, lat, lng, status, source, source_id)
       VALUES (?, '축구', '충북 청주시', 36.7, 127.5, 'approved', 'public_facility_open', 'test-long') RETURNING id`,
      [longName]
    );
    // 관리자 수정 화면은 모든 칸을 함께 보낸다
    const body = { name: longName, sport: '축구', address: '충북 청주시', lat: 36.7, lng: 127.5, phone: '043-000-0000', description: null };
    const res = await admin(request(app).put(`/api/admin/venues/${id}`)).send(body);
    expect([res.status, res.body.error]).toEqual([200, undefined]);
    expect(res.body.venue).toMatchObject({ name: longName, phone: '043-000-0000' });
    const tooLong = await admin(request(app).put(`/api/admin/venues/${id}`)).send({ name: '가'.repeat(61) });
    expect(tooLong.status).toBe(400);
  });

  test('사용자 제보의 장소 이름은 그대로 30자까지다', async () => {
    const res = await report(USERS.minsu, '가'.repeat(31));
    expect(res.status).toBe(400);
  });

  test('검색어(q)는 제보자 닉네임으로도 찾는다', async () => {
    const reported = await report(USERS.yuna, '제보자 검색 체육관', 37.31, 127.31);
    expect(reported.status).toBe(201);
    const { nickname } = await dbGet('SELECT nickname FROM users WHERE id = ?', [USERS.yuna]);
    const res = await admin(request(app).get(`/api/admin/venues?status=pending&q=${encodeURIComponent(nickname)}`));
    expect(res.body.venues.map((v) => v.name)).toContain('제보자 검색 체육관');
  });
});
