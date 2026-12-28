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
const { MAX_PENDING_REPORTS, VENUE_SPORTS_SQL } = require('../lib/venues');
const { RECRUIT_STATUS_LABEL } = require('../lib/clubs');
const { loadClubActivity, activityFor } = require('../lib/clubActivity');
const { parseClubFilter, findMatchingClubIds } = require('../lib/clubFilter');

const DEFAULT_LIST_LIMIT = 300;
const MAX_LIST_LIMIT = 500;

/** 'swLat,swLng,neLat,neLng' → { swLat, swLng, neLat, neLng } | null (위도 -90~90, 경도 -180~180, 남서 ≤ 북동) */
function parseBounds(raw) {
  if (typeof raw !== 'string') return null;
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.length !== 4 || parts.some((x) => x === '')) return null;
  const [swLat, swLng, neLat, neLng] = parts.map(Number);
  if (![swLat, swLng, neLat, neLng].every(Number.isFinite)) return null;
  if (swLat < -90 || neLat > 90 || swLng < -180 || neLng > 180) return null;
  if (swLat > neLat || swLng > neLng) return null;
  return { swLat, swLng, neLat, neLng };
}

/** 'lat,lng' → { lat, lng } | null (위도 -90~90, 경도 -180~180) */
function parseNear(raw) {
  if (typeof raw !== 'string') return null;
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.length !== 2 || parts.some((x) => x === '')) return null;
  const [lat, lng] = parts.map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/*
 * 기준점에서 장소까지의 대략적인 거리(km) SQL 식. 자리표시자 3개: 기준 위도, 기준 경도, 기준 위도.
 * 위도 1도 ≈ 111.32km, 경도 1도 ≈ 111.32km × cos(위도)로 보는 평면 근사다.
 * 국내 수십 km 안에서는 하버사인과 차이가 1% 안팎이라 가까운 순 정렬에는 충분하고, PostGIS 없이 된다.
 */
const DISTANCE_KM_SQL = `sqrt(power((v.lat - ?::float8) * 111.32, 2)
                             + power((v.lng - ?::float8) * 111.32 * cos(radians(?::float8)), 2))`;

