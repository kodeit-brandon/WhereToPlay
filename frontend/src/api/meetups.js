import axios from 'axios';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';

/**
 * 공개 동호회의 다가오는 일정 (홈 번개 모임 카드용, 로그인 불필요)
 * → [{ id, title, start_at, capacity, attend_count, is_closed, sport, lat, lng, club, venue, club_venue_id }]
 */
export async function fetchMeetups({ days = 7, limit = 20 } = {}) {
  const res = await axios.get(`${API_BASE}/api/meetups?days=${days}&limit=${limit}`);
  return Array.isArray(res.data?.meetups) ? res.data.meetups : [];
}
