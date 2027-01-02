/**
 * 동호회 급구 테스트 (2026-12-18, 1차 서버)
 *   일정의 급구 인원(guest_slots) 설정 — POST/PUT /api/clubs/:clubId/schedules, /api/schedules/:id
 *   GET    /api/schedules/:id/guest
 *   POST   /api/schedules/:id/guest-applications
 *   DELETE /api/schedules/:id/guest-applications/me
 *   GET    /api/schedules/:id/guest-applications
 *   PUT    /api/schedules/:id/guest-applications/:guestId
 *   DELETE /api/schedules/:id/guest-applications/:guestId (2027-01-02)
 *   GET    /api/users/me/schedules 에 확정된 급구 일정 (2026-12-20, 3차)
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 부회장 현우, 총무 서연(일정 관리만), 일반 회원 유나, 가입 대기 지영.
 * 동현(5)과 서비스 관리자(7)는 동호회 1 회원이 아니다. 동호회 3 회장은 현우.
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

const pad2 = (n) => String(n).padStart(2, '0');
/** 지금부터 dayOffset 일 뒤의 현지 시각 'YYYY-MM-DD HH:MM' */
function localAfter(dayOffset, hours = 0) {
  const d = new Date(Date.now() + dayOffset * 86400000 + hours * 3600000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
const createSchedule = (clubId, body, userId = USERS.minsu) =>
  as(request(app).post(`/api/clubs/${clubId}/schedules`).send(body), userId);
const updateSchedule = (id, body, userId = USERS.minsu) => as(request(app).put(`/api/schedules/${id}`).send(body), userId);
const detail = (id, userId) => as(request(app).get(`/api/schedules/${id}`), userId);
const guestInfo = (id, userId) => as(request(app).get(`/api/schedules/${id}/guest`), userId);
const apply = (id, body, userId) => as(request(app).post(`/api/schedules/${id}/guest-applications`).send(body || {}), userId);
const cancel = (id, userId) => as(request(app).delete(`/api/schedules/${id}/guest-applications/me`), userId);
const listApps = (id, userId, status) =>
  as(request(app).get(`/api/schedules/${id}/guest-applications${status ? `?status=${status}` : ''}`), userId);
const decide = (id, guestId, status, userId = USERS.minsu) =>
  as(request(app).put(`/api/schedules/${id}/guest-applications/${guestId}`).send({ status }), userId);
const removeGuest = (id, guestId, userId = USERS.minsu) =>
  as(request(app).delete(`/api/schedules/${id}/guest-applications/${guestId}`), userId);
const rsvp = (id, response, userId) => as(request(app).post(`/api/schedules/${id}/rsvp`).send({ response }), userId);

let seq = 0;
/** 동호회 1에 급구 일정을 API로 만들고 id 를 돌려준다 */
async function newGuestSchedule({ guestSlots = 2, capacity = 10, days = 3 } = {}) {
  seq += 1;
  const res = await createSchedule(1, {
    title: `급구 테스트 ${seq}`,
    start_at: localAfter(days),
    capacity,
    guest_slots: guestSlots,
  });
  expect(res.status).toBe(201);
  return res.body.schedule.id;
}

/** 시간 조건을 시험할 일정을 DB에 바로 넣는다 (지난 일정·투표 마감 일정) */
async function insertRaw({ startOffsetDays, deadlineOffsetDays = null, guestSlots = 2 }) {
  seq += 1;
  const title = `급구 직접 ${seq}`;
  const toSec = (v) => `${v}:00`;
  await dbRun(
    `INSERT INTO schedules (club_id, venue_id, created_by, title, start_at, capacity, fee, rsvp_deadline, guest_slots)
     VALUES (1, 1, 1, ?, ?, 10, 0, ?, ?)`,
    [
      title,
      toSec(localAfter(startOffsetDays)),
      deadlineOffsetDays == null ? null : toSec(localAfter(deadlineOffsetDays)),
      guestSlots,
    ]
  );
  return (await dbGet('SELECT id FROM schedules WHERE title = ?', [title])).id;
}

const guestRow = (scheduleId, userId) =>
  dbGet('SELECT id, status, decided_by FROM schedule_guests WHERE schedule_id = ? AND user_id = ?', [scheduleId, userId]);

describe('일정에 급구 인원 정하기', () => {
  test('일정 등록 때 guest_slots 를 주면 급구 일정이 되고, 생략하면 급구가 아니다', async () => {
    const id = await newGuestSchedule({ guestSlots: 3 });
    const res = await detail(id, USERS.yuna);
    expect(res.status).toBe(200);
    expect(res.body.schedule.guest).toEqual({ slots: 3, approved: 0, pending: 0, open: true });
    expect(res.body.schedule.counts).toEqual({ attend: 0, maybe: 0, absent: 0 });
    expect(res.body.schedule.attendees.guests).toEqual([]);

    const plain = await createSchedule(1, { title: '그냥 일정', start_at: localAfter(4) });
    expect(plain.status).toBe(201);
    expect(plain.body.schedule.guest).toEqual({ slots: null, approved: 0, pending: 0, open: false });
  });

  test('급구 인원은 1~99, 정원 이하만 된다', async () => {
    const base = { title: '검사', start_at: localAfter(3), capacity: 5 };
    expect((await createSchedule(1, { ...base, guest_slots: 0 })).status).toBe(400);
    expect((await createSchedule(1, { ...base, guest_slots: 100 })).status).toBe(400);
    expect((await createSchedule(1, { ...base, guest_slots: 'abc' })).status).toBe(400);
    expect((await createSchedule(1, { ...base, guest_slots: 2.5 })).status).toBe(400);
    const over = await createSchedule(1, { ...base, guest_slots: 6 });
    expect(over.status).toBe(400);
    expect(over.body.error).toContain('정원');
    expect((await createSchedule(1, { ...base, capacity: null, guest_slots: 50 })).status).toBe(201);
  });

  test('일정 관리 권한이 없으면 급구도 켤 수 없다 (일정 등록 권한 그대로)', async () => {
    const res = await createSchedule(1, { title: '회원이 만든 급구', start_at: localAfter(3), guest_slots: 2 }, USERS.yuna);
    expect(res.status).toBe(403);
  });

  test('수정할 때 guest_slots 키가 없으면 그대로, null 이면 급구를 끈다', async () => {
    const id = await newGuestSchedule({ guestSlots: 2 });
    const body = { title: '이름만 바꿈', start_at: localAfter(3), capacity: 10 };
    const kept = await updateSchedule(id, body);
    expect(kept.status).toBe(200);
    expect(kept.body.schedule.guest.slots).toBe(2);

    const changed = await updateSchedule(id, { ...body, guest_slots: 4 });
    expect(changed.body.schedule.guest.slots).toBe(4);

    const off = await updateSchedule(id, { ...body, guest_slots: null });
    expect(off.status).toBe(200);
    expect(off.body.schedule.guest.slots).toBeNull();
    expect(off.body.schedule.guest.open).toBe(false);
  });

  test('정원을 줄여 기존 급구 인원보다 작아지면 400', async () => {
    const id = await newGuestSchedule({ guestSlots: 4, capacity: 10 });
    const res = await updateSchedule(id, { title: '정원 줄이기', start_at: localAfter(3), capacity: 3 });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('게스트 인원');
  });
});

describe('급구 안내 GET /api/schedules/:id/guest', () => {
  test('로그인하지 않으면 401, 잘못된 ID 400, 없는 일정 404', async () => {
    const id = await newGuestSchedule();
    expect((await guestInfo(id)).status).toBe(401);
    expect((await guestInfo('abc', USERS.donghyun)).status).toBe(400);
    expect((await guestInfo(999999, USERS.donghyun)).status).toBe(404);
  });

  test('급구하지 않는 일정은 비회원에게 404 (일정을 드러내지 않는다)', async () => {
    const plain = await createSchedule(1, { title: '회원 전용', start_at: localAfter(5) });
    const res = await guestInfo(plain.body.schedule.id, USERS.donghyun);
    expect(res.status).toBe(404);
    expect(res.body.schedule).toBeUndefined();
  });

  test('급구 일정은 비회원에게 제목·시간·장소·인원만 보여 주고, 설명·참석자 명단은 없다', async () => {
    seq += 1;
    const created = await createSchedule(1, {
      title: `안내 확인 ${seq}`,
      start_at: localAfter(3),
      capacity: 8,
      fee: 5000,
      guest_slots: 2,
      description: '회원에게만 보이는 설명',
    });
    const id = created.body.schedule.id;
    await rsvp(id, 'attend', USERS.yuna);

    const res = await guestInfo(id, USERS.donghyun);
    expect(res.status).toBe(200);
    expect(res.body.is_member).toBe(false);
    expect(res.body.my_application).toBeNull();
    const s = res.body.schedule;
    expect(s).toMatchObject({
      id,
      fee: 5000,
      capacity: 8,
      guest_slots: 2,
      guest_count: 0,
      attend_count: 1,
      guest_open: true,
      closed_reason: null,
      club: { id: 1 },
    });
    expect(s.venue.name).toBeTruthy();
    expect(s.description).toBeUndefined();
    expect(s.attendees).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('회원에게만 보이는 설명');

    const member = await guestInfo(id, USERS.yuna);
    expect(member.body.is_member).toBe(true);
  });
});

describe('참여 신청·취소', () => {
  test('로그인하지 않으면 401, 급구 아닌 일정 404', async () => {
    const id = await newGuestSchedule();
    expect((await apply(id)).status).toBe(401);
    const plain = await createSchedule(1, { title: '급구 아님', start_at: localAfter(5) });
    expect((await apply(plain.body.schedule.id, {}, USERS.donghyun)).status).toBe(404);
  });

  test('동호회 회원·회장은 신청할 수 없고(409), 가입 대기자는 비회원이라 신청할 수 있다', async () => {
    const id = await newGuestSchedule();
    expect((await apply(id, {}, USERS.yuna)).status).toBe(409);
    expect((await apply(id, {}, USERS.minsu)).status).toBe(409);
    expect((await apply(id, {}, USERS.seoyeon)).status).toBe(409);
    expect((await apply(id, {}, USERS.jiyoung)).status).toBe(201);
  });

  test('신청하면 승인 대기, 같은 사람이 다시 내면 409, 한마디는 100자까지', async () => {
    const id = await newGuestSchedule();
    expect((await apply(id, { message: 'x'.repeat(101) }, USERS.donghyun)).status).toBe(400);

    const res = await apply(id, { message: '  배드민턴 3년 쳤어요  ' }, USERS.donghyun);
    expect(res.status).toBe(201);
    expect(res.body.application).toMatchObject({ status: 'pending', message: '배드민턴 3년 쳤어요' });
    expect((await apply(id, {}, USERS.donghyun)).status).toBe(409);

    const s = await detail(id, USERS.yuna);
    expect(s.body.schedule.guest).toMatchObject({ approved: 0, pending: 1, open: true });
    const info = await guestInfo(id, USERS.donghyun);
    expect(info.body.my_application.status).toBe('pending');
  });

  test('취소하면 cancelled, 다시 신청하면 같은 줄이 승인 대기로 돌아온다. 신청이 없으면 404', async () => {
    const id = await newGuestSchedule();
    expect((await cancel(id, USERS.donghyun)).status).toBe(404);
    await apply(id, {}, USERS.donghyun);
    const before = await guestRow(id, USERS.donghyun);

    const c = await cancel(id, USERS.donghyun);
    expect(c.status).toBe(200);
    expect(c.body.application.status).toBe('cancelled');
    expect((await cancel(id, USERS.donghyun)).status).toBe(404);

    expect((await apply(id, { message: '다시요' }, USERS.donghyun)).status).toBe(201);
    const after = await guestRow(id, USERS.donghyun);
    expect(after.id).toBe(before.id);
    expect(after.status).toBe('pending');
  });

  test('확정된 참가자도 취소할 수 있고, 그러면 자리가 다시 난다', async () => {
    const id = await newGuestSchedule({ guestSlots: 1 });
    await apply(id, {}, USERS.donghyun);
    const g = await guestRow(id, USERS.donghyun);
    expect((await decide(id, g.id, 'approved')).status).toBe(200);
    expect((await detail(id, USERS.yuna)).body.schedule.guest.open).toBe(false);

    expect((await cancel(id, USERS.donghyun)).status).toBe(200);
    const s = await detail(id, USERS.yuna);
    expect(s.body.schedule.guest).toMatchObject({ approved: 0, open: true });
  });

  test('지난 일정·투표 마감 일정에는 신청할 수 없다(409). 지난 일정은 취소도 409', async () => {
    const past = await insertRaw({ startOffsetDays: -1 });
    expect((await apply(past, {}, USERS.donghyun)).status).toBe(409);

    const closed = await insertRaw({ startOffsetDays: 3, deadlineOffsetDays: -1 });
    const res = await apply(closed, {}, USERS.donghyun);
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('마감');

    await dbRun("INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, 'approved')", [past, USERS.donghyun]);
    expect((await cancel(past, USERS.donghyun)).status).toBe(409);
  });
});

describe('운영진의 신청 목록·승인·거절', () => {
  let id;
  beforeAll(async () => {
    id = await newGuestSchedule({ guestSlots: 2 });
    await apply(id, { message: '참여하고 싶어요' }, USERS.donghyun);
    await apply(id, {}, USERS.admin);
  });

  test('목록은 회장·부회장·총무(일정 관리)만. 일반 회원·비회원·다른 동호회 회장·서비스 관리자는 403', async () => {
    expect((await listApps(id)).status).toBe(401);
    expect((await listApps(id, USERS.yuna)).status).toBe(403);
    expect((await listApps(id, USERS.donghyun)).status).toBe(403);
    expect((await listApps(id, USERS.jiyoung)).status).toBe(403);
    expect((await listApps(id, USERS.admin)).status).toBe(403);
    for (const u of [USERS.minsu, USERS.hyunwoo, USERS.seoyeon]) {
      expect((await listApps(id, u)).status).toBe(200);
    }
  });

  test('목록은 신청 순서대로, 닉네임·한마디만 보이고 이메일·전화번호는 없다', async () => {
    const res = await listApps(id, USERS.seoyeon);
    expect(res.body.guest_slots).toBe(2);
    expect(res.body.applications.map((a) => a.user.id)).toEqual([USERS.donghyun, USERS.admin]);
    expect(res.body.applications[0]).toMatchObject({ status: 'pending', message: '참여하고 싶어요' });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/@test\.com|email|phone/);
    expect((await listApps(id, USERS.minsu, 'approved')).body.applications).toEqual([]);
    expect((await listApps(id, USERS.minsu, 'wrong')).status).toBe(400);
  });

  test('일정 관리 권한을 끈 총무는 목록·승인 모두 403', async () => {
    await dbRun("UPDATE club_roles SET can_manage_schedules = 0 WHERE club_id = 1 AND name = '총무'");
    try {
      const g = await guestRow(id, USERS.donghyun);
      expect((await listApps(id, USERS.seoyeon)).status).toBe(403);
      expect((await decide(id, g.id, 'approved', USERS.seoyeon)).status).toBe(403);
      expect((await guestRow(id, USERS.donghyun)).status).toBe('pending');
    } finally {
      await dbRun("UPDATE club_roles SET can_manage_schedules = 1 WHERE club_id = 1 AND name = '총무'");
    }
  });

  test('승인·거절 권한 없는 사람은 403이고 신청은 그대로', async () => {
    const g = await guestRow(id, USERS.donghyun);
    for (const u of [USERS.yuna, USERS.donghyun, USERS.admin]) {
      expect((await decide(id, g.id, 'approved', u)).status).toBe(403);
    }
    expect((await guestRow(id, USERS.donghyun)).status).toBe('pending');
  });

  test('잘못된 값 400, 다른 일정의 신청 ID 404', async () => {
    const g = await guestRow(id, USERS.donghyun);
    expect((await decide(id, g.id, 'cancelled')).status).toBe(400);
    expect((await decide(id, 'abc', 'approved')).status).toBe(400);
    const other = await newGuestSchedule();
    expect((await decide(other, g.id, 'approved')).status).toBe(404);
  });

  test('총무가 승인하면 확정되고, 회원 일정 상세에 참가자로 보인다. 다시 처리하면 409', async () => {
    const g = await guestRow(id, USERS.donghyun);
    const res = await decide(id, g.id, 'approved', USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(res.body.application.status).toBe('approved');
    expect((await guestRow(id, USERS.donghyun)).decided_by).toBe(USERS.seoyeon);
    expect((await decide(id, g.id, 'rejected')).status).toBe(409);

    const s = await detail(id, USERS.yuna);
    expect(s.body.schedule.guest).toMatchObject({ approved: 1, pending: 1 });
    expect(s.body.schedule.attendees.guests.map((x) => x.user_id)).toEqual([USERS.donghyun]);
    expect(s.body.schedule.attendees.guests[0].comment).toBeUndefined();
    expect((await guestInfo(id, USERS.donghyun)).body.my_application.status).toBe('approved');
  });

  test('거절하면 rejected 이고, 거절된 사람은 다시 신청할 수 없다', async () => {
    const g = await guestRow(id, USERS.admin);
    const res = await decide(id, g.id, 'rejected', USERS.hyunwoo);
    expect(res.status).toBe(200);
    expect(res.body.application.status).toBe('rejected');
    const again = await apply(id, {}, USERS.admin);
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('거절');
  });

  test('급구 인원을 확정 인원보다 적게 줄이면 400', async () => {
    const res = await updateSchedule(id, { title: '줄이기', start_at: localAfter(3), capacity: 10, guest_slots: 0 });
    expect(res.status).toBe(400);
    // 0 은 범위 밖. 1명 확정 상태에서 1로 줄이는 것은 된다
    expect((await updateSchedule(id, { title: '줄이기', start_at: localAfter(3), capacity: 10, guest_slots: 1 })).status).toBe(200);
  });
});

describe('인원 한도', () => {
  test('급구 인원이 차면 새 신청은 409, 대기 중인 신청 승인도 409', async () => {
    const id = await newGuestSchedule({ guestSlots: 1 });
    await apply(id, {}, USERS.donghyun);
    await apply(id, {}, USERS.jiyoung);
    const a = await guestRow(id, USERS.donghyun);
    const b = await guestRow(id, USERS.jiyoung);
    expect((await decide(id, a.id, 'approved')).status).toBe(200);
    expect((await decide(id, b.id, 'approved')).status).toBe(409);
    expect((await guestRow(id, USERS.jiyoung)).status).toBe('pending');

    const late = await apply(id, {}, USERS.admin);
    expect(late.status).toBe(409);
    expect(late.body.error).toContain('게스트 자리');

    // 급구 인원을 늘리면 승인된다
    expect((await updateSchedule(id, { title: '늘리기', start_at: localAfter(3), capacity: 10, guest_slots: 2 })).status).toBe(200);
    expect((await decide(id, b.id, 'approved')).status).toBe(200);
  });

  test('정원은 회원 참석 + 확정된 급구 참가자를 합쳐 센다', async () => {
    const id = await newGuestSchedule({ guestSlots: 2, capacity: 2 });
    expect((await rsvp(id, 'attend', USERS.yuna)).status).toBe(200);
    await apply(id, {}, USERS.donghyun);
    await apply(id, {}, USERS.jiyoung);
    const a = await guestRow(id, USERS.donghyun);
    const b = await guestRow(id, USERS.jiyoung);
    expect((await decide(id, a.id, 'approved')).status).toBe(200);

    // 회원 1 + 급구 1 = 정원 2 → 회원 참석도, 급구 승인도 더는 안 된다
    expect((await rsvp(id, 'attend', USERS.seoyeon)).status).toBe(409);
    expect((await decide(id, b.id, 'approved')).status).toBe(409);
    const s = await detail(id, USERS.yuna);
    expect(s.body.schedule.close_reason).toBe('full');
    expect(s.body.schedule.guest.open).toBe(false);
    expect((await guestInfo(id, USERS.admin)).body.schedule.closed_reason).toContain('정원');

    // 정원을 회원+급구 합보다 적게 줄일 수 없다
    const shrink = await updateSchedule(id, { title: '정원', start_at: localAfter(3), capacity: 1, guest_slots: 1 });
    expect(shrink.status).toBe(400);
    expect(shrink.body.error).toContain('게스트');

    // 이미 참석한 회원은 참석을 유지할 수 있다
    expect((await rsvp(id, 'attend', USERS.yuna)).status).toBe(200);
  });

  test('급구를 끄면 확정된 참가자는 남고, 대기 중인 신청은 승인할 수 없다', async () => {
    const id = await newGuestSchedule({ guestSlots: 2 });
    await apply(id, {}, USERS.donghyun);
    await apply(id, {}, USERS.jiyoung);
    const a = await guestRow(id, USERS.donghyun);
    const b = await guestRow(id, USERS.jiyoung);
    await decide(id, a.id, 'approved');

    const off = await updateSchedule(id, { title: '급구 끔', start_at: localAfter(3), capacity: 10, guest_slots: null });
    expect(off.status).toBe(200);
    expect(off.body.schedule.guest).toMatchObject({ slots: null, approved: 1, open: false });
    expect((await decide(id, b.id, 'approved')).status).toBe(409);
    expect((await decide(id, b.id, 'rejected')).status).toBe(200);
    // 내 신청이 있으면 급구가 꺼져도 안내를 볼 수 있다
    expect((await guestInfo(id, USERS.donghyun)).status).toBe(200);
    expect((await apply(id, {}, USERS.admin)).status).toBe(404);
  });

  test('신청 뒤 동호회 회원이 된 사람은 급구로 승인하지 않는다(409)', async () => {
    const id = await newGuestSchedule();
    await apply(id, {}, USERS.jiyoung);
    await dbRun("UPDATE club_members SET status = 'approved' WHERE club_id = 1 AND user_id = ?", [USERS.jiyoung]);
    try {
      const g = await guestRow(id, USERS.jiyoung);
      const res = await decide(id, g.id, 'approved');
      expect(res.status).toBe(409);
      expect(res.body.error).toContain('회원');
    } finally {
      await dbRun("UPDATE club_members SET status = 'pending' WHERE club_id = 1 AND user_id = ?", [USERS.jiyoung]);
    }
  });
});

describe('일정·동호회를 지우면 급구 신청도 지워진다', () => {
  test('일정 삭제', async () => {
    const id = await newGuestSchedule();
    await apply(id, {}, USERS.donghyun);
    const res = await as(request(app).delete(`/api/schedules/${id}`), USERS.minsu);
    expect(res.status).toBe(200);
    expect(await dbAll('SELECT id FROM schedule_guests WHERE schedule_id = ?', [id])).toEqual([]);
  });

  test('동호회 폐쇄', async () => {
    // 동호회 6(회장 유나)에 급구 일정을 만들고 신청을 넣은 뒤 폐쇄한다
    const created = await createSchedule(6, { title: '폐쇄 전 급구', start_at: localAfter(3), guest_slots: 2 }, USERS.yuna);
    expect(created.status).toBe(201);
    const id = created.body.schedule.id;
    expect((await apply(id, {}, USERS.donghyun)).status).toBe(201);

    const res = await as(request(app).delete('/api/clubs/6'), USERS.yuna);
    expect(res.status).toBe(200);
    expect(await dbAll('SELECT id FROM schedule_guests WHERE schedule_id = ?', [id])).toEqual([]);
  });
});

describe('급구 목록 GET /api/meetups (2차)', () => {
  // 앞선 테스트가 만든 일정이 많아 기본 개수(20)를 넘을 수 있으므로 limit=50 으로 본다
  const meetups = (query = '') => request(app).get(`/api/meetups${query}`);

  test('guest=1 이면 급구 일정만, 비공개 동호회의 급구 일정도 넣는다. 기본 목록에는 비공개 동호회가 없다', async () => {
    const plain = await createSchedule(1, { title: '급구 아닌 정기 운동', start_at: localAfter(2) });
    expect(plain.status).toBe(201);
    const publicGuest = await newGuestSchedule({ guestSlots: 3, days: 2 });
    // 동호회 3(올팍 테니스 클럽)은 비공개, 회장 현우
    const privateRes = await createSchedule(3, { title: '비공개 급구', start_at: localAfter(2), guest_slots: 2 }, USERS.hyunwoo);
    expect(privateRes.status).toBe(201);
    const privateGuest = privateRes.body.schedule.id;

    const guestList = await meetups('?guest=1&limit=50');
    expect(guestList.status).toBe(200);
    const ids = guestList.body.meetups.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([publicGuest, privateGuest]));
    expect(ids).not.toContain(plain.body.schedule.id);
    guestList.body.meetups.forEach((m) => expect(m.guest.slots).not.toBeNull());

    const priv = guestList.body.meetups.find((m) => m.id === privateGuest);
    expect(priv.guest).toEqual({ slots: 2, approved: 0, open: true });
    expect(priv.club).toEqual({ id: 3, name: '올팍 테니스 클럽' });
    expect(priv).not.toHaveProperty('description');

    const all = await meetups('?limit=50');
    const allIds = all.body.meetups.map((m) => m.id);
    expect(allIds).not.toContain(privateGuest);
    expect(allIds).toEqual(expect.arrayContaining([publicGuest, plain.body.schedule.id]));
    expect(all.body.meetups.find((m) => m.id === plain.body.schedule.id).guest).toEqual({
      slots: null,
      approved: 0,
      open: false,
    });
  });

  test('참가 인원(attend_count)과 마감은 확정된 급구 참가자를 합쳐 센다', async () => {
    // 정원 3: 회원 1명 참석 + 급구 2명 확정 → 마감
    const id = await newGuestSchedule({ guestSlots: 2, capacity: 3, days: 2 });
    expect((await rsvp(id, 'attend', USERS.yuna)).status).toBe(200);
    for (const userId of [USERS.donghyun, USERS.jiyoung]) {
      expect((await apply(id, {}, userId)).status).toBe(201);
    }
    let m = (await meetups('?guest=1&limit=50')).body.meetups.find((x) => x.id === id);
    expect(m.attend_count).toBe(1);
    expect(m.guest).toEqual({ slots: 2, approved: 0, open: true });
    expect(m.is_closed).toBe(false);

    const pending = (await listApps(id, USERS.minsu, 'pending')).body.applications;
    expect((await decide(id, pending[0].id, 'approved')).status).toBe(200);
    m = (await meetups('?guest=1&limit=50')).body.meetups.find((x) => x.id === id);
    expect(m.attend_count).toBe(2);
    expect(m.guest).toEqual({ slots: 2, approved: 1, open: true });

    expect((await decide(id, pending[1].id, 'approved')).status).toBe(200);
    m = (await meetups('?guest=1&limit=50')).body.meetups.find((x) => x.id === id);
    expect(m.attend_count).toBe(3);
    expect(m.is_closed).toBe(true);
    expect(m.guest.open).toBe(false); // 인원이 찬 급구도 목록에는 남는다
  });

  test('투표 마감이 지난 급구는 open=false, 지난 일정과 days 밖 일정은 빠진다', async () => {
    const deadline = await insertRaw({ startOffsetDays: 2, deadlineOffsetDays: -0.1 });
    const past = await insertRaw({ startOffsetDays: -1 });
    const far = await newGuestSchedule({ days: 20 });

    const week = (await meetups('?guest=1&limit=50')).body.meetups;
    expect(week.find((m) => m.id === deadline).guest.open).toBe(false);
    expect(week.map((m) => m.id)).not.toContain(past);
    expect(week.map((m) => m.id)).not.toContain(far);

    const month = (await meetups('?guest=1&days=30&limit=50')).body.meetups;
    expect(month.map((m) => m.id)).toContain(far);
  });
});

describe('내 일정에 확정된 급구 (3차)', () => {
  const mine = (userId, query = '') => as(request(app).get(`/api/users/me/schedules${query}`), userId);

  test('확정된 급구 일정만 is_guest=true 로 들어가고, 승인 대기·거절·취소·지난 일정은 없다', async () => {
    const approvedId = await newGuestSchedule({ guestSlots: 3, days: 4 });
    const pendingId = await newGuestSchedule({ guestSlots: 3, days: 5 });
    const rejectedId = await newGuestSchedule({ guestSlots: 3, days: 6 });

    expect((await apply(approvedId, {}, USERS.donghyun)).status).toBe(201);
    expect((await apply(pendingId, {}, USERS.donghyun)).status).toBe(201);
    expect((await apply(rejectedId, {}, USERS.donghyun)).status).toBe(201);
    const a1 = await guestRow(approvedId, USERS.donghyun);
    const a3 = await guestRow(rejectedId, USERS.donghyun);
    expect((await decide(approvedId, a1.id, 'approved')).status).toBe(200);
    expect((await decide(rejectedId, a3.id, 'rejected')).status).toBe(200);

    // 지난 일정에 확정된 급구 (DB에 바로 넣는다)
    const pastId = await insertRaw({ startOffsetDays: -1 });
    await dbRun("INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, 'approved')", [pastId, USERS.donghyun]);

    const res = await mine(USERS.donghyun);
    expect(res.status).toBe(200);
    // 앞선 테스트에서 확정된 급구도 있으므로 이번에 만든 일정만 본다
    const ours = [approvedId, pendingId, rejectedId, pastId];
    const guestItems = res.body.schedules.filter((s) => s.is_guest && ours.includes(s.id));
    expect(guestItems.map((s) => s.id)).toEqual([approvedId]);
    expect(guestItems[0]).toMatchObject({
      my_response: 'attend',
      club: { id: 1, name: '잠실 셔틀콕즈' },
      venue: { id: 1 },
    });
    // 회원으로 투표한 일정은 is_guest=false
    expect(res.body.schedules.filter((s) => !s.is_guest).every((s) => s.my_response === 'attend')).toBe(true);

    // 시작 순 정렬이 유지된다
    const starts = res.body.schedules.map((s) => s.start_at);
    expect([...starts].sort()).toEqual(starts);

    // 취소하면 빠진다
    expect((await cancel(approvedId, USERS.donghyun)).status).toBe(200);
    const after = await mine(USERS.donghyun);
    expect(after.body.schedules.some((s) => s.id === approvedId)).toBe(false);
  });

  test('responses 에 attend 가 없으면 급구 일정은 넣지 않는다', async () => {
    const id = await newGuestSchedule({ guestSlots: 2, days: 7 });
    expect((await apply(id, {}, USERS.donghyun)).status).toBe(201);
    const app1 = await guestRow(id, USERS.donghyun);
    expect((await decide(id, app1.id, 'approved')).status).toBe(200);

    const maybeOnly = await mine(USERS.donghyun, '?responses=maybe');
    expect(maybeOnly.status).toBe(200);
    expect(maybeOnly.body.schedules.some((s) => s.id === id)).toBe(false);
    const withAttend = await mine(USERS.donghyun, '?responses=attend,maybe');
    expect(withAttend.body.schedules.find((s) => s.id === id)).toMatchObject({ is_guest: true });
  });

  test('회원 투표로 이미 들어간 일정은 급구로 두 번 나오지 않는다', async () => {
    const id = await newGuestSchedule({ guestSlots: 2, days: 8 });
    // 확정된 급구 줄이 남아 있는 상태에서 같은 사람이 회원으로 참석 투표한 경우 (가입 승인 뒤 등)
    await dbRun("INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, 'approved')", [id, USERS.yuna]);
    expect((await rsvp(id, 'attend', USERS.yuna)).status).toBe(200);

    const res = await mine(USERS.yuna);
    const items = res.body.schedules.filter((s) => s.id === id);
    expect(items).toHaveLength(1);
    expect(items[0].is_guest).toBe(false);
  });
});

describe('운영진이 확정한 게스트 취소 (2027-01-02)', () => {
  const mine = (userId) => as(request(app).get('/api/users/me/schedules'), userId);

  /** 동현이 확정된 게스트인 일정을 만들고 { id, guestId } 를 돌려준다 */
  async function withGuest(options) {
    const id = await newGuestSchedule({ guestSlots: 1, days: 12, ...options });
    expect((await apply(id, { message: '복식 가능' }, USERS.donghyun)).status).toBe(201);
    const row = await guestRow(id, USERS.donghyun);
    expect((await decide(id, row.id, 'approved')).status).toBe(200);
    return { id, guestId: row.id };
  }

  test('회장·일정 관리 권한만 취소할 수 있다. 권한이 없으면 403이고 확정은 그대로', async () => {
    const { id, guestId } = await withGuest();
    expect((await removeGuest(id, guestId, null)).status).toBe(401);
    for (const u of [USERS.yuna, USERS.donghyun, USERS.admin]) {
      expect((await removeGuest(id, guestId, u)).status).toBe(403);
    }
    expect((await guestRow(id, USERS.donghyun)).status).toBe('approved');

    const res = await removeGuest(id, guestId, USERS.seoyeon);
    expect(res.status).toBe(200);
    expect(res.body.application).toMatchObject({ id: guestId, status: 'rejected', user: { id: USERS.donghyun } });
    expect((await guestRow(id, USERS.donghyun)).decided_by).toBe(USERS.seoyeon);
  });

  test('취소하면 자리가 다시 나고 명단에서 빠진다. 취소된 사람은 다시 신청할 수 없고 다른 사람은 할 수 있다', async () => {
    const { id, guestId } = await withGuest();
    const before = (await detail(id, USERS.minsu)).body.schedule;
    expect(before.guest).toMatchObject({ approved: 1, open: false });
    expect(before.attendees.guests).toMatchObject([{ guest_id: guestId, user_id: USERS.donghyun }]);

    expect((await removeGuest(id, guestId)).status).toBe(200);
    const after = (await detail(id, USERS.minsu)).body.schedule;
    expect(after.guest).toMatchObject({ approved: 0, open: true });
    expect(after.attendees.guests).toEqual([]);

    const again = await apply(id, {}, USERS.donghyun);
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('확정을 취소');
    expect((await apply(id, {}, USERS.admin)).status).toBe(201);
  });

  test('게스트 안내의 내 신청에 removed_at 이 있고, 그냥 거절된 신청에는 없다', async () => {
    const { id, guestId } = await withGuest({ guestSlots: 2 });
    expect((await guestInfo(id, USERS.donghyun)).body.my_application.removed_at).toBeNull();
    await removeGuest(id, guestId);
    const removed = (await guestInfo(id, USERS.donghyun)).body.my_application;
    expect(removed.status).toBe('rejected');
    expect(removed.removed_at).toBeTruthy();

    expect((await apply(id, {}, USERS.admin)).status).toBe(201);
    const other = await guestRow(id, USERS.admin);
    expect((await decide(id, other.id, 'rejected')).status).toBe(200);
    expect((await guestInfo(id, USERS.admin)).body.my_application).toMatchObject({ status: 'rejected', removed_at: null });
  });

  test("내 일정에는 시작 전까지 guest_removed=true 로 남는다 (참석으로 세지 않는다)", async () => {
    const { id, guestId } = await withGuest();
    expect((await mine(USERS.donghyun)).body.schedules.find((s) => s.id === id)).toMatchObject({
      is_guest: true,
      guest_removed: false,
      my_response: 'attend',
    });
    await removeGuest(id, guestId);
    expect((await mine(USERS.donghyun)).body.schedules.find((s) => s.id === id)).toMatchObject({
      is_guest: true,
      guest_removed: true,
      my_response: null,
    });
    // 지난 일정이면 빠진다
    await dbRun('UPDATE schedules SET start_at = ? WHERE id = ?', [`${localAfter(-1)}:00`, id]);
    expect((await mine(USERS.donghyun)).body.schedules.some((s) => s.id === id)).toBe(false);
  });

  test('취소된 뒤 회원이 되어 투표하면 내 일정에 취소 표시가 남지 않는다', async () => {
    const { id, guestId } = await withGuest();
    await removeGuest(id, guestId);
    await dbRun("INSERT INTO club_members (club_id, user_id, role, status) VALUES (1, ?, 'member', 'approved')", [USERS.donghyun]);
    try {
      expect((await rsvp(id, 'absent', USERS.donghyun)).status).toBe(200);
      expect((await mine(USERS.donghyun)).body.schedules.some((s) => s.id === id)).toBe(false);
      expect((await rsvp(id, 'attend', USERS.donghyun)).status).toBe(200);
      const items = (await mine(USERS.donghyun)).body.schedules.filter((s) => s.id === id);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ is_guest: false, guest_removed: false, my_response: 'attend' });
    } finally {
      await dbRun('DELETE FROM club_members WHERE club_id = 1 AND user_id = ?', [USERS.donghyun]);
    }
  });

  test('승인 대기·이미 취소한 신청·지난 일정은 409, 잘못된 ID 400, 다른 일정의 신청 404', async () => {
    const { id, guestId } = await withGuest({ guestSlots: 2 });
    expect((await apply(id, {}, USERS.admin)).status).toBe(201);
    const waiting = await guestRow(id, USERS.admin);
    expect((await removeGuest(id, waiting.id)).status).toBe(409);
    expect((await guestRow(id, USERS.admin)).status).toBe('pending');

    expect((await removeGuest(id, 'abc')).status).toBe(400);
    const otherId = await newGuestSchedule();
    expect((await removeGuest(otherId, guestId)).status).toBe(404);

    // 본인이 먼저 취소했으면 'cancelled' 그대로 (거절로 바뀌지 않아 다시 신청할 수 있다)
    expect((await cancel(id, USERS.donghyun)).status).toBe(200);
    expect((await removeGuest(id, guestId)).status).toBe(409);
    expect((await guestRow(id, USERS.donghyun)).status).toBe('cancelled');

    const pastId = await insertRaw({ startOffsetDays: -1 });
    await dbRun("INSERT INTO schedule_guests (schedule_id, user_id, status) VALUES (?, ?, 'approved')", [pastId, USERS.donghyun]);
    expect((await removeGuest(pastId, (await guestRow(pastId, USERS.donghyun)).id)).status).toBe(409);
    expect((await guestRow(pastId, USERS.donghyun)).status).toBe('approved');
  });
});