function createVenuesRouter({ dbGet, dbAll, venueHelpers }) {
  const { parseNewVenue, findNearbyVenue, countPendingReports, insertPendingVenue } = venueHelpers;
  const router = express.Router();

  /**
   * GET /api/venues
   * 승인된(approved) 장소 목록 + 위경도 + 동호회 수 + 동호회 목록 (지도 마커 클릭 시 바로 표시용)
   * (유저가 제보한 pending/rejected 장소는 노출하지 않는다)
   * Query (선택)
   *   sport=배드민턴          종목 (정확히 일치). 대표 종목이 아니어도 그 종목을 하는 장소면 포함
   *   q=잠실                  검색어 — 장소명·주소·동호회명 중 하나라도 포함되면 매칭
   *   bounds=남서위도,남서경도,북동위도,북동경도   지도에 보이는 영역 안의 장소만 (예: 37.49,127.05,37.53,127.12)
   *   near=37.5133,127.1001   이 좌표에서 가까운 순으로 정렬하고 각 장소에 distance_km(대략 거리, 소수 둘째 자리)를 붙인다
   *                           (동호회 개설·일정 등록의 장소 고르기에서 내 동네 기준으로 쓴다)
   *   skill=beginner,intermediate   동호회 실력 (beginner 초보, intermediate 중수, advanced 고수 — 하나라도 걸치면 포함)
   *   days=2,4                동호회 활동 요일 (0 일 ~ 6 토 — 하나라도 모이면 포함)
   *   fee_max=30000           동호회 월 회비 상한(원). 0 이면 회비 없는 동호회만
   *                           위 셋(동호회 조건) 중 하나라도 보내면 조건에 모두 맞는 동호회가 있는 장소만 주고,
   *                           clubs·club_count 도 맞는 동호회만 센다. 실력·요일을 읽는 규칙은 lib/clubFilter.js
   *   limit=300               최대 개수 (1~500). bounds·q·near·동호회 조건 중 하나라도 보낼 때 기본 300, 없으면 제한 없음(예전 동작)
   * 개수가 limit 를 넘으면 limit 개만 주고 응답 헤더 X-Venues-Truncated: 1 을 붙인다 (지도를 확대하라고 안내).
   * 로그인 토큰을 보내면 각 동호회의 내 가입 상태(my_status)도 포함된다.
   * 200 → [{ id, name, sport(대표 종목), sports(이 장소의 모든 종목, 대표 종목이 맨 앞), address, lat, lng, phone, description, image_url, club_count,
   *          distance_km(near 를 보냈을 때만),
   *          clubs: [{ id, name, description, recruit_status, member_count, max_members, monthly_fee, skill_level, activity_time,
   *                    is_public, my_status }] }]
   */
  router.get('/', optionalAuth, async (req, res) => {
    const sport = req.query.sport ? String(req.query.sport).trim() : '';
    const q = req.query.q ? String(req.query.q).trim().slice(0, 50) : '';
    const where = ["v.status = 'approved'"];
    const params = [];
    let limit = null;
    const { filter: clubFilter, error: filterError } = parseClubFilter(req.query);
    if (filterError) return res.status(400).json({ error: filterError });
    if (req.query.bounds !== undefined) {
      const bounds = parseBounds(req.query.bounds);
      if (!bounds) {
        return res.status(400).json({ error: 'bounds 는 남서위도,남서경도,북동위도,북동경도 숫자 4개로 보내 주세요.' });
      }
      where.push('v.lat BETWEEN ? AND ? AND v.lng BETWEEN ? AND ?');
      params.push(bounds.swLat, bounds.neLat, bounds.swLng, bounds.neLng);
      limit = DEFAULT_LIST_LIMIT;
    }
    let near = null;
    if (req.query.near !== undefined) {
      near = parseNear(req.query.near);
      if (!near) {
        return res.status(400).json({ error: 'near 는 위도,경도 숫자 2개로 보내 주세요.' });
      }
      limit = DEFAULT_LIST_LIMIT;
    }
    if (req.query.limit !== undefined) {
      const n = Number(req.query.limit);
      if (!Number.isInteger(n) || n < 1 || n > MAX_LIST_LIMIT) {
        return res.status(400).json({ error: `limit 는 1~${MAX_LIST_LIMIT} 사이의 정수로 보내 주세요.` });
      }
      limit = n;
    }
    if (sport) {
      // 대표 종목이 아니어도 그 종목을 하는 장소면 포함 (장소-종목 연결 표 venue_sports)
      where.push('EXISTS (SELECT 1 FROM venue_sports vsf WHERE vsf.venue_id = v.id AND vsf.sport = ?)');
      params.push(sport);
    }
    // 동호회 조건: 맞는 동호회를 먼저 고르고, 그 동호회가 있는 장소만 남긴다
    let clubIds = null; // null 이면 조건 없음
    if (clubFilter) {
      clubIds = await findMatchingClubIds(dbAll, clubFilter, { where, params });
      if (clubIds.length === 0) return res.json([]);
      where.push('EXISTS (SELECT 1 FROM clubs cf WHERE cf.venue_id = v.id AND cf.id = ANY(?::int[]))');
      params.push(clubIds);
      limit = limit ?? DEFAULT_LIST_LIMIT;
    }
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(`(v.name ILIKE ? ESCAPE '\\' OR v.address ILIKE ? ESCAPE '\\'
                   OR EXISTS (SELECT 1 FROM clubs cq WHERE cq.venue_id = v.id AND cq.name ILIKE ? ESCAPE '\\'
                              ${clubIds ? 'AND cq.id = ANY(?::int[])' : ''}))`);
      params.push(like, like, like, ...(clubIds ? [clubIds] : []));
      limit = limit ?? DEFAULT_LIST_LIMIT;
    }

    // near 가 있으면 거리 칸을 더하고 가까운 순(같으면 id 순), 없으면 예전처럼 id 순
    const distanceParams = near ? [near.lat, near.lng, near.lat] : [];
    const venues = await dbAll(
      `SELECT v.id, v.name, v.sport, ${VENUE_SPORTS_SQL} AS sports, v.address, v.lat, v.lng, v.phone, v.description, v.image_url,
              (SELECT COUNT(*) FROM clubs c WHERE c.venue_id = v.id${clubIds ? ' AND c.id = ANY(?::int[])' : ''}) AS club_count
              ${near ? `, ${DISTANCE_KM_SQL} AS distance_km` : ''}
       FROM venues v
       WHERE ${where.join(' AND ')}
       ORDER BY ${near ? 'distance_km, v.id' : 'v.id'}
       ${limit ? 'LIMIT ?' : ''}`,
      [...(clubIds ? [clubIds] : []), ...distanceParams, ...params, ...(limit ? [limit + 1] : [])]
    );
    if (limit && venues.length > limit) {
      venues.length = limit;
      res.set('X-Venues-Truncated', '1');
    }
    if (near) {
      venues.forEach((v) => {
        v.distance_km = Math.round(Number(v.distance_km) * 100) / 100;
      });
    }
    if (venues.length === 0) return res.json([]);

    // 장소별 동호회 목록을 한 번에 가져와서 묶는다 (N+1 쿼리 방지)
    const ids = venues.map((v) => v.id);
    const clubs = await dbAll(
      `SELECT c.id, c.venue_id, c.name, c.description, c.recruit_status, c.max_members, c.is_public,
              c.monthly_fee, c.skill_level, c.activity_time,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'approved') AS member_count,
              (SELECT me.status FROM club_members me WHERE me.club_id = c.id AND me.user_id = ?) AS my_status
       FROM clubs c
       WHERE c.venue_id IN (${ids.map(() => '?').join(',')})
         ${clubIds ? 'AND c.id = ANY(?::int[])' : ''}
       ORDER BY CASE c.recruit_status WHEN 'recruiting' THEN 0 WHEN 'closing_soon' THEN 1 ELSE 2 END, c.id`,
      [req.user?.id ?? null, ...ids, ...(clubIds ? [clubIds] : [])]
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
        monthly_fee: c.monthly_fee,
        skill_level: c.skill_level,
        activity_time: c.activity_time,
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
   * 각 동호회에 활동 지표 activity: { recent_schedule_count, avg_attendance, attendance_rate } (lib/clubActivity.js)
   * venue 의 lat·lng 는 화면에서 '내 동네에서 ○km' 를 계산하는 데 쓴다.
   * 200 → { venue: { id, name, sport, sports, address, lat, lng, ... }, clubs: [...] }
   */
  router.get('/:venueId/clubs', optionalAuth, async (req, res) => {
    const venueId = Number(req.params.venueId);
    if (!Number.isInteger(venueId) || venueId <= 0) {
      return res.status(400).json({ error: '잘못된 장소 ID입니다.' });
    }

    const venue = await dbGet(
      `SELECT v.id, v.name, v.sport, ${VENUE_SPORTS_SQL} AS sports, v.address, v.lat, v.lng, v.phone, v.description, v.image_url
       FROM venues v WHERE v.id = ? AND v.status = 'approved'`,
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

    const activity = await loadClubActivity(dbAll, rows.map((c) => c.id));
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
      // 최근 30일 활동 (가입 전에 실제로 모이는 동호회인지 비교)
      activity: activityFor(activity, c.id),
      created_at: c.created_at,
    }));

    return res.json({ venue, clubs });
  });

  return router;
}

module.exports = createVenuesRouter;
