import axios from 'axios';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';

/**
 * 다가오는 일정 (로그인 불필요)
 *   기본: 공개 동호회의 일정 (홈 번개 모임 카드)
 *   guest: true → 급구 중인 일정만 (홈 '게스트 모집' 목록, 비공개 동호회의 급구도 포함)
 *   near: '위도,경도'(formatNear) → 그 동네에서 가까운 순으로 limit 개. 없으면 시작이 가까운 순
 * → [{ id, title, start_at, capacity, attend_count, is_closed, guest: { slots, approved, open },
 *      sport, lat, lng, club, venue, club_venue_id }]
 */
export async function fetchMeetups({ days = 7, limit = 20, guest = false, near = '' } = {}) {
  const query = `days=${days}&limit=${limit}${guest ? '&guest=1' : ''}${near ? `&near=${near}` : ''}`;
  const res = await axios.get(`${API_BASE}/api/meetups?${query}`);
  return Array.isArray(res.data?.meetups) ? res.data.meetups : [];
}
