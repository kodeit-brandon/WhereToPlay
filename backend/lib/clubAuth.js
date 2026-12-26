/**
 * 동호회 권한 공용 함수 — 회장(role='admin') + 회장이 만든 커스텀 직책(club_roles)
 *
 * server.js 에서 분리했다(동작은 그대로). 동호회·일정 API가 함께 쓴다.
 *
 * 사용 예)
 *   const clubAuth = createClubAuth({ dbGet });
 *   const ctx = await clubAuth.getAuthorizedClubContext(clubId, userId, 'schedules');
 */
// club_members.role 은 'admin'(회장) | 'member' 두 가지뿐이다.
// 운영진은 role='member' + custom_role_id(club_roles) 로 표현하고, 권한은 직책의 플래그로 정한다.
//   can_manage_schedules: 일정 생성·수정·삭제 (+ 투표 전에도 참석자 명단 열람)
//   can_manage_members  : 가입 승인·거절, 일반 회원 내보내기
//   can_manage_club     : 동호회 이름·소개 수정
// 회장은 모든 권한 + 직책 관리·직책 부여·회장 위임·동호회 폐쇄(회장 전용).

const PRESIDENT_ROLE = 'admin';
const PRESIDENT_LABEL = '회장';
const MEMBER_LABEL = '회원';
const PERM_COLUMNS = {
  schedules: 'can_manage_schedules',
  members: 'can_manage_members',
  club: 'can_manage_club',
};
// 새 동호회(및 마이그레이션된 기존 동호회)에 자동으로 만들어지는 기본 직책
const DEFAULT_CLUB_ROLES = [
  { name: '부회장', schedules: 1, members: 1, club: 1, sort_order: 10 },
  { name: '총무', schedules: 1, members: 0, club: 0, sort_order: 20 },
];

/** 회장 / 직책명 / 회원 */
const roleLabel = (role, customRoleName) =>
  role === PRESIDENT_ROLE ? PRESIDENT_LABEL : customRoleName || MEMBER_LABEL;


/** 내 역할·권한을 응답에 실을 때 쓰는 공통 필드 */
const myRoleFields = (ctx) => ({
  my_role: ctx.myRole,
  my_role_label: roleLabel(ctx.myRole, ctx.customRole?.name),
  my_custom_role: ctx.customRole,
  is_president: ctx.isPresident,
  permissions: {
    manage_schedules: ctx.perms.schedules,
    manage_members: ctx.perms.members,
    manage_club: ctx.perms.club,
  },
  can_access_manage: ctx.canAccessManage,
});

const FORBIDDEN_MESSAGE = {
  schedules: '회장 또는 일정 관리 권한이 있는 운영진만 이용할 수 있습니다.',
  members: '회장 또는 회원 관리 권한이 있는 운영진만 이용할 수 있습니다.',
  club: '회장 또는 동호회 정보 관리 권한이 있는 운영진만 이용할 수 있습니다.',
  president: '회장만 이용할 수 있습니다.',
};

function createClubAuth({ dbGet }) {
  /**
   * 동호회 + 요청자의 회원 정보·권한을 한 번에 조회한다. 모든 동호회 API의 권한 검사는 이 함수를 거친다.
   * 승인된 회원(또는 clubs.owner_id 인 회장)이 아니면 403.
   * 반환: { club, isPresident, myRole, customRole, perms: { schedules, members, club }, canAccessManage }
   *     | { status, error }
   */
  async function getClubContext(clubId, userId) {
    if (!Number.isInteger(clubId) || clubId <= 0) {
      return { status: 400, error: '잘못된 동호회 ID입니다.' };
    }
    const club = await dbGet(
      `SELECT c.id, c.name, c.description, c.owner_id, c.max_members, c.recruit_status, c.venue_id,
              v.name AS venue_name, v.sport, v.status AS venue_status,
              (SELECT COUNT(*) FROM club_members a WHERE a.club_id = c.id AND a.status = 'approved') AS member_count
       FROM clubs c JOIN venues v ON v.id = c.venue_id
       WHERE c.id = ?`,
      [clubId]
    );
    if (!club) return { status: 404, error: '동호회를 찾을 수 없습니다.' };

    const me = await dbGet(
      `SELECT m.role, r.id AS custom_role_id, r.name AS custom_role_name,
              r.can_manage_schedules, r.can_manage_members, r.can_manage_club
       FROM club_members m
       LEFT JOIN club_roles r ON r.id = m.custom_role_id AND r.club_id = m.club_id
       WHERE m.club_id = ? AND m.user_id = ? AND m.status = 'approved'`,
      [clubId, userId]
    );
    const isPresident = me?.role === PRESIDENT_ROLE || club.owner_id === userId;
    if (!me && !isPresident) return { status: 403, error: '동호회 회원만 이용할 수 있습니다.' };

    const has = (key) => isPresident || me?.[PERM_COLUMNS[key]] === 1;
    const perms = { schedules: has('schedules'), members: has('members'), club: has('club') };
    const customRole = !isPresident && me?.custom_role_id ? { id: me.custom_role_id, name: me.custom_role_name } : null;
    return {
      club,
      isPresident,
      myRole: isPresident ? PRESIDENT_ROLE : 'member',
      customRole,
      perms,
      // 관리 화면(⚙️ 관리) 진입 가능 여부: 회장이거나 권한이 하나라도 있는 직책
      canAccessManage: isPresident || perms.schedules || perms.members || perms.club,
    };
  }

  /**
   * getClubContext + 권한 확인. need: 'schedules' | 'members' | 'club' | 'president' | 'any'(관리 화면 진입)
   * 반환: ctx | { status, error }
   */
  async function getAuthorizedClubContext(clubId, userId, need) {
    const ctx = await getClubContext(clubId, userId);
    if (ctx.error) return ctx;
    let ok;
    if (need === 'president') ok = ctx.isPresident;
    else if (need === 'any') ok = ctx.canAccessManage;
    else ok = ctx.perms[need];
    if (!ok) {
      return { status: 403, error: FORBIDDEN_MESSAGE[need] || '회장 또는 운영진만 이용할 수 있습니다.' };
    }
    return ctx;
  }

  return { getClubContext, getAuthorizedClubContext };
}

module.exports = {
  createClubAuth,
  PRESIDENT_ROLE,
  PRESIDENT_LABEL,
  MEMBER_LABEL,
  PERM_COLUMNS,
  DEFAULT_CLUB_ROLES,
  FORBIDDEN_MESSAGE,
  roleLabel,
  myRoleFields,
};
