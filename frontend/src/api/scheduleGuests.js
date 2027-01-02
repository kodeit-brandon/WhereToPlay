import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const auth = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });

/**
 * 게스트 참여 안내 + 내 신청 (로그인 필요). '급구'는 2026-12-21부터 화면에서 '게스트 필요'라고 부른다
 * → { schedule: { id, title, start_at, end_at, fee, capacity, guest_slots, guest_count, attend_count,
 *                 guest_open, closed_reason, sport, club, venue }, is_member, my_application | null }
 */
export async function fetchGuestSchedule(scheduleId) {
  const res = await axios.get(`${API_BASE}/api/schedules/${scheduleId}/guest`, auth());
  return res.data;
}

/** 게스트 참여 신청 (비회원). message: 한마디(100자 이내) → { message, application } */
export async function applyGuest(scheduleId, message) {
  const body = message ? { message } : {};
  const res = await axios.post(`${API_BASE}/api/schedules/${scheduleId}/guest-applications`, body, auth());
  return res.data;
}

/** 내 게스트 신청 취소 → { message, application } */
export async function cancelGuest(scheduleId) {
  const res = await axios.delete(`${API_BASE}/api/schedules/${scheduleId}/guest-applications/me`, auth());
  return res.data;
}

/**
 * 게스트 신청 목록 (회장·일정 관리 운영진). status 를 주면 그 상태만 ('pending' 등)
 * → { guest_slots, guest_count, applications: [{ id, status, message, created_at, user: { id, nickname, profile_image } }] }
 */
export async function fetchGuestApplications(scheduleId, status) {
  const query = status ? `?status=${status}` : '';
  const res = await axios.get(`${API_BASE}/api/schedules/${scheduleId}/guest-applications${query}`, auth());
  return res.data;
}

/** 게스트 신청 승인·거절 (회장·일정 관리 운영진). status: 'approved' | 'rejected' → { message, application } */
export async function decideGuestApplication(scheduleId, guestId, status) {
  const res = await axios.put(`${API_BASE}/api/schedules/${scheduleId}/guest-applications/${guestId}`, { status }, auth());
  return res.data;
}

/** 확정한 게스트 취소 (회장·일정 관리 운영진, 시작 전). guestId: 일정 상세 attendees.guests 의 guest_id → { message, application } */
export async function removeGuest(scheduleId, guestId) {
  const res = await axios.delete(`${API_BASE}/api/schedules/${scheduleId}/guest-applications/${guestId}`, auth());
  return res.data;
}

/**
 * 그 날짜 일정만 '게스트 필요' 켜기·끄기 (회장·일정 관리 운영진, 2026-12-21)
 * slots: 게스트 인원(1~99) 또는 null(끄기) → { message, schedule }
 */
export async function setGuestSlots(scheduleId, slots) {
  const res = await axios.put(`${API_BASE}/api/schedules/${scheduleId}/guest-slots`, { guest_slots: slots }, auth());
  return res.data;
}
