import { formatDate, formatTime, parseLocal } from './datetime';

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

/**
 * 지난 일정별 참석 인원 → 화면 문구 (참석 통계 화면의 '일정별')
 *
 * 서버(GET /api/clubs/:clubId/attendance/schedules)가 일정마다 주는 값:
 *   { start_at, venue_name, capacity, attend, guests, total, maybe, absent, no_response }
 *
 * scheduleAttendanceLines(schedule) → { when, joined, capacity, detail }
 *   when     : '12월 20일 (일) 19:00 · 잠실 배드민턴 체육관' (장소가 없으면 시각만)
 *   joined   : '12명' (회원 참석 + 확정 게스트)
 *   capacity : '정원 16명' (정원이 없으면 null)
 *   detail   : '회원 10명 · 게스트 2명 · 불참 3명 · 미정 1명 · 응답 없음 4명' (회원 말고는 0명이면 뺀다)
 */
export function scheduleAttendanceLines(s) {
  const when = `${formatDate(s.start_at)} ${formatTime(parseLocal(s.start_at))}`;
  const detail = [
    ['회원', s.attend],
    ['게스트', s.guests],
    ['불참', s.absent],
    ['미정', s.maybe],
    ['응답 없음', s.no_response],
  ]
    .filter(([label, n]) => label === '회원' || n > 0)
    .map(([label, n]) => `${label} ${n}명`)
    .join(' · ');
  return {
    when: s.venue_name ? `${when} · ${s.venue_name}` : when,
    joined: `${s.total}명`,
    capacity: s.capacity ? `정원 ${s.capacity}명` : null,
    detail,
  };
}