describe('게스트였던 사람이 회원이 된 뒤의 참석 투표, 동시에 몰릴 때 (2026-12-27)', () => {
  const memberStatus = (status, userId) =>
    dbRun(
      `INSERT INTO club_members (club_id, user_id, role, status) VALUES (1, ?, 'member', ?)
       ON CONFLICT (club_id, user_id) DO UPDATE SET status = excluded.status`,
      [userId, status]
    );

  // 가입 대기 중인 지영이 게스트로 먼저 확정되고, 그 뒤 가입이 승인되는 흐름
  async function guestThenMember({ capacity = 10, status = 'approved' } = {}) {
    await memberStatus('pending', USERS.jiyoung);
    const id = await newGuestSchedule({ guestSlots: 1, capacity, days: 9 });
    expect((await apply(id, {}, USERS.jiyoung)).status).toBe(201);
    const row = await guestRow(id, USERS.jiyoung);
    if (status === 'approved') expect((await decide(id, row.id, 'approved')).status).toBe(200);
    await memberStatus('approved', USERS.jiyoung);
    return id;
  }
  afterAll(() => memberStatus('pending', USERS.jiyoung));

  test('참석으로 투표하면 회원 참석으로 옮겨져 한 사람이 두 자리를 차지하지 않는다', async () => {
    const id = await guestThenMember();
    const res = await rsvp(id, 'attend', USERS.jiyoung);
    expect(res.status).toBe(200);
    expect(res.body.schedule.counts.attend).toBe(1);
    expect(res.body.schedule.guest).toMatchObject({ slots: 1, approved: 0, open: true });
    expect(res.body.schedule.attendees.guests).toEqual([]);
    expect((await guestRow(id, USERS.jiyoung)).status).toBe('cancelled');
  });

  test('정원이 찼어도 이미 확정된 자기 자리로는 참석 투표할 수 있다', async () => {
    const id = await guestThenMember({ capacity: 1 });
    const before = (await detail(id, USERS.jiyoung)).body.schedule;
    expect(before).toMatchObject({ close_reason: 'full', can_attend: true });
    expect((await detail(id, USERS.yuna)).body.schedule.can_attend).toBe(false);
    const res = await rsvp(id, 'attend', USERS.jiyoung);
    expect(res.status).toBe(200);
    expect(res.body.schedule.counts.attend).toBe(1);
    expect((await rsvp(id, 'attend', USERS.yuna)).status).toBe(409);
  });

  test('불참으로 투표하면 게스트 자리가 비고, 승인 대기 신청도 목록에서 빠진다', async () => {
    const id = await guestThenMember();
    const res = await rsvp(id, 'absent', USERS.jiyoung);
    expect(res.body.schedule.counts).toMatchObject({ attend: 0, absent: 1 });
    expect(res.body.schedule.guest.approved).toBe(0);

    const waiting = await guestThenMember({ status: 'pending' });
    expect((await rsvp(waiting, 'attend', USERS.jiyoung)).body.schedule.guest.pending).toBe(0);
  });

  test('참석 투표가 동시에 몰려도 정원을 넘지 않는다', async () => {
    const ids = [];
    for (let i = 0; i < 8; i += 1) {
      const { lastID } = await dbRun('INSERT INTO users (email, password_hash, nickname) VALUES (?, ?, ?)', [
        `rush${i}@test.com`,
        'x',
        `몰림${i}`,
      ]);
      await memberStatus('approved', lastID);
      ids.push(lastID);
    }
    for (let round = 0; round < 3; round += 1) {
      const id = await newGuestSchedule({ guestSlots: 1, capacity: 2, days: 10 });
      const results = await Promise.all(ids.map((u) => rsvp(id, 'attend', u)));
      expect(results.map((r) => r.status).sort()).toEqual([200, 200, 409, 409, 409, 409, 409, 409]);
      expect((await detail(id, USERS.minsu)).body.schedule.counts.attend).toBe(2);
    }
    await dbRun('DELETE FROM users WHERE id = ANY(?::int[])', [ids]);
  });

  test('게스트를 동시에 승인해도 게스트 인원을 넘지 않는다', async () => {
    for (let round = 0; round < 3; round += 1) {
      const id = await newGuestSchedule({ guestSlots: 1, capacity: 10, days: 11 });
      await apply(id, {}, USERS.donghyun);
      await apply(id, {}, USERS.admin);
      const rows = [await guestRow(id, USERS.donghyun), await guestRow(id, USERS.admin)];
      const results = await Promise.all(rows.map((r) => decide(id, r.id, 'approved')));
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    }
  });
});
