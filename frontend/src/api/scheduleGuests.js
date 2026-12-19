import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const auth = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });

/**
 * 급구 안내 + 내 신청 (로그인 필요)
 * → { schedule: { id, title, start_at, end_at, fee, capacity, guest_slots, guest_count, attend_count,
 *                 guest_open, closed_reason, sport, club, venue }, is_member, my_application | null }
 */
export async function fetchGuestSchedule(scheduleId) {
  const res = await axios.get(`${API_BASE}/api/schedules/${scheduleId}/guest`, auth());
  return res.data;
}

/** 급구 참여 신청 (비회원). message: 한마디(100자 이내) → { message, application } */
export async function applyGuest(scheduleId, message) {
  const body = message ? { message } : {};
  const res = await axios.post(`${API_BASE}/api/schedules/${scheduleId}/guest-applications`, body, auth());
  return res.data;
}

/** 내 급구 신청 취소 → { message, application } */
export async function cancelGuest(scheduleId) {
  const res = await axios.delete(`${API_BASE}/api/schedules/${scheduleId}/guest-applications/me`, auth());
  return res.data;
}
