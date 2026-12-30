import axios from 'axios';
import { getToken } from '../auth/tokenStorage';

const API_BASE = process.env.REACT_APP_API_BASE || 'http://localhost:5001';
const auth = () => ({ headers: { Authorization: `Bearer ${getToken()}` } });

/** 이 동호회에 보낸 내 문의 (가입 전 문의) → { club, is_member, inquiry | null, can_send, blocked_reason } */
export async function fetchMyClubInquiry(clubId) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/inquiries/me`, auth());
  return res.data;
}

/** 첫 문의 보내기 (문의방이 없으면 만들어진다) → { message, inquiry, sent } */
export async function startInquiry(clubId, content) {
  const res = await axios.post(`${API_BASE}/api/clubs/${clubId}/inquiries`, { content }, auth());
  return res.data;
}

/** 문의 대화. before(메시지 id)를 주면 그보다 이전 기록 → { my_side, inquiry, messages, has_more, can_send, blocked_reason } */
export async function fetchInquiryMessages(inquiryId, { before, limit = 50 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) params.set('before', String(before));
  const res = await axios.get(`${API_BASE}/api/inquiries/${inquiryId}/messages?${params}`, auth());
  return res.data;
}

/** 이어서 보내기 → { sent } */
export async function sendInquiryMessage(inquiryId, content) {
  const res = await axios.post(`${API_BASE}/api/inquiries/${inquiryId}/messages`, { content }, auth());
  return res.data;
}

/** 화면에 보인 마지막 메시지까지 읽음으로 표시 → { has_new_reply } */
export async function markInquiryRead(inquiryId, lastMessageId) {
  const res = await axios.put(`${API_BASE}/api/inquiries/${inquiryId}/read`, { last_message_id: lastMessageId }, auth());
  return res.data;
}

/** 내가 보낸 문의 목록 (최근 메시지 순) → { new_reply_count, inquiries } */
export async function fetchMyInquiries() {
  const res = await axios.get(`${API_BASE}/api/me/inquiries`, auth());
  return {
    new_reply_count: res.data?.new_reply_count || 0,
    inquiries: Array.isArray(res.data?.inquiries) ? res.data.inquiries : [],
  };
}

/** 동호회가 받은 문의 (회장·회원 관리 권한). 답변이 필요한 문의 먼저 → { needs_reply_count, inquiries } */
export async function fetchClubInquiries(clubId) {
  const res = await axios.get(`${API_BASE}/api/clubs/${clubId}/inquiries`, auth());
  return {
    needs_reply_count: res.data?.needs_reply_count || 0,
    inquiries: Array.isArray(res.data?.inquiries) ? res.data.inquiries : [],
  };
}
