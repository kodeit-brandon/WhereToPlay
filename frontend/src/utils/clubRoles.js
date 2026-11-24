/**
 * 동호회 역할 표시 공통 규칙
 *  - 회장: role === 'admin'
 *  - 운영진: role === 'member' + custom_role_name (회장이 만든 직책: 부회장, 총무 ...)
 *  - 일반 회원: 직책 없음
 */
export const PRESIDENT_ROLE = 'admin';

const BADGE = {
  president: 'bg-amber-100 text-amber-700',
  staff: 'bg-violet-100 text-violet-700',
  member: 'bg-gray-100 text-gray-600',
};

/** 역할 뱃지 색. customRoleName 이 있으면 운영진 색 */
export function roleBadgeClass(role, customRoleName) {
  if (role === PRESIDENT_ROLE) return BADGE.president;
  if (customRoleName) return BADGE.staff;
  return BADGE.member;
}
