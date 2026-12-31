import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';

const authHeaders = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

/** 장소의 동호회 목록. 로그인 상태면 토큰을 보내 각 동호회의 my_status(내 가입 상태)도 받는다 */
export async function fetchVenueClubs(venueId, token) {
  const res = await axios.get(`${API_BASE}/api/venues/${venueId}/clubs`, { headers: authHeaders(token) });
  return res.data; // { venue, clubs }
}

/** 동호회 가입 신청. localStorage에 저장된 JWT를 Authorization 헤더에 담아 보낸다 */
export async function joinClub(clubId) {
  const res = await axios.post(`${API_BASE}/api/clubs/${clubId}/join`, null, {
    headers: authHeaders(getToken()),
  });
  return res.data; // { message, membership }
}

/** 내가 가입·신청·운영 중인 동호회 목록 */
export async function fetchMyClubs() {
  const res = await axios.get(`${API_BASE}/api/me/clubs`, { headers: authHeaders(getToken()) });
  return res.data.clubs;
}

/** 동호회 가입 대기자 + 회원 목록 (회장 또는 관리 권한이 있는 운영진) */
export async function fetchClubMembers(clubId) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/members`, { headers: authHeaders(getToken()) });
  return res.data; // { club, my_role, my_role_label, is_president, permissions, pending, members }
}

/** 회원별 참석 통계 (회장, 일정 관리·회원 관리 권한). days: 30 | 90 → { club, days, schedule_count, members } */
export async function fetchClubAttendance(clubId, days) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/attendance`, {
    params: { days },
    headers: authHeaders(getToken()),
  });
  return res.data;
}

/** 지난 일정별 참석 인원 (권한은 위와 같다). days: 30 | 90 → { club, days, schedule_count, avg_attendance, schedules } */
export async function fetchScheduleAttendance(clubId, days) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/attendance/schedules`, {
    params: { days },
    headers: authHeaders(getToken()),
  });
  return res.data;
}

/** 가입 신청 승인/거절. status: 'approved' | 'rejected' */
export async function updateMemberStatus(clubId, userId, status) {
  const res = await axios.put(
    `${API_BASE}/api/clubs/${clubId}/members/${userId}`,
    { status },
    { headers: authHeaders(getToken()) }
  );
  return res.data; // { message, member }
}

/** 동호회 개설 → { message, club } (개설자는 자동으로 회장, 기본 직책 부회장·총무 생성) */
export async function createClub(body) {
  const res = await axios.post(`${API_BASE}/api/clubs`, body, { headers: authHeaders(getToken()) });
  return res.data;
}

/** 동호회 이름/한 줄 소개 수정 (회장 또는 정보 관리 권한) → { message, club } */
export async function updateClub(clubId, body) {
  const res = await axios.put(`${API_BASE}/api/clubs/${clubId}`, body, { headers: authHeaders(getToken()) });
  return res.data;
}

/** 동호회 탈퇴 (본인, 회장 불가) → { message } */
export async function leaveClub(clubId) {
  const res = await axios.delete(`${API_BASE}/api/clubs/${clubId}/leave`, { headers: authHeaders(getToken()) });
  return res.data;
}

/** 회원 직책 부여/변경 (회장만). customRoleId: 직책 ID | null(일반 회원) → { message, member } */
export async function changeMemberRole(clubId, userId, customRoleId) {
  const res = await axios.put(
    `${API_BASE}/api/clubs/${clubId}/members/${userId}/role`,
    { custom_role_id: customRoleId },
    { headers: authHeaders(getToken()) }
  );
  return res.data;
}

/** 회원 내보내기 (회장: 회장 외 전원 / 회원 관리 권한 운영진: 직책 없는 일반 회원만) → { message } */
export async function removeMember(clubId, userId) {
  const res = await axios.delete(`${API_BASE}/api/clubs/${clubId}/members/${userId}`, {
    headers: authHeaders(getToken()),
  });
  return res.data;
}

/* ---------- 회장 전용: 운영진 직책 / 회장 위임 / 동호회 폐쇄 ---------- */

/** 동호회 직책 목록 → [{ id, name, can_manage_schedules, can_manage_members, can_manage_club, sort_order, member_count }] */
export async function fetchClubRoles(clubId) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/roles`, { headers: authHeaders(getToken()) });
  return res.data.roles;
}

/** 직책 추가. body: { name, can_manage_schedules, can_manage_members, can_manage_club } → { message, role } */
export async function createClubRole(clubId, body) {
  const res = await axios.post(`${API_BASE}/api/clubs/${clubId}/roles`, body, { headers: authHeaders(getToken()) });
  return res.data;
}

/** 직책 이름·권한 수정 → { message, role } */
export async function updateClubRole(clubId, roleId, body) {
  const res = await axios.put(`${API_BASE}/api/clubs/${clubId}/roles/${roleId}`, body, {
    headers: authHeaders(getToken()),
  });
  return res.data;
}

/** 직책 삭제 (맡고 있던 회원은 일반 회원으로) → { message, demoted } */
export async function deleteClubRole(clubId, roleId) {
  const res = await axios.delete(`${API_BASE}/api/clubs/${clubId}/roles/${roleId}`, {
    headers: authHeaders(getToken()),
  });
  return res.data;
}

/** 회장 위임 → { message, new_president } */
export async function transferPresident(clubId, userId) {
  const res = await axios.put(
    `${API_BASE}/api/clubs/${clubId}/transfer`,
    { user_id: userId },
    { headers: authHeaders(getToken()) }
  );
  return res.data;
}

/** 동호회 폐쇄 (회장만, 일정·채팅 등 모두 삭제) → { message } */
export async function deleteClub(clubId) {
  const res = await axios.delete(`${API_BASE}/api/clubs/${clubId}`, { headers: authHeaders(getToken()) });
  return res.data;
}
