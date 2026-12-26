/**
 * 가입 전 문의(비회원 ↔ 동호회 운영진) API 권한·동작 테스트 (routes/inquiries.js)
 *
 * 테스트끼리 영향을 주지 않도록 동호회를 나눠 쓴다. (샘플 데이터는 helpers.js 참고)
 *   1번 잠실 셔틀콕즈: 회장 민수, 부회장 현우(회원 관리), 총무 서연(일정만), 회원 유나, 대기 지영. 동현은 비회원
 *   2번 성수 FC: 회장 지영, 부회장 동현, 회원 민수
 *   4번 반포 3on3: 모집 마감, 회장 동현, 회원 지영
 *   7번 마포 배드민턴 클럽: 회장 민수, 회원 현우·서연
 */
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const { loadTestServer, authHeader, USERS } = require('./helpers');
const { MAX_UNANSWERED, MAX_NEW_PER_DAY } = require('../routes/inquiries');

let app;
let server;
let dbGet;
let dbAll;
let dbRun;
let close;

beforeAll(() => {
  ({ app, server, dbGet, dbAll, dbRun, close } = loadTestServer());
});

afterAll(() => close());

// 테스트마다 문의방을 비운다 (메시지는 CASCADE)
beforeEach(() => dbRun("DELETE FROM chat_rooms WHERE type = 'inquiry'"));

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);
const ask = (clubId, content, userId) => as(request(app).post(`/api/clubs/${clubId}/inquiries`).send({ content }), userId);
const mineAt = (clubId, userId) => as(request(app).get(`/api/clubs/${clubId}/inquiries/me`), userId);
const inbox = (clubId, userId) => as(request(app).get(`/api/clubs/${clubId}/inquiries`), userId);
const sentList = (userId) => as(request(app).get('/api/me/inquiries'), userId);
const read = (id, userId, query = '') => as(request(app).get(`/api/inquiries/${id}/messages${query}`), userId);
const send = (id, content, userId) => as(request(app).post(`/api/inquiries/${id}/messages`).send({ content }), userId);
const markRead = (id, lastMessageId, userId) =>
  as(request(app).put(`/api/inquiries/${id}/read`).send({ last_message_id: lastMessageId }), userId);

/** 동현이 1번 동호회에 문의한 방 id */
const openInquiry = async (content = '초보도 가입할 수 있나요?') => {
  const res = await ask(1, content, USERS.donghyun);
  expect(res.status).toBe(201);
  return res.body.inquiry.id;
};

