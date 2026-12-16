/**
 * 장소 API — /api/venues/*
 *   GET  /api/venues                  승인된 장소 목록 (지도·목록)
 *   POST /api/venues                  장소 제보 (승인 대기로 저장)
 *   GET  /api/venues/:venueId/clubs   장소 상세 + 그 장소의 동호회 목록
 *
 * server.js 에서 분리했다(동작은 그대로).
 *
 * 사용 예)
 *   const venueHelpers = createVenueHelpers({ dbGet, dbRun });
 *   app.use('/api/venues', createVenuesRouter({ dbGet, dbAll, venueHelpers }));
 *
 * deps
 *   dbGet, dbAll  : db.js 의 헬퍼
 *   venueHelpers  : lib/venues.js 의 createVenueHelpers 결과 (동호회 개설·관리자 API와 같은 검증 규칙을 쓴다)
 *
 * 이 라우터는 router.use(authMiddleware)를 쓰지 않고 라우트마다 붙인다.
 * (목록·상세는 비로그인도 볼 수 있다)
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { optionalAuth } = authMiddleware;
const { MAX_PENDING_REPORTS } = require('../lib/venues');
const { RECRUIT_STATUS_LABEL } = require('../lib/clubs');

function createVenuesRouter({ dbGet, dbAll, venueHelpers }) {
  const { parseNewVenue, findNearbyVenue, countPendingReports, insertPendingVenue } = venueHelpers;
  const router = express.Router();

  /**
   * GET /api/venues
   * 승인된(approved) 장소 목록 + 위경도 + 동호회 수 + 동호회 목록 (지도 마커 클릭 시 바로 표시용)
   * (유저가 제보한 pending/rejected 장소는 노출하지 않는다)
   * Query (선택)
   *   sport=배드민턴          종목 (정확히 일치)
   *   q=잠실                  검색어 — 장소명·주소·동호회명 중 하나라도 포함되면 매칭
   * 로그인 토큰을 보내면 각 동호회의 내 가입 상태(my_status)도 포함된다.
   * 200 → [{ id, name, sport, address, lat, lng, phone, description, image_url, club_count,
   *          clubs: [{ id, name, description, recruit_status, member_count, max_members, is_public, my_status }] }]
   */
  router.get('/', optionalAuth, async (req, res) => {
    const sport = req.query.sport ? String(req.query.sport).trim() : '';
    const q = req.query.q ? String(req.query.q).trim().slice(0, 50) : '';
    const where = ["v.status = 'approved'"];
    const params = [];
    if (sport) {
      where.push('v.sport = ?');
      params.push(sport);
    }
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(`(v.name ILIKE ? ESCAPE '\\' OR v.address ILIKE ? ESCAPE '\\'
                   OR EXISTS (SELECT 1 FROM clubs cq WHERE cq.venue_id = v.id AND cq.name ILIKE ? ESCAPE '\\'))`);
      params.push(like, like, like);
    }

    const venues = await dbAll(
      `SELECT v.id, v.name, v.sport, v.address, v.lat, v.lng, v.phone, v.description, v.image_url,
              (SELECT COUNT(*) FROM clubs c WHERE c.venue_id = v.id) AS club_count
       FROM venues v
       WHERE ${where.join(' AND ')}
       ORDER BY v.id`,
      params
    );
    if (venues.length === 0) return res.json([]);

    // 장소별 동호회 목록을 한 번에 가져와서 묶는다 (N+1 쿼리 방지)
    const ids = venues.map((v) => v.id);
    const clubs = await dbAll(
      `SELECT c.id, c.venue_id, c.name, c.description, c.recruit_status, c.max_members, c.is_public,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'approved') AS member_count,
              (SELECT me.status FROM club_members me WHERE me.club_id = c.id AND me.user_id = ?) AS my_status
       FROM clubs c
       WHERE c.venue_id IN (${ids.map(() => '?').join(',')})
       ORDER BY CASE c.recruit_status WHEN 'recruiting' THEN 0 WHEN 'closing_soon' THEN 1 ELSE 2 END, c.id`,
      [req.user?.id ?? null, ...ids]
    );
    const byVenue = new Map(ids.map((id) => [id, []]));
    clubs.forEach((c) =>
      byVenue.get(c.venue_id).push({
        id: c.id,
        name: c.name,
        description: c.description,
        recruit_status: c.recruit_status,
        recruit_status_label: RECRUIT_STATUS_LABEL[c.recruit_status],
        member_count: c.member_count,
        max_members: c.max_members,
        is_public: c.is_public === 1,
        my_status: c.my_status ?? null,
      })
    );

    return res.json(venues.map((v) => ({ ...v, clubs: byVenue.get(v.id) })));
  });

  /* ---------------------------------------------------------------- */
  /* 장소 제보 — 로그인한 누구나 (관리자 승인 전까지 pending)            */
  /* ---------------------------------------------------------------- */

  /**
   * POST /api/venues  (인증 필요)
   * Body: { name, sport, lat, lng, address, description? }
   * 장소만 단독으로 제보한다. (현재 프론트는 동호회 개설 화면의 new_venue 로 통합되어 이 API를 쓰지 않음)
   * status 는 요청 값과 상관없이 항상 'pending'.
   * 201 → { message, venue: { id, name, sport, address, lat, lng, description, status: 'pending' } }
   */
  router.post('/', authMiddleware, async (req, res) => {
    const parsed = await parseNewVenue(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const { name, lat, lng } = parsed.data;

    const user = await dbGet('SELECT id FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(401).json({ error: '유효하지 않은 사용자입니다. 다시 로그인해 주세요.' });

    const dup = await findNearbyVenue(name, lat, lng);
    if (dup) {
      return res.status(409).json({
        error: dup.status === 'approved' ? '이미 등록된 장소예요.' : '이미 제보되어 승인을 기다리고 있는 장소예요.',
      });
    }
    if ((await countPendingReports(req.user.id)) >= MAX_PENDING_REPORTS) {
      return res.status(409).json({ error: `승인 대기 중인 제보가 ${MAX_PENDING_REPORTS}개 이상이에요. 승인된 후 다시 제보해 주세요.` });
    }

    const lastID = await insertPendingVenue(parsed.data, req.user.id);
    const venue = await dbGet(
      'SELECT id, name, sport, address, lat, lng, description, status, created_at FROM venues WHERE id = ?',
      [lastID]
    );
    return res.status(201).json({
      message: '장소 제보가 완료되었습니다! 관리자 승인 후 지도에 표시됩니다.',
      venue,
    });
  });

  /**
   * GET /api/venues/:venueId/clubs
   * 특정 장소에 속한 동호회 목록 + 모집 상태 + 현재 인원(승인된 멤버 수)
   * 로그인 토큰을 함께 보내면 각 동호회에 대한 내 가입 상태(my_status)도 포함된다.
   * 200 → { venue: { id, name, sport, address, ... }, clubs: [...] }
   */
  router.get('/:venueId/clubs', optionalAuth, async (req, res) => {
    const venueId = Number(req.params.venueId);
    if (!Number.isInteger(venueId) || venueId <= 0) {
      return res.status(400).json({ error: '잘못된 장소 ID입니다.' });
    }

    const venue = await dbGet(
      "SELECT id, name, sport, address, phone, description, image_url FROM venues WHERE id = ? AND status = 'approved'",
      [venueId]
    );
    if (!venue) {
      return res.status(404).json({ error: '장소를 찾을 수 없습니다.' });
    }

    const rows = await dbAll(
      `
      SELECT c.id, c.name, c.description, c.is_public, c.recruit_status,
             c.max_members, c.monthly_fee, c.skill_level, c.activity_time,
             c.cover_image, c.created_at,
             (c.created_at >= (now() AT TIME ZONE 'UTC') - INTERVAL '30 days')::int AS is_new,
             u.id AS owner_id, u.nickname AS owner_nickname,
             COUNT(m.id) AS member_count,
             (SELECT me.status FROM club_members me
               WHERE me.club_id = c.id AND me.user_id = ?) AS my_status
      FROM clubs c
      JOIN users u ON u.id = c.owner_id
      LEFT JOIN club_members m ON m.club_id = c.id AND m.status = 'approved'
      WHERE c.venue_id = ?
      GROUP BY c.id, u.id
      ORDER BY CASE c.recruit_status
                 WHEN 'recruiting' THEN 0
                 WHEN 'closing_soon' THEN 1
                 ELSE 2
               END,
               c.id
      `,
      [req.user?.id ?? null, venueId]
    );

    const clubs = rows.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      is_public: c.is_public === 1,
      recruit_status: c.recruit_status,
      recruit_status_label: RECRUIT_STATUS_LABEL[c.recruit_status],
      member_count: c.member_count,
      max_members: c.max_members,
      monthly_fee: c.monthly_fee,
      skill_level: c.skill_level,
      activity_time: c.activity_time,
      is_new: c.is_new === 1, // 생성 30일 이내
      cover_image: c.cover_image,
      owner: { id: c.owner_id, nickname: c.owner_nickname },
      // 내 가입 상태: null(미신청) | pending | approved | rejected | left  (비로그인이면 항상 null)
      my_status: c.my_status ?? null,
      created_at: c.created_at,
    }));

    return res.json({ venue, clubs });
  });

  return router;
}

module.exports = createVenuesRouter;
