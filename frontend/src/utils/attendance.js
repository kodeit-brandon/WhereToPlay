import { parseLocal } from './datetime';

/**
 * 회원별 참석 통계 → 화면 문구 (참석 통계 화면)
 *
 * 서버(GET /api/clubs/:clubId/attendance)가 회원마다 주는 값:
 *   { schedule_count, attend, absent, maybe, no_response, attendance_rate, last_attended_at }
 *
 * attendanceLines(member, now) → { count, rate, detail }
 *   count  : '4번 중 3번'
 *   rate   : '75%' (가입한 뒤 열린 일정이 없으면 null → 숫자 칸을 숨긴다)
 *   detail : '마지막 참석 12월 3일 · 응답 없음 1번' / '참석한 일정 없음' / '가입한 뒤 열린 일정이 없어요'
 */
export function attendanceLines(member, now = new Date()) {
  const last = parseLocal(member.last_attended_at);
  const year = last && last.getFullYear() !== now.getFullYear() ? `${last.getFullYear()}년 ` : '';
  const lastText = last ? `마지막 참석 ${year}${last.getMonth() + 1}월 ${last.getDate()}일` : '참석한 일정 없음';

  // 기간 안에는 없어도 그 전에 참석한 적이 있으면 마지막 참석일은 보여 준다
  if (!member.schedule_count) {
    return { count: null, rate: null, detail: last ? lastText : '가입한 뒤 열린 일정이 없어요' };
  }
  return {
    count: `${member.schedule_count}번 중 ${member.attend}번`,
    rate: `${member.attendance_rate}%`,
    detail: member.no_response > 0 ? `${lastText} · 응답 없음 ${member.no_response}번` : lastText,
  };
}
