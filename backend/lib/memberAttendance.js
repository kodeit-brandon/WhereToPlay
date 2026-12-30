/**
 * 회원별 참석 통계 — 운영진이 '누가 자주 오고, 누가 요즘 안 오는지' 보는 숫자
 *
 * 최근 days 일 안에 이미 시작한 일정만, 그 회원이 가입한 뒤에 열린 것만 센다.
 * (늦게 들어온 회원의 참석률이 가입 전 일정 때문에 낮아지지 않게 한다.
 *  가입하기 전에 투표가 마감된 일정도 투표할 수 없었으므로 뺀다. 게스트로 참가했으면 센다)
 *
 *   schedule_count   : 그 회원이 참석할 수 있었던 일정 수
 *   attend / absent / maybe / no_response : 응답별 일정 수 (더하면 schedule_count)
 *   attendance_rate  : attend ÷ schedule_count (%), 0~100 정수. 일정이 없으면 null
 *   last_attended_at : 마지막으로 참석한 일정의 시작 시각. 기간과 상관없이 가입한 뒤 전체에서 찾고, 없으면 null
 *
 * 참석은 '참석' 투표 기준이다(실제 출석 체크는 아직 없다). 게스트로 확정된 뒤 회원이 된 사람이
 * 따로 투표하지 않았으면 그 일정은 참석으로 센다(정원에서도 한 자리를 차지한다).
 *
 * 사용 예)
 *   const { schedule_count, members } = await loadMemberAttendance({ dbGet, dbAll }, clubId, 30);
 */

/** 고를 수 있는 기간(일). 첫 값이 기본값이고, 동호회 카드의 활동 지표(30일)와 맞춘다 */
const ATTENDANCE_DAYS = [30, 90];

/** ?days= 값 → 30 | 90, 생략하면 30, 그 밖의 값이면 null */
function parseAttendanceDays(value) {
  if (value === undefined) return ATTENDANCE_DAYS[0];
  return ATTENDANCE_DAYS.find((d) => String(d) === value) ?? null;
}

/** 많이 참석한 순. 참석 횟수가 같으면 참석률이 높은 순, 그것도 같으면 회원 목록 순서(회장 → 직책 → 가입일) */
async function loadMemberAttendance({ dbGet, dbAll }, clubId, days) {
  const { schedule_count: scheduleCount } = await dbGet(
    `SELECT COUNT(*) AS schedule_count FROM schedules
     WHERE club_id = ? AND start_at < LOCALTIMESTAMP(0)
       AND start_at >= LOCALTIMESTAMP(0) - make_interval(days => ?::int)`,
    [clubId, days]
  );

  // joined_at 은 UTC, 일정 시각은 현지 시각이라 가입 시각을 현지 시각으로 바꿔서 비교한다
  const rows = await dbAll(
    `
    WITH member AS (
      SELECT m.id, m.user_id, m.role, m.custom_role_id, m.joined_at,
             (COALESCE(m.joined_at, m.created_at) AT TIME ZONE 'UTC')::timestamp AS joined_local
      FROM club_members m
      WHERE m.club_id = ? AND m.status = 'approved'
    ),
    past AS (
      SELECT s.id, s.start_at, s.rsvp_deadline,
             s.start_at >= LOCALTIMESTAMP(0) - make_interval(days => ?::int) AS in_window
      FROM schedules s
      WHERE s.club_id = ? AND s.start_at < LOCALTIMESTAMP(0)
    ),
    answer AS (
      SELECT m.user_id, p.start_at, p.in_window,
             COALESCE(rv.response, CASE WHEN g.id IS NOT NULL THEN 'attend' END) AS response
      FROM member m
      JOIN past p ON p.start_at >= m.joined_local
      LEFT JOIN rsvps rv ON rv.schedule_id = p.id AND rv.user_id = m.user_id
      LEFT JOIN schedule_guests g ON g.schedule_id = p.id AND g.user_id = m.user_id AND g.status = 'approved'
      WHERE p.rsvp_deadline IS NULL OR p.rsvp_deadline >= m.joined_local
         OR rv.id IS NOT NULL OR g.id IS NOT NULL
    ),
    stat AS (
      SELECT a.user_id,
             COUNT(*) FILTER (WHERE a.in_window) AS schedule_count,
             COUNT(*) FILTER (WHERE a.in_window AND a.response = 'attend') AS attend,
             COUNT(*) FILTER (WHERE a.in_window AND a.response = 'absent') AS absent,
             COUNT(*) FILTER (WHERE a.in_window AND a.response = 'maybe')  AS maybe,
             COUNT(*) FILTER (WHERE a.in_window AND a.response IS NULL)    AS no_response,
             MAX(a.start_at) FILTER (WHERE a.response = 'attend') AS last_attended_at
      FROM answer a
      GROUP BY a.user_id
    )
    SELECT m.user_id, u.nickname, u.profile_image, m.role, r.name AS custom_role_name, m.joined_at,
           COALESCE(s.schedule_count, 0) AS schedule_count,
           COALESCE(s.attend, 0) AS attend,
           COALESCE(s.absent, 0) AS absent,
           COALESCE(s.maybe, 0) AS maybe,
           COALESCE(s.no_response, 0) AS no_response,
           s.last_attended_at
    FROM member m
    JOIN users u ON u.id = m.user_id
    LEFT JOIN club_roles r ON r.id = m.custom_role_id
    LEFT JOIN stat s ON s.user_id = m.user_id
    ORDER BY COALESCE(s.attend, 0) DESC,
             COALESCE(s.attend::numeric / NULLIF(s.schedule_count, 0), 0) DESC,
             CASE WHEN m.role = 'admin' THEN 0 WHEN r.id IS NOT NULL THEN 1 ELSE 2 END,
             r.sort_order, r.id, m.joined_local, m.id
    `,
    [clubId, days, clubId]
  );

  return {
    schedule_count: scheduleCount,
    members: rows.map((m) => ({
      ...m,
      attendance_rate: m.schedule_count > 0 ? Math.round((m.attend / m.schedule_count) * 100) : null,
    })),
  };
}

module.exports = { ATTENDANCE_DAYS, parseAttendanceDays, loadMemberAttendance };
