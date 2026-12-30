/**
 * 참석 통계 API
 *   GET /api/clubs/:clubId/attendance?days=30|90   회원별 참석 횟수 (회장, 일정 관리·회원 관리 권한)
 *
 * 숫자를 세는 규칙은 lib/memberAttendance.js 에 있다.
 *
 * 사용 예)
 *   app.use('/api', createAttendanceRouter({ dbGet, dbAll, clubAuth }));
 *
 * 이 라우터는 router.use(authMiddleware)를 쓰지 않고 라우트마다 붙인다('/api' 아래 다른 주소까지 401이 되면 안 된다).
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { roleLabel } = require('../lib/clubAuth');
const { parseAttendanceDays, loadMemberAttendance } = require('../lib/memberAttendance');

function createAttendanceRouter({ dbGet, dbAll, clubAuth }) {
  const router = express.Router();

  /**
   * 200 → { club: { id, name }, days, schedule_count,
   *         members: [{ user_id, nickname, profile_image, role, custom_role_name, role_label, joined_at,
   *                     schedule_count, attend, absent, maybe, no_response, attendance_rate, last_attended_at }] }
   *  - 바깥 schedule_count 는 기간 안에 열린 일정 수, 회원별 schedule_count 는 그중 그 회원이 가입한 뒤에 열린 수
   * 400 잘못된 동호회 ID·기간 / 401 비로그인 / 403 권한 없음 / 404 없는 동호회
   */
  router.get('/clubs/:clubId/attendance', authMiddleware, async (req, res) => {
    const ctx = await clubAuth.getClubContext(Number(req.params.clubId), req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (!ctx.perms.schedules && !ctx.perms.members) {
      return res
        .status(403)
        .json({ error: '회장 또는 일정·회원 관리 권한이 있는 운영진만 이용할 수 있습니다.' });
    }

    const days = parseAttendanceDays(req.query.days);
    if (!days) return res.status(400).json({ error: 'days는 30 또는 90만 가능합니다.' });

    const { schedule_count, members } = await loadMemberAttendance({ dbGet, dbAll }, ctx.club.id, days);
    return res.json({
      club: { id: ctx.club.id, name: ctx.club.name },
      days,
      schedule_count,
      members: members.map((m) => ({ ...m, role_label: roleLabel(m.role, m.custom_role_name) })),
    });
  });

  return router;
}

module.exports = createAttendanceRouter;
