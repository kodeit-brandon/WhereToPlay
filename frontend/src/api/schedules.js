import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const auth = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });

/** 동호회 일정 목록. scope: 'upcoming' | 'past' → { club, my_role, can_manage, schedules } */
export async function fetchClubSchedules(clubId, scope = 'upcoming') {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/schedules?scope=${scope}`, auth());
  return res.data;
}

/** 일정 상세 + 참석자 명단 */
export async function fetchSchedule(scheduleId) {
  const res = await axios.get(`${API_BASE}/api/schedules/${scheduleId}`, auth());
  return res.data.schedule;
}

/** 참석 투표. response: 'attend' | 'absent' | 'maybe' → { message, schedule } */
export async function voteSchedule(scheduleId, response) {
  const res = await axios.post(`${API_BASE}/api/schedules/${scheduleId}/rsvp`, { response }, auth());
  return res.data;
}

/** 새 일정 생성 (회장·일정 관리 운영진) → { message, schedule } */
export async function createSchedule(clubId, body) {
  const res = await axios.post(`${API_BASE}/api/clubs/${clubId}/schedules`, body, auth());
  return res.data;
}

/**
 * 장소 고르기용 검색 (동호회 개설·일정 등록)
 * near: { lat, lng } 에서 가까운 순, q: 장소명·주소·동호회명, sport: 종목, limit: 최대 개수
 * 돌려주는 값: { venues, truncated } — 각 장소에 distance_km(대략 거리)가 붙는다. truncated 면 더 있다는 뜻.
 */
export async function pickVenues({ q, sport, near, limit } = {}) {
  const params = {};
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lng)) params.near = `${near.lat},${near.lng}`;
  if (q) params.q = q;
  if (sport) params.sport = sport;
  if (limit) params.limit = limit;
  const res = await axios.get(`${API_BASE}/api/venues`, { params });
  return { venues: res.data, truncated: res.headers?.['x-venues-truncated'] === '1' };
}

/** 반복 그만하기 (회장·일정 관리 운영진) → { message, removed, kept } */
export async function stopRepeat(repeatId) {
  const res = await axios.post(`${API_BASE}/api/schedule-repeats/${repeatId}/stop`, {}, auth());
  return res.data;
}

/**
 * 일정 수정 (회장·일정 관리 운영진) → { message, schedule }
 * 반복으로 만든 일정이면 body.scope: 'one'(이 날짜만, 기본) | 'following'(앞으로 전부)
 */
export async function updateSchedule(scheduleId, body) {
  const res = await axios.put(`${API_BASE}/api/schedules/${scheduleId}`, body, auth());
  return res.data;
}

/** 일정 삭제 (회장·일정 관리 운영진, 참석 투표도 함께 삭제) → { message } */
export async function deleteSchedule(scheduleId) {
  const res = await axios.delete(`${API_BASE}/api/schedules/${scheduleId}`, auth());
  return res.data;
}
