/**
 * 관리자 동호회 삭제 → 채팅방 소켓 정리 테스트
 *
 * 관리자 API를 routes/admin.js 로 분리하면서 socket.io(io)는 server.js 에 남겼다.
 * 그래서 동호회 삭제 뒤 채팅방 정리는 onClubDeleted 콜백으로 넘겨 받는다.
 * 이 연결이 끊기면 삭제된 동호회 채팅방에 접속해 있던 소켓이 그대로 남으므로, 실제 소켓으로 확인한다.
 *
 * 샘플 데이터: 동호회 1(잠실 셔틀콕즈)의 일반 회원 유나(6), 관리자 7
 */
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const { loadTestServer, authHeader, USERS } = require('./helpers');

let app;
let server;
let close;
let baseUrl;
const sockets = [];

beforeAll(async () => {
  ({ app, server, close } = loadTestServer());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  await new Promise((resolve) => server.close(resolve));
  await close();
});

/** 해당 사용자로 소켓을 연결한다 */
const connectAs = (userId) =>
  new Promise((resolve, reject) => {
    const token = authHeader(userId).replace('Bearer ', '');
    const s = connect(baseUrl, { auth: { token }, transports: ['websocket'], reconnection: false });
    sockets.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });

const emitAck = (s, event, payload) => new Promise((resolve) => s.emit(event, payload, resolve));

test('관리자가 동호회를 삭제하면 그 채팅방에 있던 소켓은 방에서 나가고 메시지를 보낼 수 없다', async () => {
  const s = await connectAs(USERS.yuna);

  expect(await emitAck(s, 'chat:join', { clubId: 1 })).toMatchObject({ ok: true });
  const before = await emitAck(s, 'chat:send', { clubId: 1, content: '삭제 전 메시지' });
  expect(before).toMatchObject({ ok: true });

  const res = await request(app).delete('/api/admin/clubs/1').set('Authorization', authHeader(USERS.admin));
  expect(res.status).toBe(200);

  const after = await emitAck(s, 'chat:send', { clubId: 1, content: '삭제 후 메시지' });
  expect(after).toEqual({ ok: false, error: '채팅방에 먼저 입장해 주세요.' });
});
