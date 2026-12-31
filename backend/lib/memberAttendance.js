/**
 * 참석 통계 — 운영진이 보는 숫자
 *   회원별(loadMemberAttendance)   : 누가 자주 오고, 누가 요즘 안 오는지
 *   일정별(loadScheduleAttendance) : 지난 일정마다 몇 명이 왔는지
 *
 * [회원별]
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
 * [일정별]
 * 최근 days 일 안에 이미 시작한 일정을 최근 순으로 준다.
 *   attend / maybe / absent : 그날 받은 응답 수. 그 뒤에 탈퇴한 사람의 응답도 센다(그날의 기록이므로)
 *   guests      : 확정된 게스트 수
 *   total       : 참석 인원 = attend + guests (일정 카드의 '참석 확정', 동호회 카드의 평균 인원과 같은 기준)
 *   no_response : 지금 회원 중 응답할 수 있었는데 하지 않은 사람 수 (위 회원별 '응답 없음'과 같은 규칙)
 *   avg_attendance : 일정 한 번에 평균 몇 명이 왔는지, 소수 첫째 자리. 일정이 없으면 null
 *
 * 사용 예)
 *   const { schedule_count, members } = await loadMemberAttendance({ dbGet, dbAll }, clubId, 30);
 *   const { avg_attendance, schedules } = await loadScheduleAttendance({ dbAll }, clubId, 30);
 */

/** 고를 수 있는 기간(일). 첫 값이 기본값이고, 동호회 카드의 활동 지표(30일)와 맞춘다 */
const ATTENDANCE_DAYS = [30, 90];

/** ?days= 값 → 30 | 90, 생략하면 30, 그 밖의 값이면 null */
function parseAttendanceDays(value) {
  if (value === undefined) return ATTENDANCE_DAYS[0];
  return ATTENDANCE_DAYS.find((d) => String(d) === value) ?? null;
}

/**
 * answer: 지금 회원 × 그 회원이 참석할 수 있었던 지난 일정마다 한 줄 (response 가 NULL 이면 응답 없음).
 * 회원별·일정별 통계가 같은 규칙을 쓴다. 자리표시자 순서: 동호회 id, 기간(일), 동호회 id
 * joined_at 은 UTC, 일정 시각은 현지 시각이라 가입 시각을 현지 시각으로 바꿔서 비교한다
 */
const ANSWER_CTE = `
  member AS (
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
    SELECT p.id AS schedule_id, m.user_id, p.start_at, p.in_window,
           COALESCE(rv.response, CASE WHEN g.id IS NOT NULL THEN 'attend' END) AS response
    FROM member m
    JOIN past p ON p.start_at >= m.joined_local
    LEFT JOIN rsvps rv ON rv.schedule_id = p.id AND rv.user_id = m.user_id
    LEFT JOIN schedule_guests g ON g.schedule_id = p.id AND g.user_id = m.user_id AND g.status = 'approved'
    WHERE p.rsvp_deadline IS NULL OR p.rsvp_deadline >= m.joined_local
       OR rv.id IS NOT NULL OR g.id IS NOT NULL
  )`;

/** 많이 참석한 순. 참석 횟수가 같으면 참석률이 높은 순, 그것도 같으면 회원 목록 순서(회장 → 직책 → 가입일) */
async function loadMemberAttendance({ dbGet, dbAll }, clubId, days) {
  const { schedule_count: scheduleCount } = await dbGet(
    `SELECT COUNT(*) AS schedule_count FROM schedules
     WHERE club_id = ? AND start_at < LOCALTIMESTAMP(0)
       AND start_at >= LOCALTIMESTAMP(0) - make_interval(days => ?::int)`,
    [clubId, days]
  );

  const rows = await dbAll(
    `
    WITH ${ANSWER_CTE},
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

/** 지난 일정마다 참석 인원. 최근 일정이 먼저 */
async function loadScheduleAttendance({ dbAll }, clubId, days) {
  const rows = await dbAll(
    `
    WITH ${ANSWER_CTE},
    silent AS (
      SELECT a.schedule_id, COUNT(*) AS no_response
      FROM answer a
      WHERE a.in_window AND a.response IS NULL
      GROUP BY a.schedule_id
    )
    SELECT s.id, s.title, s.start_at, s.capacity, v.name AS venue_name,
           (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'attend') AS attend,
           (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'approved') AS guests,
           (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'maybe') AS maybe,
           (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'absent') AS absent,
           COALESCE(n.no_response, 0) AS no_response
    FROM past p
    JOIN schedules s ON s.id = p.id
    LEFT JOIN venues v ON v.id = s.venue_id
    LEFT JOIN silent n ON n.schedule_id = s.id
    WHERE p.in_window
    ORDER BY s.start_at DESC, s.id DESC
    `,
    [clubId, days, clubId]
  );

  const schedules = rows.map((s) => ({ ...s, total: s.attend + s.guests }));
  const sum = schedules.reduce((n, s) => n + s.total, 0);
  return {
    schedule_count: schedules.length,
    avg_attendance: schedules.length > 0 ? Math.round((sum / schedules.length) * 10) / 10 : null,
    schedules,
  };
}

module.exports = { ATTENDANCE_DAYS, parseAttendanceDays, loadMemberAttendance, loadScheduleAttendance };
