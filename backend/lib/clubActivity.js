/**
 * 동호회 활동 지표 — 가입 전에 동호회가 실제로 모이는지 보여 주는 숫자
 *
 * 최근 30일 안에 이미 시작한 일정만 센다(앞으로의 일정·반복으로 미리 만든 날짜는 빼서
 * 반복만 걸어 두고 모이지 않는 동호회가 활발해 보이지 않게 한다).
 *
 *   recent_schedule_count : 최근 30일에 시작한 일정 수
 *   avg_attendance        : 그 일정들의 평균 참가 인원(회원 '참석' 응답 + 확정 게스트), 소수 첫째 자리. 일정이 없으면 null
 *   attendance_rate       : 참석률(%) = 지금 회원인 사람의 '참석' 응답 수 ÷ (일정 수 × 지금 회원 수), 0~100 정수.
 *                           일정이나 회원이 없으면 null
 *
 * 참석은 '참석' 투표 기준이다(실제 출석 체크는 아직 없다).
 * 비공개 동호회도 숫자만 보여 준다(일정 제목·참석자 명단은 내보내지 않는다).
 *
 * 사용 예)
 *   const activity = await loadClubActivity(dbAll, [1, 3, 4]);
 *   activity.get(1) // { recent_schedule_count, avg_attendance, attendance_rate }
 */

const ACTIVITY_WINDOW_DAYS = 30;

const EMPTY_ACTIVITY = Object.freeze({
  recent_schedule_count: 0,
  avg_attendance: null,
  attendance_rate: null,
});

/** 동호회 id 목록 → Map(id → 활동 지표). 목록에 없는 동호회는 EMPTY_ACTIVITY */
async function loadClubActivity(dbAll, clubIds) {
  const result = new Map();
  const ids = [...new Set((clubIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) return result;

  const rows = await dbAll(
    `
    WITH recent AS (
      SELECT s.id, s.club_id
      FROM schedules s
      WHERE s.club_id = ANY(?::int[])
        AND s.start_at < LOCALTIMESTAMP(0)
        AND s.start_at >= LOCALTIMESTAMP(0) - make_interval(days => ?::int)
    ),
    per_schedule AS (
      SELECT r.club_id,
             (SELECT COUNT(*) FROM rsvps rv
               WHERE rv.schedule_id = r.id AND rv.response = 'attend')::int AS attend_all,
             (SELECT COUNT(*) FROM rsvps rv
               JOIN club_members m ON m.club_id = r.club_id AND m.user_id = rv.user_id AND m.status = 'approved'
               WHERE rv.schedule_id = r.id AND rv.response = 'attend')::int AS attend_members,
             (SELECT COUNT(*) FROM schedule_guests g
               WHERE g.schedule_id = r.id AND g.status = 'approved')::int AS guests
      FROM recent r
    )
    SELECT p.club_id,
           COUNT(*)::int AS schedule_count,
           SUM(p.attend_all + p.guests)::int AS total_attendance,
           SUM(p.attend_members)::int AS member_attendance,
           (SELECT COUNT(*) FROM club_members m
             WHERE m.club_id = p.club_id AND m.status = 'approved')::int AS member_count
    FROM per_schedule p
    GROUP BY p.club_id
    `,
    [ids, ACTIVITY_WINDOW_DAYS]
  );

  for (const r of rows) {
    const scheduleCount = Number(r.schedule_count);
    const memberCount = Number(r.member_count);
    const total = Number(r.total_attendance);
    const memberAttend = Number(r.member_attendance);
    result.set(Number(r.club_id), {
      recent_schedule_count: scheduleCount,
      avg_attendance: scheduleCount > 0 ? Math.round((total / scheduleCount) * 10) / 10 : null,
      attendance_rate:
        scheduleCount > 0 && memberCount > 0
          ? Math.min(100, Math.round((memberAttend / (scheduleCount * memberCount)) * 100))
          : null,
    });
  }
  return result;
}

/** Map 에서 꺼내되 없으면 빈 지표 (새 객체) */
function activityFor(map, clubId) {
  return { ...(map.get(Number(clubId)) || EMPTY_ACTIVITY) };
}

module.exports = { ACTIVITY_WINDOW_DAYS, EMPTY_ACTIVITY, loadClubActivity, activityFor };
