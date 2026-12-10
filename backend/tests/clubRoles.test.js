/**
 * 운영진 직책 권한 테스트 (회장 전용 API)
 * GET    /api/clubs/:clubId/roles
 * POST   /api/clubs/:clubId/roles
 * PUT    /api/clubs/:clubId/roles/:roleId
 * DELETE /api/clubs/:clubId/roles/:roleId
 * PUT    /api/clubs/:clubId/members/:userId/role   { custom_role_id }
 *
 * 동호회 1(잠실 셔틀콕즈): 회장 민수, 부회장 현우(모든 관리 권한), 총무 서연(일정 관리만),
 *                         일반 회원 유나, 가입 대기 지영
 * 부회장은 권한 플래그가 모두 켜져 있어도 직책 관리는 할 수 없어야 한다.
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

const as = (req, userId) => (userId ? req.set('Authorization', authHeader(userId)) : req);

const listRoles = (clubId, userId) => as(request(app).get(`/api/clubs/${clubId}/roles`), userId);
const createRole = (clubId, body, userId) => as(request(app).post(`/api/clubs/${clubId}/roles`).send(body), userId);
const updateRole = (clubId, roleId, body, userId) =>
  as(request(app).put(`/api/clubs/${clubId}/roles/${roleId}`).send(body), userId);
const deleteRole = (clubId, roleId, userId) => as(request(app).delete(`/api/clubs/${clubId}/roles/${roleId}`), userId);
const assignRole = (clubId, targetId, body, userId) =>
  as(request(app).put(`/api/clubs/${clubId}/members/${targetId}/role`).send(body), userId);

const roleId = async (clubId, name) =>
  (await dbGet('SELECT id FROM club_roles WHERE club_id = ? AND name = ?', [clubId, name]))?.id;
const customRoleOf = async (clubId, userId) =>
  (await dbGet('SELECT custom_role_id FROM club_members WHERE club_id = ? AND user_id = ?', [clubId, userId]))
    ?.custom_role_id;

describe('직책 목록 GET /api/clubs/:clubId/roles', () => {
  test('회장은 기본 직책(부회장·총무)과 인원 수를 본다', async () => {
    const res = await listRoles(1, USERS.minsu);
    expect(res.status).toBe(200);
    expect(res.body.roles.map((r) => [r.name, r.member_count])).toEqual([
      ['부회장', 1],
      ['총무', 1],
    ]);
  });

  test('부회장·총무·일반 회원·비회원은 403, 비로그인은 401', async () => {
    for (const u of [USERS.hyunwoo, USERS.seoyeon, USERS.yuna, USERS.donghyun]) {
      expect((await listRoles(1, u)).status).toBe(403);
    }
    expect((await listRoles(1)).status).toBe(401);
  });

  test('서비스 관리자도 동호회 회원이 아니면 403', async () => {
    expect((await listRoles(1, USERS.admin)).status).toBe(403);
  });
});

describe('직책 만들기 POST /api/clubs/:clubId/roles', () => {
  test('모든 관리 권한이 있는 부회장도 직책은 만들 수 없다 (403, 생성 안 됨)', async () => {
    const res = await createRole(1, { name: '부회장2', can_manage_members: true }, USERS.hyunwoo);
    expect(res.status).toBe(403);
    expect(await roleId(1, '부회장2')).toBeUndefined();
  });

  test('회장은 직책을 만든다 — 권한을 생략하면 모두 false', async () => {
    const res = await createRole(1, { name: '경기이사' }, USERS.minsu);
    expect(res.status).toBe(201);
    expect(res.body.role).toMatchObject({
      name: '경기이사',
      can_manage_schedules: false,
      can_manage_members: false,
      can_manage_club: false,
      member_count: 0,
    });
  });

  test('같은 이름은 409, 예약어(회장 등)·잘못된 권한 값은 400', async () => {
    expect((await createRole(1, { name: '총무' }, USERS.minsu)).status).toBe(409);
    expect((await createRole(1, { name: '회장' }, USERS.minsu)).status).toBe(400);
    expect((await createRole(1, { name: '' }, USERS.minsu)).status).toBe(400);
    expect((await createRole(1, { name: '홍보', can_manage_club: 'yes' }, USERS.minsu)).status).toBe(400);
  });

  test('다른 동호회 회장(현우는 3번 회장)이 1번 동호회에 직책을 만들 수 없다', async () => {
    // 현우는 1번에서는 부회장이므로 403
    expect((await createRole(1, { name: '침입' }, USERS.hyunwoo)).status).toBe(403);
    // 3번 회장 현우는 자기 동호회에서는 가능
    expect((await createRole(3, { name: '코치' }, USERS.hyunwoo)).status).toBe(201);
  });
});

describe('직책 수정 PUT /api/clubs/:clubId/roles/:roleId', () => {
  test('부회장은 자기 직책 권한도 바꿀 수 없다 (403, 그대로)', async () => {
    const id = await roleId(1, '총무');
    const res = await updateRole(1, id, { can_manage_members: true }, USERS.hyunwoo);
    expect(res.status).toBe(403);
    const row = await dbGet('SELECT can_manage_members FROM club_roles WHERE id = ?', [id]);
    expect(row.can_manage_members).toBe(0);
  });

  test('회장은 직책 권한을 바꾼다', async () => {
    const id = await roleId(1, '경기이사');
    const res = await updateRole(1, id, { can_manage_schedules: true }, USERS.minsu);
    expect(res.status).toBe(200);
    expect(res.body.role.can_manage_schedules).toBe(true);
  });

  test('다른 동호회의 직책 ID로는 수정할 수 없다 (404)', async () => {
    const otherClubRole = await roleId(2, '총무');
    expect((await updateRole(1, otherClubRole, { name: '바꿈' }, USERS.minsu)).status).toBe(404);
    expect((await dbGet('SELECT name FROM club_roles WHERE id = ?', [otherClubRole])).name).toBe('총무');
  });

  test('수정할 내용이 없으면 400', async () => {
    expect((await updateRole(1, await roleId(1, '경기이사'), {}, USERS.minsu)).status).toBe(400);
  });
});

describe('직책 부여 PUT /api/clubs/:clubId/members/:userId/role', () => {
  test('부회장은 직책을 부여할 수 없다 (403)', async () => {
    const res = await assignRole(1, USERS.yuna, { custom_role_id: await roleId(1, '부회장') }, USERS.hyunwoo);
    expect(res.status).toBe(403);
    expect(await customRoleOf(1, USERS.yuna)).toBeNull();
  });

  test('일반 회원은 자기 자신에게 직책을 줄 수 없다 (403)', async () => {
    const res = await assignRole(1, USERS.yuna, { custom_role_id: await roleId(1, '부회장') }, USERS.yuna);
    expect(res.status).toBe(403);
    expect(await customRoleOf(1, USERS.yuna)).toBeNull();
  });

  test('회장은 회원에게 직책을 주고, 그 회원은 직책 권한을 얻는다', async () => {
    const id = await roleId(1, '경기이사'); // 위에서 일정 관리 권한을 켰다
    const res = await assignRole(1, USERS.yuna, { custom_role_id: id }, USERS.minsu);
    expect(res.status).toBe(200);
    expect(await customRoleOf(1, USERS.yuna)).toBe(id);

    const members = await as(request(app).get('/api/clubs/1/members'), USERS.yuna);
    expect(members.status).toBe(200);
    expect(members.body.permissions).toEqual({ manage_schedules: true, manage_members: false, manage_club: false });
  });

  test('회장은 직책을 해제(null)해 일반 회원으로 되돌린다', async () => {
    const res = await assignRole(1, USERS.yuna, { custom_role_id: null }, USERS.minsu);
    expect(res.status).toBe(200);
    expect(await customRoleOf(1, USERS.yuna)).toBeNull();
    expect((await as(request(app).get('/api/clubs/1/members'), USERS.yuna)).status).toBe(403);
  });

  test('회장 본인의 직책은 바꿀 수 없다 (400)', async () => {
    const res = await assignRole(1, USERS.minsu, { custom_role_id: await roleId(1, '총무') }, USERS.minsu);
    expect(res.status).toBe(400);
  });

  test('다른 동호회의 직책은 줄 수 없다 (404)', async () => {
    const res = await assignRole(1, USERS.yuna, { custom_role_id: await roleId(2, '부회장') }, USERS.minsu);
    expect(res.status).toBe(404);
    expect(await customRoleOf(1, USERS.yuna)).toBeNull();
  });

  test('승인되지 않은 사람(가입 대기 지영, 비회원 동현)에게는 줄 수 없다 (404)', async () => {
    const id = await roleId(1, '총무');
    expect((await assignRole(1, USERS.jiyoung, { custom_role_id: id }, USERS.minsu)).status).toBe(404);
    expect((await assignRole(1, USERS.donghyun, { custom_role_id: id }, USERS.minsu)).status).toBe(404);
  });

  test('custom_role_id 를 보내지 않으면 400', async () => {
    expect((await assignRole(1, USERS.yuna, {}, USERS.minsu)).status).toBe(400);
  });
});

describe('직책 삭제 DELETE /api/clubs/:clubId/roles/:roleId', () => {
  test('부회장은 직책을 삭제할 수 없다 (403)', async () => {
    const id = await roleId(1, '총무');
    expect((await deleteRole(1, id, USERS.hyunwoo)).status).toBe(403);
    expect(await roleId(1, '총무')).toBe(id);
  });

  test('회장이 직책을 삭제하면 그 직책이던 회원은 일반 회원이 되고 권한을 잃는다', async () => {
    const id = await roleId(1, '총무');
    // 삭제 전: 총무 서연은 일정 관리 가능
    expect((await as(request(app).get('/api/clubs/1/members'), USERS.seoyeon)).status).toBe(200);

    const res = await deleteRole(1, id, USERS.minsu);
    expect(res.status).toBe(200);
    expect(res.body.demoted).toBe(1);
    expect(await roleId(1, '총무')).toBeUndefined();
    expect(await customRoleOf(1, USERS.seoyeon)).toBeNull();

    // 삭제 후: 관리 화면 진입 불가
    expect((await as(request(app).get('/api/clubs/1/members'), USERS.seoyeon)).status).toBe(403);
  });

  test('없는 직책은 404', async () => {
    expect((await deleteRole(1, 99999, USERS.minsu)).status).toBe(404);
  });
});