describe('문의 보내기 POST /api/clubs/:clubId/inquiries', () => {
  test('비로그인 401, 잘못된 동호회 400, 없는 동호회 404', async () => {
    expect((await ask(1, '안녕하세요', null)).status).toBe(401);
    expect((await ask('abc', '안녕하세요', USERS.donghyun)).status).toBe(400);
    expect((await ask(9999, '안녕하세요', USERS.donghyun)).status).toBe(404);
  });

  test('빈 글·글자가 아닌 값·1000자 초과는 400 이고 방도 생기지 않는다', async () => {
    for (const bad of ['', '   ', undefined, { a: 1 }, 'ㄱ'.repeat(1001)]) {
      expect((await ask(1, bad, USERS.donghyun)).status).toBe(400);
    }
    expect((await dbGet("SELECT COUNT(*) AS cnt FROM chat_rooms WHERE type = 'inquiry'")).cnt).toBe(0);
  });

  test('비회원이 보내면 문의방과 첫 메시지가 생긴다', async () => {
    const res = await ask(1, '  초보도 가입할 수 있나요?  ', USERS.donghyun);
    expect(res.status).toBe(201);
    expect(res.body.sent).toMatchObject({ content: '초보도 가입할 수 있나요?', type: 'text', from: 'inquirer', sender: { nickname: '동현' } });
    expect(res.body.inquiry).toMatchObject({
      club: { id: 1, name: '잠실 셔틀콕즈' },
      last_message: { content: '초보도 가입할 수 있나요?', from: 'inquirer' },
      has_new_reply: false,
      closed: false,
    });
  });

  test('같은 동호회에 다시 보내면 같은 문의방에 이어진다 (동시에 보내도 방은 하나)', async () => {
    const [a, b] = await Promise.all([ask(1, '첫째', USERS.donghyun), ask(1, '둘째', USERS.donghyun)]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const c = await ask(1, '셋째', USERS.donghyun);
    expect(new Set([a.body.inquiry.id, b.body.inquiry.id, c.body.inquiry.id]).size).toBe(1);
    expect((await read(c.body.inquiry.id, USERS.donghyun)).body.messages).toHaveLength(3);
  });

  test('회원·운영진·회장은 문의 대신 동호회 채팅을 쓰라고 409', async () => {
    for (const userId of [USERS.yuna, USERS.hyunwoo, USERS.minsu]) {
      const res = await ask(1, '질문', userId);
      expect(res.status).toBe(409);
      expect(res.body.error).toContain('동호회 채팅');
    }
  });

  test('가입 대기 중인 사람, 모집 마감·비공개 동호회에도 문의할 수 있다', async () => {
    expect((await ask(1, '승인은 언제 되나요?', USERS.jiyoung)).status).toBe(201);
    expect((await ask(4, '다시 모집하나요?', USERS.minsu)).status).toBe(201);
    expect((await ask(3, '레슨 비용이 궁금해요', USERS.minsu)).status).toBe(201);
  });

  test('지워진 계정의 토큰은 401', async () => {
    expect((await ask(1, '질문', 9999)).status).toBe(401);
  });

  test(`답변이 없으면 ${MAX_UNANSWERED}개까지만 보낼 수 있고, 답변이 오면 다시 보낼 수 있다`, async () => {
    const id = await openInquiry('1');
    for (let i = 2; i <= MAX_UNANSWERED; i += 1) {
      expect((await send(id, String(i), USERS.donghyun)).status).toBe(201);
    }
    const blocked = await send(id, '하나 더', USERS.donghyun);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toContain('답변을 기다려');
    expect((await ask(1, '하나 더', USERS.donghyun)).status).toBe(409);
    expect((await mineAt(1, USERS.donghyun)).body).toMatchObject({ can_send: false });

    expect((await send(id, '네, 가능해요', USERS.minsu)).status).toBe(201);
    expect((await mineAt(1, USERS.donghyun)).body).toMatchObject({ can_send: true, blocked_reason: null });
    expect((await send(id, '감사합니다', USERS.donghyun)).status).toBe(201);
  });

  test(`새 문의는 하루에 ${MAX_NEW_PER_DAY}곳까지. 이미 열린 문의방에는 계속 보낼 수 있다`, async () => {
    const id = await openInquiry();
    const clubIds = [];
    for (let i = 0; i < MAX_NEW_PER_DAY; i += 1) {
      const { lastID } = await dbRun('INSERT INTO clubs (venue_id, owner_id, name) VALUES (1, 1, ?)', [`한도 테스트 ${i}`]);
      clubIds.push(lastID);
    }
    for (const clubId of clubIds.slice(0, MAX_NEW_PER_DAY - 1)) {
      expect((await ask(clubId, '광고', USERS.donghyun)).status).toBe(201);
    }
    const last = clubIds[MAX_NEW_PER_DAY - 1];
    expect((await ask(last, '광고', USERS.donghyun)).status).toBe(409);
    expect((await mineAt(last, USERS.donghyun)).body).toMatchObject({ inquiry: null, can_send: false });
    expect((await send(id, '이어서 질문', USERS.donghyun)).status).toBe(201);

    // 하루가 지나면 다시 열 수 있다
    await dbRun("UPDATE chat_rooms SET created_at = created_at - INTERVAL '25 hours' WHERE type = 'inquiry'");
    expect((await ask(last, '질문', USERS.donghyun)).status).toBe(201);
    await dbRun(`DELETE FROM clubs WHERE id IN (${clubIds.map(() => '?').join(',')})`, clubIds);
  });
});

describe('누가 문의를 볼 수 있나', () => {
  test('받은 문의 목록: 회장·회원 관리 권한만. 총무(일정만)·일반 회원·비회원·서비스 관리자 403', async () => {
    await openInquiry();
    expect((await inbox(1, null)).status).toBe(401);
    for (const userId of [USERS.seoyeon, USERS.yuna, USERS.donghyun, USERS.admin]) {
      expect((await inbox(1, userId)).status).toBe(403);
    }
    for (const userId of [USERS.minsu, USERS.hyunwoo]) {
      const res = await inbox(1, userId);
      expect(res.status).toBe(200);
      expect(res.body.inquiries).toHaveLength(1);
    }
  });

  test('대화 보기·보내기: 문의한 사람과 운영진만. 나머지는 문의가 없는 것처럼 404', async () => {
    const id = await openInquiry();
    expect((await read(id, null)).status).toBe(401);
    expect((await read('abc', USERS.minsu)).status).toBe(400);
    // 총무, 일반 회원, 가입 대기자(다른 동호회 회장이기도 함), 서비스 관리자
    for (const userId of [USERS.seoyeon, USERS.yuna, USERS.jiyoung, USERS.admin]) {
      expect((await read(id, userId)).status).toBe(404);
      expect((await send(id, '끼어들기', userId)).status).toBe(404);
      expect((await markRead(id, 1, userId)).status).toBe(404);
    }
    expect((await read(id, USERS.donghyun)).body).toMatchObject({ my_side: 'inquirer', can_send: true });
    expect((await read(id, USERS.minsu)).body).toMatchObject({ my_side: 'staff', can_send: true });
    expect((await read(id, USERS.hyunwoo)).body).toMatchObject({ my_side: 'staff', can_send: true });
  });

  test('동호회 채팅방·1:1 방의 id 로는 문의 API 를 쓸 수 없다', async () => {
    for (const { id } of await dbAll("SELECT id FROM chat_rooms WHERE type <> 'inquiry'")) {
      expect((await read(id, USERS.minsu)).status).toBe(404);
      expect((await send(id, '몰래', USERS.minsu)).status).toBe(404);
    }
  });

  test('응답에 이메일·전화번호가 없다', async () => {
    const id = await openInquiry();
    await send(id, '네', USERS.minsu);
    for (const res of [await inbox(1, USERS.minsu), await read(id, USERS.minsu), await read(id, USERS.donghyun), await sentList(USERS.donghyun)]) {
      expect(JSON.stringify(res.body)).not.toMatch(/@test\.com|010-|email|phone/);
    }
  });

  test('회장이 바뀌면 새 회장이 이어서 보고, 권한이 없어진 예전 회장은 못 본다', async () => {
    const res = await ask(7, '주말에도 하나요?', USERS.donghyun);
    const { id } = res.body.inquiry;
    expect((await send(id, '네, 해요', USERS.minsu)).status).toBe(201);
    const moved = await as(request(app).put('/api/clubs/7/transfer').send({ user_id: USERS.hyunwoo }), USERS.minsu);
    expect(moved.status).toBe(200);

    expect((await read(id, USERS.minsu)).status).toBe(404);
    const seen = await read(id, USERS.hyunwoo);
    expect(seen.status).toBe(200);
    // 예전 회장이 한 답변도 운영진의 답변으로 남는다
    expect(seen.body.messages.map((m) => m.from)).toEqual(['inquirer', 'staff']);
    expect((await send(id, '이제 제가 답할게요', USERS.hyunwoo)).status).toBe(201);
  });
});

describe('답변 필요·새 답변 표시', () => {
  test('답변이 필요한 문의가 먼저 나오고, 답하면 목록에서 표시가 사라진다', async () => {
    const first = await openInquiry('먼저 보낸 문의');
    const second = (await ask(1, '나중에 보낸 문의', USERS.jiyoung)).body.inquiry.id;

    let res = await inbox(1, USERS.minsu);
    expect(res.body.needs_reply_count).toBe(2);
    expect(res.body.inquiries.map((i) => i.id)).toEqual([second, first]); // 최근 순
    expect(res.body.inquiries[0]).toMatchObject({ inquirer: { nickname: '지영' }, member_status: 'pending', needs_reply: true });
    expect(res.body.inquiries[1]).toMatchObject({ inquirer: { nickname: '동현' }, member_status: null });

    await send(second, '곧 승인할게요', USERS.hyunwoo);
    res = await inbox(1, USERS.minsu);
    expect(res.body.needs_reply_count).toBe(1);
    expect(res.body.inquiries.map((i) => [i.id, i.needs_reply])).toEqual([[first, true], [second, false]]);
    expect(res.body.inquiries[1].last_message).toMatchObject({ content: '곧 승인할게요', from: 'staff' });
  });

  test('내 동호회 목록의 inquiry_count: 받은 문의 목록과 같은 수를, 회원 관리 권한이 있는 사람에게만 준다', async () => {
    const myClub = async (userId, clubId = 1) =>
      (await as(request(app).get('/api/me/clubs'), userId)).body.clubs.find((c) => c.id === clubId);
    expect((await myClub(USERS.minsu)).inquiry_count).toBe(0);

    const id = await openInquiry();
    await ask(1, '가입 신청도 했어요', USERS.jiyoung); // 가입 대기 중인 사람의 문의도 센다
    expect((await myClub(USERS.minsu)).inquiry_count).toBe(2); // 회장
    expect((await myClub(USERS.hyunwoo)).inquiry_count).toBe(2); // 부회장(회원 관리)
    expect((await myClub(USERS.seoyeon)).inquiry_count).toBeUndefined(); // 총무(일정만)
    expect((await myClub(USERS.yuna)).inquiry_count).toBeUndefined(); // 일반 회원
    expect((await myClub(USERS.hyunwoo, 3)).inquiry_count).toBe(0); // 다른 동호회(현우가 회장)에는 섞이지 않는다

    await send(id, '네, 오세요', USERS.hyunwoo);
    expect((await myClub(USERS.minsu)).inquiry_count).toBe(1);
    expect((await inbox(1, USERS.minsu)).body.needs_reply_count).toBe(1);
  });

  test('내 문의 목록에 새 답변이 표시되고, 읽은 곳까지만 읽음이 된다', async () => {
    const id = await openInquiry();
    const r1 = (await send(id, '답변 1', USERS.minsu)).body.sent;
    const r2 = (await send(id, '답변 2', USERS.hyunwoo)).body.sent;
    let list = await sentList(USERS.donghyun);
    expect(list.body).toMatchObject({ new_reply_count: 1, inquiries: [{ id, has_new_reply: true, last_message: { content: '답변 2' } }] });

    // 답변 1까지만 봤으면 답변 2는 아직 새 답변
    expect((await markRead(id, r1.id, USERS.donghyun)).body).toEqual({ has_new_reply: true });
    expect((await markRead(id, r2.id, USERS.donghyun)).body).toEqual({ has_new_reply: false });
    // 예전 메시지를 다시 보내도 되돌아가지 않는다
    expect((await markRead(id, r1.id, USERS.donghyun)).body).toEqual({ has_new_reply: false });
    // 아직 없는 메시지까지 미리 읽음으로 할 수 없다
    await markRead(id, 2000000000, USERS.donghyun);
    await send(id, '답변 3', USERS.minsu);
    list = await sentList(USERS.donghyun);
    expect(list.body.new_reply_count).toBe(1);
  });

  test('읽음 표시는 문의한 사람만(운영진 403), 잘못된 값 400', async () => {
    const id = await openInquiry();
    expect((await markRead(id, 1, USERS.minsu)).status).toBe(403);
    expect((await markRead(id, 'x', USERS.donghyun)).status).toBe(400);
  });

  test('보낸 문의가 없으면 inquiry 는 null, 회원이면 can_send false', async () => {
    expect((await mineAt(1, USERS.donghyun)).body).toEqual({
      club: { id: 1, name: '잠실 셔틀콕즈' }, is_member: false, inquiry: null, can_send: true, blocked_reason: null,
    });
    expect((await mineAt(1, USERS.yuna)).body).toMatchObject({ is_member: true, inquiry: null, can_send: false });
    expect((await mineAt(1, USERS.jiyoung)).body).toMatchObject({ is_member: false, can_send: true }); // 가입 대기
    expect((await mineAt(1, null)).status).toBe(401);
    expect((await mineAt(9999, USERS.donghyun)).status).toBe(404);
  });

  test('이전 메시지는 before·limit 로 나눠 받는다', async () => {
    const id = await openInquiry('1');
    await send(id, '2', USERS.minsu);
    await send(id, '3', USERS.donghyun);
    const page1 = (await read(id, USERS.donghyun, '?limit=2')).body;
    expect(page1.messages.map((m) => m.content)).toEqual(['2', '3']);
    expect(page1.has_more).toBe(true);
    const page2 = (await read(id, USERS.donghyun, `?limit=2&before=${page1.messages[0].id}`)).body;
    expect(page2.messages.map((m) => m.content)).toEqual(['1']);
    expect(page2.has_more).toBe(false);
    expect((await read(id, USERS.donghyun, '?before=-1')).status).toBe(400);
  });
});

describe('문의한 사람이 회원이 되거나 동호회가 없어질 때', () => {
  test('회원이 되면 읽기만 되고 답변 필요에서 빠진다. 탈퇴하면 다시 이어진다', async () => {
    const id = await openInquiry();
    await dbRun(
      "INSERT INTO club_members (club_id, user_id, role, status, joined_at) VALUES (1, ?, 'member', 'approved', '2026-12-01 10:00:00')",
      [USERS.donghyun]
    );
    const mine = await read(id, USERS.donghyun);
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({ can_send: false, inquiry: { closed: true } });
    expect((await send(id, '더 질문', USERS.donghyun)).status).toBe(409);
    expect((await send(id, '답변', USERS.minsu)).status).toBe(409);
    const list = (await inbox(1, USERS.minsu)).body;
    expect(list.needs_reply_count).toBe(0);
    const { clubs } = (await as(request(app).get('/api/me/clubs'), USERS.minsu)).body;
    expect(clubs.find((c) => c.id === 1).inquiry_count).toBe(0);
    expect(list.inquiries[0]).toMatchObject({ closed: true, needs_reply: false, member_status: 'approved' });

    expect((await as(request(app).delete('/api/clubs/1/leave'), USERS.donghyun)).status).toBe(200);
    expect((await send(id, '다시 질문', USERS.donghyun)).status).toBe(201);
  });

  test('문의방이 있어도 동호회 단체 채팅은 따로 하나이고, 문의 내용이 섞이지 않는다', async () => {
    await openInquiry('비밀 질문');
    const res = await as(request(app).get('/api/clubs/1/chat/messages'), USERS.yuna);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('비밀 질문');
    await dbRun("DELETE FROM chat_rooms WHERE type = 'club' AND club_id = 5");
    await ask(5, '새벽에 자리 있나요?', USERS.donghyun);
    await Promise.all([1, 2, 3].map(() => as(request(app).get('/api/clubs/5/chat/messages'), USERS.seoyeon)));
    expect((await dbGet("SELECT COUNT(*) AS cnt FROM chat_rooms WHERE type = 'club' AND club_id = 5")).cnt).toBe(1);
  });

  test('문의한 사람은 동호회 채팅방 소켓에 들어갈 수 없다', async () => {
    await openInquiry();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const socket = connect(`http://127.0.0.1:${server.address().port}`, {
      auth: { token: authHeader(USERS.donghyun).replace('Bearer ', '') },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    const ack = await new Promise((resolve) => socket.emit('chat:join', { clubId: 1 }, resolve));
    expect(ack).toMatchObject({ ok: false, status: 403 });
    socket.disconnect();
    await new Promise((resolve) => server.close(resolve));
  });

  test('동호회를 폐쇄하면 문의방과 메시지도 지워진다', async () => {
    const { id } = (await ask(2, '질문', USERS.yuna)).body.inquiry;
    expect((await as(request(app).delete('/api/clubs/2'), USERS.jiyoung)).status).toBe(200);
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM chat_rooms WHERE id = ?', [id])).cnt).toBe(0);
    expect((await dbGet('SELECT COUNT(*) AS cnt FROM messages WHERE room_id = ?', [id])).cnt).toBe(0);
    expect((await read(id, USERS.yuna)).status).toBe(404);
    expect((await sentList(USERS.yuna)).body.inquiries).toEqual([]);
  });
});
