/**
 * 동호회 급구 API — 동호회 일정에 모자란 인원을 비회원 참가자로 모집한다 (2026-12-18, 1차 서버)
 *   GET    /api/schedules/:scheduleId/guest                          급구 안내 + 내 신청 (로그인한 누구나)
 *   POST   /api/schedules/:scheduleId/guest-applications             참여 신청 (비회원)
 *   DELETE /api/schedules/:scheduleId/guest-applications/me          내 신청 취소
 *   GET    /api/schedules/:scheduleId/guest-applications             신청 목록 (회장·일정 관리 권한)
 *   PUT    /api/schedules/:scheduleId/guest-applications/:guestId    승인·거절 (회장·일정 관리 권한)
 *   DELETE /api/schedules/:scheduleId/guest-applications/:guestId    확정한 게스트 취소 (회장·일정 관리 권한, 2027-01-02)
 *
 * 급구 여부는 일정의 guest_slots(모집 인원, NULL 이면 급구 아님)로 정하고, 운영진이 일정 등록·수정에서 바꾼다.
 * 기획서에 정해지지 않은 부분은 바꾸기 쉬운 기본값으로 두었다:
 *   - 신청은 운영진 승인을 거쳐야 확정된다 (자동 확정 아님)
 *   - 운영진이 확정을 취소한 게스트는 거절과 같이 다시 신청할 수 없다
 *   - 참가비 결제는 없다 (일정의 참가비는 안내로만 보여 준다)
 *   - 정원은 회원 참석 + 확정된 급구 참가자를 합쳐 센다
 *   - 운영진이 급구를 켜면 비공개 동호회의 일정이라도 급구 안내(제목·시간·장소·인원)는 신청자에게 보인다
 *
 * 이 라우터도 '/api' 에 붙이므로 router.use(authMiddleware) 대신 라우트마다 붙인다.
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { idParamPlain } = require('../lib/params');

const GUEST_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const DECISIONS = ['approved', 'rejected'];
const MESSAGE_MAX = 100;

function createScheduleGuestsRouter({ dbGet, dbAll, dbRun, dbTransaction, clubAuth }) {
  const { getAuthorizedClubContext } = clubAuth;
  const router = express.Router();

  /** 급구 판단에 필요한 일정 정보 (인원 수 포함) */
  async function loadSchedule(scheduleIdRaw) {
    const scheduleId = idParamPlain(scheduleIdRaw);
    if (!scheduleId) return { status: 400, error: '잘못된 일정 ID입니다.' };
    const s = await dbGet(
      `SELECT s.id, s.club_id, s.title, s.start_at, s.end_at, s.capacity, s.fee, s.guest_slots, s.rsvp_deadline,
              (s.start_at <= LOCALTIMESTAMP(0))::int AS is_started,
              (s.rsvp_deadline IS NOT NULL AND s.rsvp_deadline <= LOCALTIMESTAMP(0))::int AS is_deadline_passed,
              c.name AS club_name, c.owner_id,
              cv.sport AS sport,
              COALESCE(v.id, cv.id) AS venue_id,
              COALESCE(v.name, cv.name) AS venue_name,
              COALESCE(v.address, cv.address) AS venue_address,
              (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'attend') AS attend_count,
              (SELECT COUNT(*) FROM schedule_guests g WHERE g.schedule_id = s.id AND g.status = 'approved') AS guest_count
       FROM schedules s
       JOIN clubs c ON c.id = s.club_id
       JOIN venues cv ON cv.id = c.venue_id
       LEFT JOIN venues v ON v.id = s.venue_id
       WHERE s.id = ?`,
      [scheduleId]
    );
    if (!s) return { status: 404, error: '일정을 찾을 수 없습니다.' };
    return { schedule: s };
  }

  /** 이 동호회의 승인된 회원(또는 회장)인지 */
  async function isClubMember(schedule, userId) {
    if (schedule.owner_id === userId) return true;
    const m = await dbGet("SELECT 1 AS ok FROM club_members WHERE club_id = ? AND user_id = ? AND status = 'approved'", [
      schedule.club_id,
      userId,
    ]);
    return Boolean(m);
  }

  /** 지금 급구 신청을 받을 수 없는 이유 (받을 수 있으면 null) */
  function closedReason(s) {
    if (s.guest_slots == null) return '게스트를 받는 일정이 아닙니다.';
    if (s.is_started === 1) return '이미 시작했거나 지난 일정입니다.';
    if (s.is_deadline_passed === 1) return '참여 신청이 마감된 일정입니다.';
    if (s.guest_count >= s.guest_slots) return '게스트 자리가 모두 찼어요.';
    if (s.capacity != null && s.attend_count + s.guest_count >= s.capacity) return '일정 정원이 모두 찼어요.';
    return null;
  }

  const myApplication = (userId, scheduleId) =>
    dbGet(
      `SELECT id, status, message, created_at, updated_at, removed_at FROM schedule_guests
       WHERE schedule_id = ? AND user_id = ?`,
      [scheduleId, userId]
    );

  /**
   * GET /api/schedules/:scheduleId/guest  (로그인)
   * 급구 중인 일정의 안내(비회원에게 보여도 되는 것만: 제목·시간·장소·참가비·인원)와 내 신청 상태.
   * 급구 중이 아니고 내 신청도 없으면 404 (급구하지 않는 일정은 비회원에게 드러내지 않는다).
   * 200 → { schedule: { id, title, start_at, end_at, fee, capacity, guest_slots, guest_count, attend_count,
   *                     guest_open, closed_reason, sport, club: { id, name }, venue: { id, name, address } },
   *         is_member, my_application: { id, status, message, created_at, updated_at, removed_at } | null }
   *   removed_at: 확정됐다가 운영진이 취소한 시각 (그때 status 는 'rejected'). 그 밖에는 null
   */
  router.get('/schedules/:scheduleId/guest', authMiddleware, async (req, res) => {
    const loaded = await loadSchedule(req.params.scheduleId);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });
    const s = loaded.schedule;

    const mine = await myApplication(req.user.id, s.id);
    if (s.guest_slots == null && !mine) return res.status(404).json({ error: '게스트를 받는 일정이 아닙니다.' });

    const reason = closedReason(s);
    return res.json({
      schedule: {
        id: s.id,
        title: s.title,
        start_at: s.start_at,
        end_at: s.end_at,
        fee: s.fee,
        capacity: s.capacity,
        guest_slots: s.guest_slots,
        guest_count: s.guest_count,
        attend_count: s.attend_count,
        guest_open: reason === null,
        closed_reason: reason,
        sport: s.sport,
        club: { id: s.club_id, name: s.club_name },
        venue: { id: s.venue_id, name: s.venue_name, address: s.venue_address },
      },
      is_member: await isClubMember(s, req.user.id),
      my_application: mine || null,
    });
  });

  /**
   * POST /api/schedules/:scheduleId/guest-applications  (로그인, 그 동호회 회원이 아닌 사람)
   * Body: { message? }  (한마디, 100자 이내)
   * 승인 대기로 들어간다. 취소했던 신청은 다시 승인 대기로 되돌린다. 거절된 신청은 다시 낼 수 없다.
   * 201 → { message, application }
   */
  router.post('/schedules/:scheduleId/guest-applications', authMiddleware, async (req, res) => {
    const loaded = await loadSchedule(req.params.scheduleId);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });
    const s = loaded.schedule;

    const rawMessage = req.body?.message;
    const note = rawMessage == null || rawMessage === '' ? null : String(rawMessage).trim();
    if (note && note.length > MESSAGE_MAX) {
      return res.status(400).json({ error: `한마디는 ${MESSAGE_MAX}자 이내로 입력해 주세요.` });
    }

    if (s.guest_slots == null) return res.status(404).json({ error: '게스트를 받는 일정이 아닙니다.' });
    if (await isClubMember(s, req.user.id)) {
      return res.status(409).json({ error: '동호회 회원은 게스트 신청 대신 참석 투표를 해 주세요.' });
    }

    const mine = await myApplication(req.user.id, s.id);
    if (mine && (mine.status === 'pending' || mine.status === 'approved')) {
      return res.status(409).json({ error: '이미 참여 신청한 일정입니다.' });
    }
    if (mine && mine.status === 'rejected') {
      return res.status(409).json({
        error: mine.removed_at
          ? '운영진이 참여 확정을 취소한 일정은 다시 신청할 수 없어요.'
          : '운영진이 거절한 신청은 다시 낼 수 없어요.',
      });
    }

    const reason = closedReason(s);
    if (reason) return res.status(409).json({ error: reason });

    if (mine) {
      await dbRun(
        `UPDATE schedule_guests SET status = 'pending', message = ?, decided_by = NULL,
                                    updated_at = (now() AT TIME ZONE 'UTC')
         WHERE id = ? AND status = 'cancelled'`,
        [note, mine.id]
      );
    } else {
      await dbRun(
        `INSERT INTO schedule_guests (schedule_id, user_id, status, message) VALUES (?, ?, 'pending', ?)
         ON CONFLICT (schedule_id, user_id) DO NOTHING`,
        [s.id, req.user.id, note]
      );
    }
    return res.status(201).json({
      message: '참여를 신청했어요. 운영진이 확인하면 확정돼요.',
      application: await myApplication(req.user.id, s.id),
    });
  });

  /**
   * DELETE /api/schedules/:scheduleId/guest-applications/me  (로그인, 신청한 본인)
   * 승인 대기·확정 신청을 취소한다. 일정이 시작한 뒤에는 취소할 수 없다.
   * 200 → { message, application }
   */
  router.delete('/schedules/:scheduleId/guest-applications/me', authMiddleware, async (req, res) => {
    const loaded = await loadSchedule(req.params.scheduleId);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });
    const s = loaded.schedule;

    const mine = await myApplication(req.user.id, s.id);
    if (!mine || (mine.status !== 'pending' && mine.status !== 'approved')) {
      return res.status(404).json({ error: '취소할 참여 신청이 없습니다.' });
    }
    if (s.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정은 취소할 수 없어요.' });

    await dbRun(
      `UPDATE schedule_guests SET status = 'cancelled', updated_at = (now() AT TIME ZONE 'UTC')
       WHERE id = ? AND status IN ('pending', 'approved')`,
      [mine.id]
    );
    return res.json({ message: '참여 신청을 취소했어요.', application: await myApplication(req.user.id, s.id) });
  });

  /** 일정 + 운영 권한(회장 또는 일정 관리) 확인 */
  async function getManageContext(scheduleIdRaw, userId) {
    const loaded = await loadSchedule(scheduleIdRaw);
    if (loaded.error) return loaded;
    const ctx = await getAuthorizedClubContext(loaded.schedule.club_id, userId, 'schedules');
    if (ctx.error) return ctx;
    return { ...ctx, schedule: loaded.schedule };
  }

  /**
   * GET /api/schedules/:scheduleId/guest-applications?status=pending  (회장·일정 관리 권한)
   * status 를 주면 그 상태만. 신청 순서대로. 신청자의 이메일·전화번호는 보내지 않는다.
   * 200 → { guest_slots, guest_count, applications: [{ id, status, message, created_at, updated_at,
   *                                                     user: { id, nickname, profile_image } }] }
   */
  router.get('/schedules/:scheduleId/guest-applications', authMiddleware, async (req, res) => {
    const ctx = await getManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });

    const status = req.query.status;
    if (status != null && !GUEST_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'status 는 pending, approved, rejected, cancelled 중 하나여야 합니다.' });
    }
    const rows = await dbAll(
      `SELECT g.id, g.status, g.message, g.created_at, g.updated_at, u.id AS user_id, u.nickname, u.profile_image
       FROM schedule_guests g JOIN users u ON u.id = g.user_id
       WHERE g.schedule_id = ? ${status ? 'AND g.status = ?' : ''}
       ORDER BY g.created_at, g.id`,
      status ? [ctx.schedule.id, status] : [ctx.schedule.id]
    );
    return res.json({
      guest_slots: ctx.schedule.guest_slots,
      guest_count: ctx.schedule.guest_count,
      applications: rows.map((r) => ({
        id: r.id,
        status: r.status,
        message: r.message,
        created_at: r.created_at,
        updated_at: r.updated_at,
        user: { id: r.user_id, nickname: r.nickname, profile_image: r.profile_image },
      })),
    });
  });

  /**
   * PUT /api/schedules/:scheduleId/guest-applications/:guestId  (회장·일정 관리 권한)
   * Body: { status: 'approved' | 'rejected' }  — 승인 대기 신청만 처리한다.
   * 승인은 급구 인원·일정 정원이 남아 있을 때만 된다.
   * 200 → { message, application }
   */
  router.put('/schedules/:scheduleId/guest-applications/:guestId', authMiddleware, async (req, res) => {
    const ctx = await getManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    const s = ctx.schedule;

    const guestId = idParamPlain(req.params.guestId);
    if (!guestId) return res.status(400).json({ error: '잘못된 신청 ID입니다.' });
    const decision = req.body?.status;
    if (!DECISIONS.includes(decision)) {
      return res.status(400).json({ error: "status 는 'approved' 또는 'rejected' 여야 합니다." });
    }

    const app = await dbGet('SELECT id, user_id, status FROM schedule_guests WHERE id = ? AND schedule_id = ?', [
      guestId,
      s.id,
    ]);
    if (!app) return res.status(404).json({ error: '참여 신청을 찾을 수 없습니다.' });
    if (app.status !== 'pending') return res.status(409).json({ error: '이미 처리했거나 취소된 신청입니다.' });
    if (s.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정입니다.' });

    if (decision === 'rejected') {
      await dbRun(
        `UPDATE schedule_guests SET status = 'rejected', decided_by = ?, updated_at = (now() AT TIME ZONE 'UTC')
         WHERE id = ? AND status = 'pending'`,
        [req.user.id, app.id]
      );
      return res.json({ message: '참여 신청을 거절했어요.', application: await getApplication(app.id) });
    }

    if (await isClubMember(s, app.user_id)) {
      return res.status(409).json({ error: '신청자가 이미 동호회 회원이에요. 참석 투표로 참여하게 해 주세요.' });
    }
    if (s.guest_slots == null) return res.status(409).json({ error: "'게스트 필요'를 끈 일정이라 승인할 수 없어요." });

    // 일정 줄을 잠근 뒤 인원을 확인하고 승인한다 (참석 투표와 같은 방식). 동시에 승인해도 자리를 넘지 않는다
    const approved = await dbTransaction([
      { sql: 'SELECT id FROM schedules WHERE id = ? FOR UPDATE', params: [s.id], mustChange: true },
      {
        sql: `UPDATE schedule_guests SET status = 'approved', decided_by = ?, updated_at = (now() AT TIME ZONE 'UTC')
       WHERE id = ? AND status = 'pending'
         AND EXISTS (
           SELECT 1 FROM schedules s
           WHERE s.id = schedule_guests.schedule_id
             AND s.guest_slots IS NOT NULL
             AND (SELECT COUNT(*) FROM schedule_guests x WHERE x.schedule_id = s.id AND x.status = 'approved') < s.guest_slots
             AND (s.capacity IS NULL OR
                  (SELECT COUNT(*) FROM rsvps r WHERE r.schedule_id = s.id AND r.response = 'attend')
                  + (SELECT COUNT(*) FROM schedule_guests x WHERE x.schedule_id = s.id AND x.status = 'approved')
                  < s.capacity))`,
        params: [req.user.id, app.id],
        mustChange: true,
      },
    ]).catch((err) => {
      if (err.code === 'TX_CONFLICT') return null;
      throw err;
    });
    if (!approved) {
      return res.status(409).json({ error: '게스트 자리나 일정 정원이 모두 찼어요. 인원을 늘린 뒤 승인해 주세요.' });
    }
    return res.json({ message: '참여를 확정했어요.', application: await getApplication(app.id) });
  });

  /**
   * DELETE /api/schedules/:scheduleId/guest-applications/:guestId  (회장·일정 관리 권한)
   * 확정한 게스트를 시작 전에 취소한다. 그 자리는 다시 비고, 그 사람은 이 일정에 다시 신청할 수 없다(거절과 같다).
   * 승인 대기 신청은 여기서 처리하지 않는다 (PUT 으로 거절한다).
   * 200 → { message, application }
   */
  router.delete('/schedules/:scheduleId/guest-applications/:guestId', authMiddleware, async (req, res) => {
    const ctx = await getManageContext(req.params.scheduleId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    const s = ctx.schedule;

    const guestId = idParamPlain(req.params.guestId);
    if (!guestId) return res.status(400).json({ error: '잘못된 신청 ID입니다.' });
    const app = await dbGet('SELECT id, status FROM schedule_guests WHERE id = ? AND schedule_id = ?', [guestId, s.id]);
    if (!app) return res.status(404).json({ error: '참여 신청을 찾을 수 없습니다.' });
    if (app.status === 'pending') {
      return res.status(409).json({ error: '아직 확정하지 않은 신청이에요. 신청 목록에서 거절해 주세요.' });
    }
    if (s.is_started === 1) return res.status(409).json({ error: '이미 시작했거나 지난 일정입니다.' });

    // 그사이 본인이 취소했거나 다른 운영진이 먼저 취소했으면 바뀌는 줄이 없다
    const { changes } = await dbRun(
      `UPDATE schedule_guests SET status = 'rejected', decided_by = ?,
                                  removed_at = (now() AT TIME ZONE 'UTC'), updated_at = (now() AT TIME ZONE 'UTC')
       WHERE id = ? AND status = 'approved'`,
      [req.user.id, app.id]
    );
    if (changes === 0) return res.status(409).json({ error: '이미 취소된 게스트예요.' });
    return res.json({ message: '게스트 확정을 취소했어요.', application: await getApplication(app.id) });
  });

  function getApplication(id) {
    return dbGet(
      `SELECT g.id, g.status, g.message, g.created_at, g.updated_at, u.id AS user_id, u.nickname, u.profile_image
       FROM schedule_guests g JOIN users u ON u.id = g.user_id WHERE g.id = ?`,
      [id]
    ).then((r) => ({
      id: r.id,
      status: r.status,
      message: r.message,
      created_at: r.created_at,
      updated_at: r.updated_at,
      user: { id: r.user_id, nickname: r.nickname, profile_image: r.profile_image },
    }));
  }

  return router;
}

module.exports = createScheduleGuestsRouter;
