/**
 * 동호회 활동 지표 → 화면 문구 (동호회 카드)
 *
 * 서버(GET /api/venues/:venueId/clubs)가 동호회마다 주는 값:
 *   activity: { recent_schedule_count, avg_attendance, attendance_rate }
 *   최근 30일에 이미 시작한 일정만 센다. 평균은 참석 응답 + 확정 게스트, 참석률은 지금 회원 기준(%).
 *
 * activityLines(activity) → { volume, rate } | null
 *   volume : '최근 한 달 일정 8번 · 평균 12명' / '최근 한 달 일정 없음'
 *   rate   : '41%' (일정이 없거나 회원이 없으면 null → 줄을 숨긴다)
 *   activity 가 없으면(예전 서버) null → 활동 줄을 아예 숨긴다.
 */
export function activityLines(activity) {
  if (!activity || typeof activity.recent_schedule_count !== 'number') return null;
  const count = activity.recent_schedule_count;
  if (count <= 0) return { volume: '최근 한 달 일정 없음', rate: null };

  const avg = typeof activity.avg_attendance === 'number' ? Math.round(activity.avg_attendance) : null;
  const volume = avg === null ? `최근 한 달 일정 ${count}번` : `최근 한 달 일정 ${count}번 · 평균 ${avg}명`;
  const rate = typeof activity.attendance_rate === 'number' ? `${activity.attendance_rate}%` : null;
  return { volume, rate };
}
