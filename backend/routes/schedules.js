/**
 * 일정·참석 API
 *   GET    /api/clubs/:clubId/schedules     동호회 일정 목록 (회원)
 *   POST   /api/clubs/:clubId/schedules     일정 등록, 반복이면 날짜마다 여러 개 (회장·일정 관리 권한)
 *   GET    /api/schedules/:scheduleId       일정 상세 + 응답자 명단 (회원)
 *   POST   /api/schedules/:scheduleId/rsvp  참석 투표 (회원)
 *   PUT    /api/schedules/:scheduleId       일정 수정, 반복 일정이면 '이 날짜만'·'앞으로 전부' (회장·일정 관리 권한)
 *   POST   /api/schedule-repeats/:repeatId/stop  반복 그만하기 (회장·일정 관리 권한)
 *   PUT    /api/schedules/:scheduleId/guest-slots  그 날짜만 '게스트 필요' 켜기·끄기 (회장·일정 관리 권한)
 *   DELETE /api/schedules/:scheduleId       일정 삭제 (회장·일정 관리 권한)
 *   GET    /api/users/me/schedules          내 일정 모아보기
 *   GET    /api/meetups                     번개 모임 카드·게스트 필요 목록 (로그인 불필요)
 *
 * '급구'는 2026-12-21부터 화면에서 '게스트 필요'라고 부른다(브랜든: 정기 운동에 게스트를 초청하는 느낌).
 * 코드·API 이름(guest_slots, schedule_guests 등)은 그대로 둔다.
 *
 * server.js 에서 분리했다(동작은 그대로). 주소가 여러 갈래라 '/api' 에 붙인다.
 *
 * 사용 예)
 *   app.use('/api', createSchedulesRouter({ dbGet, dbAll, dbRun, clubAuth }));
 *
 * 이 라우터는 router.use(authMiddleware)를 쓰지 않고 라우트마다 붙인다.
 * ('/api' 아래 다른 주소까지 401이 되면 안 되고, 번개 모임은 비로그인도 본다)
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { myRoleFields } = require('../lib/clubAuth');
const { idParamPlain, optionalInt } = require('../lib/params');
const { createScheduleHelpers, RSVP_RESPONSES, SCHEDULE_SELECT, scheduleDto } = require('../lib/schedules');
const { expandRepeatDates, parseRepeatRule } = require('../lib/repeat');
const { createRepeatFiller } = require('../lib/repeatFill');
const { NEAR_ERROR, parseNear, distanceKmSql, distanceParams } = require('../lib/geo');

/** 다가오는 일정 목록의 최대 개수. 반복 하나가 60개까지 만들 수 있어 넉넉히 둔다 */
const UPCOMING_LIMIT = 300;

const DAY_MS = 86400000;
/** 'YYYY-MM-DD' 에 days 일을 더한다 */
function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}
/** 두 'YYYY-MM-DD' 사이 날수 */
function daysBetween(from, to) {
  const t = (v) => {
    const [y, m, d] = v.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(to) - t(from)) / DAY_MS);
}

function createSchedulesRouter({ dbGet, dbAll, dbRun, dbTransaction, clubAuth }) {
  const { getClubContext, getAuthorizedClubContext } = clubAuth;
  const { getScheduleDetail, validateScheduleInput } = createScheduleHelpers({ dbGet, dbAll });
  const { fillRepeat, fillClubRepeats, fillDueRepeatsThrottled } = createRepeatFiller({ dbGet, dbAll, dbTransaction });
  const router = express.Router();

  /**
   * GET /api/clubs/:clubId/schedules?scope=upcoming|past  (인증 + 승인된 회원)
   * 200 → { club, my_role, can_manage, schedules: [...] }
   *  - upcoming(기본): 시작 전 일정, 가까운 순 (최대 300개) / past: 지난 일정, 최근 순 (최대 30개)
   *    반복 일정은 8주치(평일 매일이면 40개)를 미리 만들므로 upcoming 은 넉넉히 준다
   *  - 보여 주기 전에 이 동호회의 반복 일정 중 모자란 날짜(앞으로 8주)를 먼저 채운다 (lib/repeatFill.js)
   */
  router.get('/clubs/:clubId/schedules', authMiddleware, async (req, res) => {
    const ctx = await getClubContext(Number(req.params.clubId), req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (req.query.scope !== 'past') await fillClubRepeats(ctx.club.id);

    const past = req.query.scope === 'past';
    const rows = await dbAll(
      `${SCHEDULE_SELECT}
       WHERE s.club_id = ? AND s.start_at ${past ? '<' : '>='} LOCALTIMESTAMP(0)
       GROUP BY s.id, v.id, u.id
       ORDER BY s.start_at ${past ? 'DESC' : 'ASC'}
       LIMIT ${past ? 30 : UPCOMING_LIMIT}`,
      [req.user.id, req.user.id, ctx.club.id]
    );

    return res.json({
      club: {
        id: ctx.club.id,
        name: ctx.club.name,
        venue_id: ctx.club.venue_id,
        venue_name: ctx.club.venue_name,
        venue_status: ctx.club.venue_status, // 'approved' | 'pending' | 'rejected'
        sport: ctx.club.sport,
        member_count: ctx.club.member_count,
        max_members: ctx.club.max_members,
      },
      ...myRoleFields(ctx),
      // 일정 생성·수정·삭제 가능 여부 (회장 또는 일정 관리 권한)
      can_manage: ctx.perms.schedules,
      schedules: rows.map(scheduleDto),
    });
  });


  /**
   * POST /api/clubs/:clubId/schedules  (인증 + 회장 또는 일정 관리 권한)
   * Body: { title, start_at, end_at?, venue_id?, capacity?, fee?, rsvp_deadline?, description?, guest_slots?, repeat? }
   *   - guest_slots: '게스트 필요' 인원(비회원 게스트, 1~99, 정원 이하). 생략·null 이면 게스트를 받지 않는다.
   *   - 날짜는 'YYYY-MM-DDTHH:MM' (input[type=datetime-local] 형식) 또는 'YYYY-MM-DD HH:MM'
   *   - venue_id 생략 시 동호회 기본 장소
   *   - repeat: { weekdays: [0~6], interval_weeks: 1|2, until?: 'YYYY-MM-DD' } 를 주면 반복 일정이다 (2026-12-21).
   *     반복 규칙을 schedule_repeats 에 저장하고, start_at 의 날짜부터 고른 요일마다 같은 시각으로 일정을 하나씩 만든다.
   *     until 이 있으면 끝나는 날까지 한 번에(6개월·60개 한도), 없으면 끝없이 반복하며 앞으로 8주치만 만들어 두고
   *     서버가 매일 이어서 채운다(lib/repeatFill.js).
   *     반복 일정에는 guest_slots·rsvp_deadline 을 줄 수 없다(400). 게스트는 매주 필요한 게 아니라서
   *     사람이 모자란 날에만 일정 창에서 켠다(PUT /api/schedules/:id/guest-slots).
   * 201 → { message, schedule }  (반복이면 { message, count, schedule_ids, schedule: 첫 일정, repeat_id, endless })
   */
  router.post('/clubs/:clubId/schedules', authMiddleware, async (req, res) => {
    const ctx = await getAuthorizedClubContext(Number(req.params.clubId), req.user.id, 'schedules');
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });

    if (req.body?.repeat != null) return createRepeatingSchedules(req, res, ctx);

    const parsed = await validateScheduleInput(req.body, ctx.club);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const { title, description, startAt, endAt, capacity, fee, deadline, venueId: finalVenueId, guestSlots } = parsed.data;

    const { lastID } = await dbRun(
      `INSERT INTO schedules (club_id, venue_id, created_by, title, description, start_at, end_at, capacity, fee,
                              rsvp_deadline, guest_slots)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ctx.club.id, finalVenueId, req.user.id, title, description, startAt, endAt, capacity, fee, deadline, guestSlots]
    );
    const schedule = await getScheduleDetail(lastID, req.user.id);
    return res.status(201).json({ message: '새 일정이 등록되었습니다.', schedule });
  });

  /** 반복 일정 만들기 (POST /api/clubs/:clubId/schedules 에 repeat 가 있을 때) */
  async function createRepeatingSchedules(req, res, ctx) {
    const body = req.body;
    if (typeof body.repeat !== 'object' || Array.isArray(body.repeat)) {
      return res.status(400).json({ error: '반복 설정이 올바르지 않습니다.' });
    }
    if (body.guest_slots != null && body.guest_slots !== '') {
      return res.status(400).json({
        error: "반복 일정에는 '게스트 필요'를 함께 정할 수 없어요. 사람이 모자란 날의 일정 창에서 켜 주세요.",
      });
    }
    if (body.rsvp_deadline) {
      return res.status(400).json({ error: '반복 일정에는 투표 마감을 정할 수 없어요. 날짜마다 모임 시작 전까지 투표할 수 있어요.' });
    }
    const { guest_slots: _g, rsvp_deadline: _d, repeat, ...rest } = body;
    const parsed = await validateScheduleInput(rest, ctx.club);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;

    const firstDate = d.startAt.slice(0, 10);
    const parsedRule = parseRepeatRule(firstDate, repeat);
    if (parsedRule.error) return res.status(400).json({ error: parsedRule.error });
    const { rule } = parsedRule;
    if (rule.until) {
      // 끝나는 날이 있으면 한 번에 만들므로 개수 한도를 먼저 본다
      const expanded = expandRepeatDates(firstDate, repeat);
      if (expanded.error) return res.status(400).json({ error: expanded.error });
    }

    const { lastID: repeatId } = await dbRun(
      `INSERT INTO schedule_repeats (club_id, created_by, venue_id, title, description, capacity, fee, weekdays,
                                     interval_weeks, start_date, until_date, start_time, end_time, end_day_offset)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?::int[], ?, ?, ?, ?, ?, ?)`,
      [
        ctx.club.id,
        req.user.id,
        d.venueId,
        d.title,
        d.description,
        d.capacity,
        d.fee,
        rule.weekdays,
        rule.intervalWeeks,
        rule.startDate,
        rule.until,
        d.startAt.slice(11),
        d.endAt ? d.endAt.slice(11) : null,
        d.endAt ? daysBetween(firstDate, d.endAt.slice(0, 10)) : 0,
      ]
    );

    let ids;
    try {
      await fillRepeat(repeatId);
      // 규칙을 저장한 직후 다른 회원이 일정을 열면 그 요청이 날짜를 먼저 채울 수 있다.
      // 그래서 '내가 만든 것'이 아니라 이 규칙으로 만들어진 일정을 모두 센다.
      ids = (await dbAll('SELECT id FROM schedules WHERE repeat_id = ? ORDER BY start_at, id', [repeatId])).map((r) => r.id);
    } catch (err) {
      // 날짜를 못 만들었으면 규칙도 남기지 않는다
      await dbRun('DELETE FROM schedule_repeats WHERE id = ?', [repeatId]).catch(() => {});
      throw err;
    }
    if (ids.length === 0) {
      await dbRun('DELETE FROM schedule_repeats WHERE id = ?', [repeatId]);
      return res.status(400).json({ error: '고른 기간 안에 해당 요일이 없어요. 요일이나 끝나는 날을 바꿔 주세요.' });
    }
    const schedule = await getScheduleDetail(ids[0], req.user.id);
    const message = rule.until
      ? `반복 일정 ${ids.length}개를 등록했습니다.`
      : `반복 일정을 등록했습니다. 앞으로 8주치 ${ids.length}개를 만들었고, 그 뒤로도 계속 이어서 만들어요.`;
    return res.status(201).json({
      message,
      count: ids.length,
      schedule_ids: ids,
      schedule,
      repeat_id: repeatId,
      endless: !rule.until,
    });
  }

  /**
   * POST /api/schedule-repeats/:repeatId/stop  (회장 또는 일정 관리 권한, 2026-12-21)
   * 반복 그만하기: 이 규칙으로 더는 일정을 만들지 않는다.
   * 앞으로의 날짜 중 아무도 응답하지 않았고(참석 투표·게스트 신청 없음), 게스트 필요도 켜지 않았고,
   * '이 날짜만' 고치지도 않은 날짜는 지운다. 그런 손이 간 날짜는 남긴다(운영진이 하나씩 지울 수 있다).
   * 이미 지난 일정은 그대로 둔다.
   * 200 → { message, removed, kept }   이미 그만둔 반복이면 409
   */
  router.post('/schedule-repeats/:repeatId/stop', authMiddleware, async (req, res) => {
    const repeatId = idParamPlain(req.params.repeatId);
    if (!repeatId) return res.status(400).json({ error: '잘못된 반복 ID입니다.' });
    const repeat = await dbGet('SELECT id, club_id, stopped_at FROM schedule_repeats WHERE id = ?', [repeatId]);
    if (!repeat) return res.status(404).json({ error: '반복 일정을 찾을 수 없습니다.' });
    const ctx = await getAuthorizedClubContext(repeat.club_id, req.user.id, 'schedules');
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (repeat.stopped_at) return res.status(409).json({ error: '이미 그만둔 반복이에요.' });

    const FUTURE = 'repeat_id = ? AND start_at > LOCALTIMESTAMP(0)';
    const UNTOUCHED = `guest_slots IS NULL AND repeat_custom = 0
      AND NOT EXISTS (SELECT 1 FROM rsvps r WHERE r.schedule_id = schedules.id)
      AND NOT EXISTS (SELECT 1 FROM schedule_guests g WHERE g.schedule_id = schedules.id)`;
    const [, removed] = await dbTransaction([
      {
        sql: "UPDATE schedule_repeats SET stopped_at = (now() AT TIME ZONE 'UTC') WHERE id = ? AND stopped_at IS NULL",
        params: [repeatId],
        mustChange: true,
      },
      { sql: `DELETE FROM schedules WHERE ${FUTURE} AND ${UNTOUCHED}`, params: [repeatId] },
    ]).catch((err) => {
      if (err.code === 'TX_CONFLICT') return [null, null];
      throw err;
    });
    if (!removed) return res.status(409).json({ error: '이미 그만둔 반복이에요.' });

    const { kept } = await dbGet(`SELECT COUNT(*) AS kept FROM schedules WHERE ${FUTURE}`, [repeatId]);
    let message = '반복을 그만했어요.';
    if (removed.changes > 0) message += ` 앞으로의 일정 ${removed.changes}개를 지웠어요.`;
    if (kept > 0) message += ` 응답이 있거나 따로 손본 일정 ${kept}개는 남겨 뒀어요.`;
    return res.json({ message, removed: removed.changes, kept });
  });

  /**
   * GET /api/schedules/:scheduleId  (인증 + 해당 동호회 승인 회원)
   * 200 → { schedule: { ...일정, attendees: { attend, maybe, absent } } }
   */
  router.get('/schedules/:scheduleId', authMiddleware, async (req, res) => {
    const scheduleId = Number(req.params.scheduleId);
    if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ error: '잘못된 일정 ID입니다.' });
    }
    const base = await dbGet('SELECT club_id FROM schedules WHERE id = ?', [scheduleId]);
    if (!base) return res.status(404).json({ error: '일정을 찾을 수 없습니다.' });

    const ctx = await getClubContext(base.club_id, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });

    return res.json({ schedule: await getScheduleDetail(scheduleId, req.user.id) });
  });

  /**
   * POST /api/schedules/:scheduleId/rsvp  (인증 + 해당 동호회 승인 회원)
   * Body: { response: 'attend' | 'absent' | 'maybe', comment? }
   * 처음이면 투표, 이미 했으면 수정(덮어쓰기). 모임 시작·투표 마감 후에는 불가.
   * 정원이 찼으면 '참석'만 막고 불참/미정 변경은 허용. 정원은 회원 참석 + 급구로 확정된 비회원을 합쳐 센다.
   * 게스트로 신청·확정된 뒤 회원이 된 사람이 투표하면 게스트 신청은 취소되고 투표로 바뀐다(한 사람이 두 자리를 차지하지 않게).
   * 200 → { message, schedule: { ...일정, attendees } }
   */
  router.post('/schedules/:scheduleId/rsvp', authMiddleware, async (req, res) => {
    const scheduleId = Number(req.params.scheduleId);
    const response = req.body?.response;
    const comment = req.body?.comment == null ? null : String(req.body.comment).trim().slice(0, 100);

    if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ error: '잘못된 일정 ID입니다.' });
    }
    if (!RSVP_RESPONSES.includes(response)) {
      return res.status(400).json({ error: "response는 'attend', 'absent', 'maybe' 중 하나여야 합니다." });
    }

    const schedule = await dbGet(
      `SELECT id, club_id, capacity,
              (start_at <= LOCALTIMESTAMP(0))::int AS is_started,
              (rsvp_deadline IS NOT NULL AND rsvp_deadline <= LOCALTIMESTAMP(0))::int AS is_deadline_passed
       FROM schedules WHERE id = ?`,
      [scheduleId]
    );
    if (!schedule) return res.status(404).json({ error: '일정을 찾을 수 없습니다.' });

    const ctx = await getClubContext(schedule.club_id, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });

    if (schedule.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정입니다.' });
    if (schedule.is_deadline_passed === 1) return res.status(409).json({ error: '참석 투표가 마감된 일정입니다.' });

    // 일정 줄을 먼저 잠가서 같은 일정의 투표·게스트 승인을 한 번에 하나씩 처리한다.
    // (PostgreSQL 은 정원 확인과 저장을 한 문장으로 해도, 동시에 들어온 요청끼리는 서로의 참석을 못 봐서 정원을 넘을 수 있다)
    const saved = await dbTransaction([
      { sql: 'SELECT id FROM schedules WHERE id = ? FOR UPDATE', params: [scheduleId], mustChange: true },
      {
        sql: `INSERT INTO rsvps (schedule_id, user_id, response, comment, updated_at)
       SELECT ?::int, ?::int, ?, ?, (now() AT TIME ZONE 'UTC')
       WHERE ?::text <> 'attend'
          OR (SELECT capacity FROM schedules WHERE id = ?) IS NULL
          OR (SELECT COUNT(*) FROM rsvps WHERE schedule_id = ? AND response = 'attend' AND user_id <> ?)
             + (SELECT COUNT(*) FROM schedule_guests WHERE schedule_id = ? AND status = 'approved' AND user_id <> ?)
             < (SELECT capacity FROM schedules WHERE id = ?)
       ON CONFLICT (schedule_id, user_id) DO UPDATE SET
         response = excluded.response,
         comment = COALESCE(excluded.comment, rsvps.comment),
         updated_at = (now() AT TIME ZONE 'UTC')`,
        params: [
          scheduleId, req.user.id, response, comment,
          response, scheduleId, scheduleId, req.user.id, scheduleId, req.user.id, scheduleId,
        ],
        mustChange: true,
      },
      {
        sql: `UPDATE schedule_guests SET status = 'cancelled', updated_at = (now() AT TIME ZONE 'UTC')
              WHERE schedule_id = ? AND user_id = ? AND status IN ('pending', 'approved')`,
        params: [scheduleId, req.user.id],
      },
    ]).catch((err) => {
      if (err.code === 'TX_CONFLICT') return { conflictStep: err.step };
      throw err;
    });
    if (saved.conflictStep === 0) return res.status(404).json({ error: '일정을 찾을 수 없습니다.' });
    if (saved.conflictStep === 1) {
      return res.status(409).json({ error: '참석 정원이 마감되었습니다. 불참 또는 미정으로만 응답할 수 있어요.' });
    }

    const MESSAGES = { attend: '참석으로 투표했어요!', absent: '불참으로 투표했어요.', maybe: '미정으로 투표했어요.' };
    return res.json({ message: MESSAGES[response], schedule: await getScheduleDetail(scheduleId, req.user.id) });
  });

  /** 일정 + 그 동호회에 대한 내 권한 (회장 또는 일정 관리 권한만 통과) */
  async function getScheduleManageContext(scheduleIdRaw, userId) {
    const scheduleId = idParamPlain(scheduleIdRaw);
    if (!scheduleId) return { status: 400, error: '잘못된 일정 ID입니다.' };
    const schedule = await dbGet(
      `SELECT id, club_id, title, capacity, guest_slots, start_at, repeat_id, repeat_date,
              (start_at <= LOCALTIMESTAMP(0))::int AS is_started
       FROM schedules WHERE id = ?`,
      [scheduleId]
    );
    if (!schedule) return { status: 404, error: '일정을 찾을 수 없습니다.' };
    const ctx = await getAuthorizedClubContext(schedule.club_id, userId, 'schedules');
    if (ctx.error) return ctx;
    return { ...ctx, schedule };
  }

  /**
   * PUT /api/schedules/:scheduleId  (회장 또는 일정 관리 권한)
   * Body: 일정 생성과 동일 { title, start_at, end_at?, venue_id?, capacity?, fee?, rsvp_deadline?, description?, guest_slots? }
   * 이미 시작한 일정은 수정 불가. 정원은 현재 참석 인원(회원 + 확정된 급구 참가자)보다 적게 줄일 수 없다.
   * guest_slots 키가 없으면 급구 인원은 그대로 둔다(예전 화면 호환). null 이면 급구를 끈다(이미 확정된 참가자는 남는다).
   * 급구 인원은 이미 확정된 급구 참가자 수보다 적게 줄일 수 없다.
   * 반복으로 만든 일정이면 scope 를 줄 수 있다 (2026-12-21):
   *   scope: 'one'(기본) → 이 날짜만 고친다. 이 날짜는 '따로 고친 날짜'가 되어 나중의 '앞으로 전부' 수정이 건드리지 않는다.
   *   scope: 'following' → 이 날짜와 그 뒤 날짜를 모두 고친다(updateFollowing 참고).
   * 200 → { message, schedule }  (following 이면 { message, schedule, updated, skipped })
   */
  router.put('/schedules/:scheduleId', authMiddleware, async (req, res) => {
    const ctx = await getScheduleManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (ctx.schedule.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정은 수정할 수 없습니다.' });

    const scope = req.body?.scope ?? 'one';
    if (scope !== 'one' && scope !== 'following') {
      return res.status(400).json({ error: "scope 는 'one' 또는 'following' 이어야 합니다." });
    }
    if (scope === 'following') {
      if (!ctx.schedule.repeat_id) return res.status(400).json({ error: '반복으로 만든 일정이 아니에요.' });
      return updateFollowing(req, res, ctx);
    }

    const parsed = await validateScheduleInput(req.body, ctx.club);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;

    const guestSlots = d.guestSlotsGiven ? d.guestSlots : ctx.schedule.guest_slots;
    if (guestSlots != null && d.capacity != null && guestSlots > d.capacity) {
      return res.status(400).json({ error: '게스트 인원은 정원보다 많을 수 없습니다.' });
    }

    const { cnt, guests } = await dbGet(
      `SELECT (SELECT COUNT(*) FROM rsvps WHERE schedule_id = ? AND response = 'attend') AS cnt,
              (SELECT COUNT(*) FROM schedule_guests WHERE schedule_id = ? AND status = 'approved') AS guests`,
      [ctx.schedule.id, ctx.schedule.id]
    );
    if (d.capacity != null && d.capacity < cnt + guests) {
      const total = cnt + guests;
      const who = guests > 0 ? `회원 ${cnt}명과 게스트 ${guests}명이` : `${cnt}명이`;
      return res.status(400).json({ error: `이미 ${who} 참석해요. 정원을 ${total}명 이상으로 설정해 주세요.` });
    }
    if (guestSlots != null && guestSlots < guests) {
      return res.status(400).json({ error: `게스트가 이미 ${guests}명 확정됐어요. 게스트 인원을 ${guests}명 이상으로 설정해 주세요.` });
    }

    // 반복 일정의 한 날짜를 고치면 '따로 고친 날짜'로 표시한다
    await dbRun(
      `UPDATE schedules SET title = ?, description = ?, start_at = ?, end_at = ?, venue_id = ?,
                            capacity = ?, fee = ?, rsvp_deadline = ?, guest_slots = ?,
                            repeat_custom = CASE WHEN repeat_id IS NULL THEN 0 ELSE 1 END
       WHERE id = ?`,
      [d.title, d.description, d.startAt, d.endAt, d.venueId, d.capacity, d.fee, d.deadline, guestSlots, ctx.schedule.id]
    );
    const message = ctx.schedule.repeat_id ? '이 날짜 일정만 수정했습니다.' : '일정을 수정했습니다.';
    return res.json({ message, schedule: await getScheduleDetail(ctx.schedule.id, req.user.id) });
  });

  /**
   * '앞으로 전부' 수정 (PUT /api/schedules/:scheduleId 에 scope: 'following')
   * 제목·설명·시간·장소·정원·참가비를 이 날짜와 그 뒤의 반복 날짜에 모두 적용하고, 반복 규칙도 바꿔서
   * 앞으로 새로 만들어질 날짜도 같은 값이 된다.
   *  - 이 날짜보다 앞 날짜, 이미 시작한 날짜는 그대로 둔다.
   *  - '이 날짜만'으로 따로 고친 날짜는 건너뛴다(skipped). 지금 고치는 날짜는 다시 반복 묶음을 따른다.
   *  - 참석 투표·게스트 필요·게스트 신청은 날짜마다 그대로 둔다. guest_slots 는 보내도 무시한다.
   *  - 날짜는 옮길 수 없다(요일을 바꾸려면 반복을 그만하고 새로 만든다). 투표 마감도 정할 수 없다.
   *  - 정원을 줄일 때 어느 날짜든 이미 참석한 인원보다 적어지면 400 (그 날짜를 알려 준다).
   */
  async function updateFollowing(req, res, ctx) {
    const { guest_slots: _g, rsvp_deadline: deadlineRaw, scope: _s, ...rest } = req.body;
    if (deadlineRaw) {
      return res.status(400).json({ error: "'앞으로 전부' 수정에서는 투표 마감을 정할 수 없어요. 날짜마다 '이 날짜만'으로 정해 주세요." });
    }
    const parsed = await validateScheduleInput(rest, ctx.club);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;

    const date = ctx.schedule.start_at.slice(0, 10);
    if (d.startAt.slice(0, 10) !== date) {
      return res.status(400).json({
        error: "'앞으로 전부'로는 날짜를 옮길 수 없어요. 이 날짜만 옮기거나, 요일을 바꾸려면 반복을 그만하고 새로 만들어 주세요.",
      });
    }
    const startTime = d.startAt.slice(11);
    const endTime = d.endAt ? d.endAt.slice(11) : null;
    const endOffset = d.endAt ? daysBetween(date, d.endAt.slice(0, 10)) : 0;

    // 바꿀 날짜: 이 날짜와 그 뒤의 시작 전 날짜 (따로 고친 날짜는 빼고, 지금 고치는 날짜는 넣는다)
    const fromDate = ctx.schedule.repeat_date || date;
    const targets = await dbAll(
      `SELECT s.id, s.start_at, s.guest_slots, s.repeat_custom,
              (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'attend')
              + (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'approved') AS joined
       FROM schedules s
       WHERE s.repeat_id = ? AND s.start_at > LOCALTIMESTAMP(0)
         AND (s.repeat_date >= ?::date OR s.id = ?)
       ORDER BY s.start_at`,
      [ctx.schedule.repeat_id, fromDate, ctx.schedule.id]
    );
    const updating = targets.filter((t) => t.repeat_custom === 0 || t.id === ctx.schedule.id);
    const skipped = targets.length - updating.length;

    if (d.capacity != null) {
      const over = updating.find((t) => t.joined > d.capacity || (t.guest_slots != null && t.guest_slots > d.capacity));
      if (over) {
        const [, mo, dd] = over.start_at.slice(0, 10).split('-').map(Number);
        return res.status(400).json({
          error: `${mo}월 ${dd}일 일정에 이미 ${Math.max(over.joined, over.guest_slots ?? 0)}명이 잡혀 있어요. 정원을 그보다 크게 정해 주세요.`,
        });
      }
    }

    const steps = updating.map((t) => {
      const day = t.start_at.slice(0, 10);
      const startAt = `${day} ${startTime}`;
      return {
        sql: `UPDATE schedules SET title = ?, description = ?, start_at = ?, end_at = ?, venue_id = ?, capacity = ?, fee = ?,
                     rsvp_deadline = CASE WHEN rsvp_deadline > ?::timestamp THEN NULL ELSE rsvp_deadline END,
                     repeat_custom = 0
              WHERE id = ?`,
        params: [
          d.title,
          d.description,
          startAt,
          endTime ? `${addDays(day, endOffset)} ${endTime}` : null,
          d.venueId,
          d.capacity,
          d.fee,
          startAt,
          t.id,
        ],
      };
    });
    steps.push({
      sql: `UPDATE schedule_repeats SET title = ?, description = ?, venue_id = ?, capacity = ?, fee = ?,
                   start_time = ?, end_time = ?, end_day_offset = ?
            WHERE id = ?`,
      params: [d.title, d.description, d.venueId, d.capacity, d.fee, startTime, endTime, endOffset, ctx.schedule.repeat_id],
    });
    await dbTransaction(steps);

    let message = `이 날짜부터 반복 일정 ${updating.length}개를 수정했습니다.`;
    if (skipped > 0) message += ` 따로 고친 날짜 ${skipped}개는 그대로 뒀어요.`;
    return res.json({
      message,
      updated: updating.length,
      skipped,
      schedule: await getScheduleDetail(ctx.schedule.id, req.user.id),
    });
  }

  /**
   * PUT /api/schedules/:scheduleId/guest-slots  (회장 또는 일정 관리 권한, 2026-12-21)
   * Body: { guest_slots: 1~99 | null }
   * 그 날짜 일정만 '게스트 필요'를 켜거나(인원) 끈다(null). 전체 수정 양식을 열지 않고 일정 창에서 바로 바꾸는 용도.
   * 정원보다 많게, 이미 확정된 게스트 수보다 적게는 못 정한다(400). 시작한 일정은 409.
   * 끄더라도 이미 확정된 게스트는 그대로 참여한다.
   * 200 → { message, schedule }
   */
  router.put('/schedules/:scheduleId/guest-slots', authMiddleware, async (req, res) => {
    const ctx = await getScheduleManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (ctx.schedule.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정은 바꿀 수 없습니다.' });

    if (!req.body || !Object.prototype.hasOwnProperty.call(req.body, 'guest_slots')) {
      return res.status(400).json({ error: 'guest_slots 를 보내 주세요. 끄려면 null 입니다.' });
    }
    const slots = optionalInt(req.body.guest_slots, 1, 99);
    if (slots === undefined) return res.status(400).json({ error: '게스트 인원은 1~99명 사이로 입력해 주세요.' });
    if (slots != null && ctx.schedule.capacity != null && slots > ctx.schedule.capacity) {
      return res.status(400).json({ error: `게스트 인원은 정원(${ctx.schedule.capacity}명)보다 많을 수 없습니다.` });
    }
    if (slots != null) {
      const { guests } = await dbGet(
        "SELECT COUNT(*) AS guests FROM schedule_guests WHERE schedule_id = ? AND status = 'approved'",
        [ctx.schedule.id]
      );
      if (slots < guests) {
        return res.status(400).json({ error: `게스트가 이미 ${guests}명 확정됐어요. ${guests}명 이상으로 정해 주세요.` });
      }
    }

    await dbRun('UPDATE schedules SET guest_slots = ? WHERE id = ?', [slots, ctx.schedule.id]);
    const message = slots == null ? "'게스트 필요'를 껐어요." : `'게스트 필요'를 켰어요. (${slots}명)`;
    return res.json({ message, schedule: await getScheduleDetail(ctx.schedule.id, req.user.id) });
  });

  /**
   * DELETE /api/schedules/:scheduleId  (회장 또는 일정 관리 권한) — 참석 투표(rsvps)·게스트 신청도 함께 삭제
   */
  router.delete('/schedules/:scheduleId', authMiddleware, async (req, res) => {
    const ctx = await getScheduleManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    // FK CASCADE 가 꺼져 있어도 남지 않도록 명시적으로 지운다
    await dbRun('DELETE FROM rsvps WHERE schedule_id = ?', [ctx.schedule.id]);
    await dbRun('DELETE FROM schedule_guests WHERE schedule_id = ?', [ctx.schedule.id]);
    await dbRun('DELETE FROM schedules WHERE id = ?', [ctx.schedule.id]);
    return res.json({ message: `'${ctx.schedule.title}' 일정을 삭제했습니다.` });
  });

  /**
   * GET /api/meetups?days=7&limit=20[&guest=1][&near=37.5133,127.1001]  (로그인 불필요 — 홈 화면 번개 모임 카드·게스트 모집 목록용)
   * 다가오는 일정. near 를 보내면 그 좌표에서 가까운 순(같은 거리면 시작 시각 순), 없으면 시작 시각 순.
   *   기본:    공개 동호회(is_public=1, 승인된 장소 소속)의 일정
   *   guest=1: 급구 중인 일정(guest_slots 가 있는 일정)만. 운영진이 급구를 켠 일정이므로 비공개 동호회 일정도 넣는다
   *            (2026-12-18 기본값: 비공개 동호회도 급구 안내는 비회원에게 보인다). 인원이 찬 급구도 guest.open=false 로 넣는다.
   *   days:  지금부터 며칠 안의 일정까지 (1~30, 기본 7)
   *   limit: 최대 개수 (1~50, 기본 20)
   *   near:  기준 위도,경도 (사용자의 동네). 전국 일정이 함께 있어도 limit 로 자르기 전에 가까운 것부터 고르게 한다.
   *          잘못된 값이면 400
   * 비회원에게도 보이므로 일정 설명·참석자 명단은 내보내지 않는다 (제목·시간·장소·인원만).
   * 화면에 보이는 거리는 프론트엔드가 lat/lng 로 계산한다.
   * attend_count 는 회원 참석 + 급구로 확정된 비회원을 합친 참가 인원이다 (정원 계산과 같은 기준).
   * 200 → { meetups: [{ id, title, start_at, end_at, capacity, fee, attend_count, is_closed,
   *                     guest: { slots, approved, open }, sport, lat, lng,
   *                     club: { id, name }, venue: { id, name, address }, club_venue_id }] }
   */
  router.get('/meetups', async (req, res) => {
    const clampInt = (v, min, max, dflt) => {
      const n = Number.parseInt(v, 10);
      return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : dflt;
    };
    const days = clampInt(req.query.days, 1, 30, 7);
    const limit = clampInt(req.query.limit, 1, 50, 20);
    const guestOnly = req.query.guest === '1' || req.query.guest === 'true';
    let near = null;
    if (req.query.near !== undefined) {
      near = parseNear(req.query.near);
      if (!near) return res.status(400).json({ error: NEAR_ERROR });
    }
    // 여러 동호회 일정이 함께 보이므로 모자란 반복 날짜를 먼저 채운다(같은 서버에서 10분에 한 번까지).
    // 게스트 모집 목록은 운영진이 날짜마다 켠 일정만 나오지만 같은 이유로 함께 채운다.
    await fillDueRepeatsThrottled();
    const scopeWhere = guestOnly ? 's.guest_slots IS NOT NULL' : 'c.is_public = 1';

    // 일정 장소(s.venue_id)가 승인된 장소면 그곳을, 아니면(삭제·대기) 동호회 기본 장소를 보여준다
    const rows = await dbAll(
      `SELECT s.id, s.title, s.start_at, s.end_at, s.capacity, s.fee, s.guest_slots,
              (s.rsvp_deadline IS NOT NULL AND s.rsvp_deadline <= LOCALTIMESTAMP(0))::int AS is_deadline_passed,
              c.id AS club_id, c.name AS club_name,
              cv.id AS club_venue_id, cv.sport AS sport,
              COALESCE(v.id, cv.id) AS venue_id,
              COALESCE(v.name, cv.name) AS venue_name,
              COALESCE(v.address, cv.address) AS venue_address,
              COALESCE(v.lat, cv.lat) AS lat,
              COALESCE(v.lng, cv.lng) AS lng,
              (SELECT COUNT(*) FROM rsvps a WHERE a.schedule_id = s.id AND a.response = 'attend') AS member_count,
              (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'approved') AS guest_count
       FROM schedules s
       JOIN clubs c ON c.id = s.club_id
       JOIN venues cv ON cv.id = c.venue_id
       LEFT JOIN venues v ON v.id = s.venue_id AND v.status = 'approved'
       WHERE ${scopeWhere}
         AND cv.status = 'approved'
         AND s.start_at >= LOCALTIMESTAMP(0)
         AND s.start_at < LOCALTIMESTAMP(0) + make_interval(days => ?::int)
       ORDER BY ${near ? `${distanceKmSql('COALESCE(v.lat, cv.lat)', 'COALESCE(v.lng, cv.lng)')} ASC, ` : ''}s.start_at ASC, s.id ASC
       LIMIT ?`,
      [days, ...(near ? distanceParams(near) : []), limit]
    );

    return res.json({
      meetups: rows.map((r) => {
        const joined = r.member_count + r.guest_count;
        const isFull = r.capacity != null && joined >= r.capacity;
        const deadlinePassed = r.is_deadline_passed === 1;
        return {
          id: r.id,
          title: r.title,
          start_at: r.start_at,
          end_at: r.end_at,
          capacity: r.capacity,
          fee: r.fee,
          attend_count: joined,
          // 투표 마감이 지났거나 정원이 찼으면 더 이상 참석할 수 없다
          is_closed: deadlinePassed || isFull,
          // 급구(비회원 모집). slots 가 null 이면 급구하지 않는 일정
          guest: {
            slots: r.guest_slots ?? null,
            approved: r.guest_count,
            open: r.guest_slots != null && !deadlinePassed && !isFull && r.guest_count < r.guest_slots,
          },
          sport: r.sport,
          lat: r.lat,
          lng: r.lng,
          club: { id: r.club_id, name: r.club_name },
          venue: { id: r.venue_id, name: r.venue_name, address: r.venue_address },
          club_venue_id: r.club_venue_id, // 급구가 아닌 카드를 누르면 이 장소 화면(동호회 목록·가입 신청)으로 이동
        };
      }),
    });
  });

  /**
   * GET /api/users/me/schedules?responses=attend[,maybe]  (인증 필요)
   * 내가 승인된 회원인 모든 동호회의 '예정된' 일정 중 내가 참석(기본)으로 투표한 일정, 날짜 오름차순
   * responses 에 attend 가 있으면 급구로 참여가 확정된 다른 동호회의 일정도 넣는다 (is_guest: true, my_response: 'attend').
   * 확정됐다가 운영진이 취소한 일정도 시작 전까지 넣는다 (is_guest: true, guest_removed: true, my_response: null).
   * 앱 알림이 아직 없어서, 그냥 빼면 취소된 줄 모르고 장소로 갈 수 있다 (2027-01-02).
   * 200 → { schedules: [{ id, title, start_at, end_at, fee, capacity, attend_count, my_response, is_guest, guest_removed,
   *                       club: { id, name, sport }, venue: { id, name, address } }] }
   */
  router.get('/users/me/schedules', authMiddleware, async (req, res) => {
    const responses = String(req.query.responses || 'attend')
      .split(',')
      .map((x) => x.trim())
      .filter((x) => RSVP_RESPONSES.includes(x));
    if (responses.length === 0) {
      return res.status(400).json({ error: "responses는 attend, maybe, absent 중에서 골라 주세요." });
    }

    const rows = await dbAll(
      `SELECT s.id, s.title, s.start_at, s.end_at, s.fee, s.capacity,
              r.response AS my_response,
              c.id AS club_id, c.name AS club_name,
              v.id AS venue_id, v.name AS venue_name, v.address AS venue_address,
              cv.sport AS sport,
              (SELECT COUNT(*) FROM rsvps a WHERE a.schedule_id = s.id AND a.response = 'attend') AS attend_count
       FROM rsvps r
       JOIN schedules s ON s.id = r.schedule_id
       JOIN clubs c ON c.id = s.club_id
       JOIN venues cv ON cv.id = c.venue_id
       LEFT JOIN venues v ON v.id = s.venue_id
       WHERE r.user_id = ?
         AND r.response IN (${responses.map(() => '?').join(',')})
         AND s.start_at >= LOCALTIMESTAMP(0)
         AND (c.owner_id = r.user_id OR EXISTS (
               SELECT 1 FROM club_members m
               WHERE m.club_id = c.id AND m.user_id = r.user_id AND m.status = 'approved'))
       ORDER BY s.start_at ASC, s.id ASC
       LIMIT 100`,
      [req.user.id, ...responses]
    );

    // 급구로 확정된 일정 (2026-12-20 급구 3차). 회원 투표로 이미 들어간 일정은 빼서 두 번 나오지 않게 한다.
    // 확정이 취소된 일정은, 그 뒤 회원이 되어 투표했다면(불참·미정도) 본인이 정한 것이므로 넣지 않는다
    let guestRows = [];
    if (responses.includes('attend')) {
      guestRows = await dbAll(
        `SELECT s.id, s.title, s.start_at, s.end_at, s.fee, s.capacity,
                CASE WHEN g.status = 'approved' THEN 'attend' END AS my_response,
                (g.status = 'rejected') AS guest_removed,
                c.id AS club_id, c.name AS club_name,
                v.id AS venue_id, v.name AS venue_name, v.address AS venue_address,
                cv.sport AS sport,
                (SELECT COUNT(*) FROM rsvps a WHERE a.schedule_id = s.id AND a.response = 'attend') AS attend_count
         FROM schedule_guests g
         JOIN schedules s ON s.id = g.schedule_id
         JOIN clubs c ON c.id = s.club_id
         JOIN venues cv ON cv.id = c.venue_id
         LEFT JOIN venues v ON v.id = s.venue_id
         WHERE g.user_id = ?
           AND (g.status = 'approved'
                OR (g.status = 'rejected' AND g.removed_at IS NOT NULL
                    AND NOT EXISTS (SELECT 1 FROM rsvps mr WHERE mr.schedule_id = s.id AND mr.user_id = g.user_id)))
           AND s.start_at >= LOCALTIMESTAMP(0)
         ORDER BY s.start_at ASC, s.id ASC
         LIMIT 100`,
        [req.user.id]
      );
    }
    const memberIds = new Set(rows.map((r) => r.id));
    const merged = [
      ...rows.map((r) => ({ ...r, is_guest: false, guest_removed: false })),
      ...guestRows.filter((r) => !memberIds.has(r.id)).map((r) => ({ ...r, is_guest: true })),
    ]
      .sort((a, b) => (a.start_at < b.start_at ? -1 : a.start_at > b.start_at ? 1 : a.id - b.id))
      .slice(0, 100);

    return res.json({
      schedules: merged.map((r) => ({
        id: r.id,
        title: r.title,
        start_at: r.start_at,
        end_at: r.end_at,
        fee: r.fee,
        capacity: r.capacity,
        attend_count: r.attend_count,
        my_response: r.my_response,
        is_guest: r.is_guest,
        guest_removed: r.guest_removed,
        club: { id: r.club_id, name: r.club_name, sport: r.sport },
        venue: r.venue_id ? { id: r.venue_id, name: r.venue_name, address: r.venue_address } : null,
      })),
    });
  });

  return router;
}

module.exports = createSchedulesRouter;
