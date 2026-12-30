/**
 * 최고 관리자 백오피스 API — /api/admin/*
 *
 * server.js 에서 분리했다(동작은 그대로). 모든 요청은 authMiddleware + adminMiddleware 를 거친다.
 *
 * 사용 예)
 *   app.use('/api/admin', createAdminRouter({ dbGet, dbAll, dbRun, dbTransaction, parseNewVenue, onClubDeleted }));
 *
 * deps
 *   dbGet, dbAll, dbRun, dbTransaction : db.js 의 헬퍼
 *   parseNewVenue       : 장소 입력 검증 (사용자 제보와 같은 규칙으로 관리자 수정도 검증)
 *   onClubDeleted(id)   : 동호회 삭제 후 호출 — 채팅방 소켓 정리 등 (socket.io 는 server.js 에 있다)
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const createAdminMiddleware = require('../middleware/adminMiddleware');
const { VENUE_SPORTS_SQL, MAX_VENUE_SPORTS, ADMIN_LIMITS } = require('../lib/venues');

function createAdminRouter({ dbGet, dbAll, dbRun, dbTransaction, parseNewVenue, onClubDeleted = () => {} }) {
  const adminRouter = express.Router();
  adminRouter.use(authMiddleware, createAdminMiddleware(dbGet));

  const VENUE_STATUSES = ['pending', 'approved', 'rejected'];
  const idParam = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  const likeParam = (q) => `%${String(q).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

  /**
   * GET /api/admin/stats
   * 200 → { users, clubs, venues: { total, approved, pending, rejected } }
   */
  adminRouter.get('/stats', async (req, res) => {
    const row = await dbGet(`
      SELECT (SELECT COUNT(*) FROM users) AS users,
             (SELECT COUNT(*) FROM clubs) AS clubs,
             (SELECT COUNT(*) FROM venues) AS venues_total,
             (SELECT COUNT(*) FROM venues WHERE status = 'approved') AS venues_approved,
             (SELECT COUNT(*) FROM venues WHERE status = 'pending') AS venues_pending,
             (SELECT COUNT(*) FROM venues WHERE status = 'rejected') AS venues_rejected`);
    return res.json({
      users: row.users,
      clubs: row.clubs,
      venues: {
        total: row.venues_total,
        approved: row.venues_approved,
        pending: row.venues_pending,
        rejected: row.venues_rejected,
      },
    });
  });

  const ADMIN_VENUE_SELECT = `
    SELECT v.id, v.name, v.sport, ${VENUE_SPORTS_SQL} AS sports, v.address, v.lat, v.lng, v.phone, v.description, v.image_url,
           v.status, v.source, v.source_id, v.created_at,
           u.id AS submitter_id, u.nickname AS submitter_nickname, u.email AS submitter_email,
           (SELECT COUNT(*) FROM clubs c WHERE c.venue_id = v.id) AS club_count
    FROM venues v LEFT JOIN users u ON u.id = v.submitted_by`;

  const adminVenueDto = (v) => ({
    id: v.id,
    name: v.name,
    sport: v.sport,
    sports: v.sports,
    address: v.address,
    lat: v.lat,
    lng: v.lng,
    phone: v.phone,
    description: v.description,
    image_url: v.image_url,
    status: v.status,
    club_count: v.club_count,
    source: v.source,
    source_id: v.source_id,
    submitted_by: v.submitter_id ? { id: v.submitter_id, nickname: v.submitter_nickname, email: v.submitter_email } : null,
    created_at: v.created_at,
  });

  /**
   * GET /api/admin/venues?status=pending|approved|rejected|all&q=검색어&limit=
   * q: 장소명·주소·제보자 닉네임. 한 번에 최대 500곳이라 그보다 많으면 화면이 q 로 찾는다
   * 승인 대기는 오래된 순(먼저 들어온 제보부터 검수), 나머지는 최신 순
   * 200 → { venues: [...], counts: { pending, approved, rejected, all } }
   */
  adminRouter.get('/venues', async (req, res) => {
    const status = req.query.status || 'all';
    if (status !== 'all' && !VENUE_STATUSES.includes(status)) {
      return res.status(400).json({ error: "status는 pending, approved, rejected, all 중 하나여야 합니다." });
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 500, 1), 500);
    const where = [];
    const params = [];
    if (status !== 'all') {
      where.push('v.status = ?');
      params.push(status);
    }
    if (req.query.q) {
      where.push("(v.name ILIKE ? ESCAPE '\\' OR v.address ILIKE ? ESCAPE '\\' OR u.nickname ILIKE ? ESCAPE '\\')");
      params.push(likeParam(req.query.q), likeParam(req.query.q), likeParam(req.query.q));
    }
    const rows = await dbAll(
      `${ADMIN_VENUE_SELECT}
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ${status === 'pending' ? 'v.created_at ASC, v.id ASC' : 'v.created_at DESC, v.id DESC'}
       LIMIT ?`,
      [...params, limit]
    );
    const c = await dbGet(`
      SELECT SUM((status = 'pending')::int) AS pending, SUM((status = 'approved')::int) AS approved,
             SUM((status = 'rejected')::int) AS rejected, COUNT(*) AS total FROM venues`);
    return res.json({
      venues: rows.map(adminVenueDto),
      counts: { pending: c.pending || 0, approved: c.approved || 0, rejected: c.rejected || 0, all: c.total || 0 },
    });
  });

  /**
   * GET /api/admin/venues/:id — 상세 + 이 장소의 동호회 목록 (검수 패널용)
   */
  adminRouter.get('/venues/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 장소 ID입니다.' });
    const v = await dbGet(`${ADMIN_VENUE_SELECT} WHERE v.id = ?`, [id]);
    if (!v) return res.status(404).json({ error: '장소를 찾을 수 없습니다.' });
    const clubs = await dbAll(
      `SELECT c.id, c.name, c.recruit_status, c.created_at, u.nickname AS owner_nickname,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'approved') AS member_count
       FROM clubs c JOIN users u ON u.id = c.owner_id WHERE c.venue_id = ? ORDER BY c.id`,
      [id]
    );
    return res.json({ venue: { ...adminVenueDto(v), clubs } });
  });

  /**
   * PUT /api/admin/venues/:id
   * Body (모두 선택): { name, sport, sports, address, lat, lng, phone, description, status: 'approved'|'rejected'|'pending' }
   *   sport  = 대표 종목. 이미 하는 종목 중 하나로 바꾸면 예전 대표 종목도 추가 종목으로 남고,
   *            하지 않던 종목으로 바꾸면 예전 대표 종목을 대신한다(잘못 적힌 종목 바로잡기)
   *   sports = 이 장소의 모든 종목 목록(보내면 그대로 바꾼다. 대표 종목은 빠져 있어도 항상 포함)
   * 200 → { message, venue }
   */
  adminRouter.put('/venues/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 장소 ID입니다.' });
    const current = await dbGet('SELECT * FROM venues WHERE id = ?', [id]);
    if (!current) return res.status(404).json({ error: '장소를 찾을 수 없습니다.' });

    const b = req.body || {};
    const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
    const updates = {};

    // 기본 정보 수정: 보낸 필드만 기존 값에 덮어써서 parseNewVenue 와 같은 규칙으로 검증
    if (['name', 'sport', 'address', 'lat', 'lng', 'description'].some(has)) {
      const parsed = await parseNewVenue({
        name: has('name') ? b.name : current.name,
        sport: has('sport') ? b.sport : current.sport,
        address: has('address') ? b.address : current.address,
        lat: has('lat') ? b.lat : current.lat,
        lng: has('lng') ? b.lng : current.lng,
        description: has('description') ? b.description : current.description,
      }, { allowInactive: true, limits: ADMIN_LIMITS });
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      Object.assign(updates, parsed.data);
    }
    if (has('phone')) {
      const phone = b.phone ? String(b.phone).trim() : null;
      if (phone && phone.length > 20) return res.status(400).json({ error: '전화번호는 20자 이내로 입력해 주세요.' });
      updates.phone = phone;
    }
    if (has('status')) {
      if (!VENUE_STATUSES.includes(b.status)) {
        return res.status(400).json({ error: "status는 approved, rejected, pending 중 하나여야 합니다." });
      }
      updates.status = b.status;
    }
    let sportList = null;
    if (has('sports')) {
      if (!Array.isArray(b.sports)) return res.status(400).json({ error: 'sports 는 종목명 배열로 보내 주세요.' });
      const mainSport = updates.sport ?? current.sport;
      sportList = [...new Set([mainSport, ...b.sports.map((x) => String(x).trim()).filter(Boolean)])];
      if (sportList.length > MAX_VENUE_SPORTS) {
        return res.status(400).json({ error: `종목은 한 장소에 ${MAX_VENUE_SPORTS}개까지 둘 수 있어요.` });
      }
      const known = await dbAll(`SELECT name FROM sports WHERE name IN (${sportList.map(() => '?').join(',')})`, sportList);
      const unknown = sportList.filter((n) => !known.some((r) => r.name === n));
      if (unknown.length) return res.status(400).json({ error: `없는 종목이에요: ${unknown.join(', ')}` });
    }
    const keys = Object.keys(updates);
    if (keys.length === 0 && !sportList) return res.status(400).json({ error: '수정할 내용이 없습니다.' });

    // 기본 정보와 종목 목록을 한 트랜잭션으로 (대표 종목이 바뀌면 트리거가 venue_sports 를 먼저 맞춘다)
    const steps = [];
    if (keys.length) {
      steps.push({ sql: `UPDATE venues SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, params: [...keys.map((k) => updates[k]), id] });
    }
    if (!sportList && updates.sport && updates.sport !== current.sport) {
      // 트리거는 예전 대표 종목 줄을 지운다. 새 대표가 이미 하는 종목이었으면 대표만 바뀐 것이므로 예전 종목을 다시 넣는다
      const already = await dbGet('SELECT 1 AS ok FROM venue_sports WHERE venue_id = ? AND sport = ?', [id, updates.sport]);
      if (already) {
        steps.push({
          sql: `INSERT INTO venue_sports (venue_id, sport) SELECT ?::int, name FROM sports WHERE name = ?
                ON CONFLICT DO NOTHING RETURNING venue_id`,
          params: [id, current.sport],
        });
      }
    }
    if (sportList) {
      steps.push({
        sql: `DELETE FROM venue_sports WHERE venue_id = ? AND sport NOT IN (${sportList.map(() => '?').join(',')})`,
        params: [id, ...sportList],
      });
      sportList.forEach((name) =>
        steps.push({ sql: 'INSERT INTO venue_sports (venue_id, sport) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING venue_id', params: [id, name] })
      );
    }
    await dbTransaction(steps);
    const v = await dbGet(`${ADMIN_VENUE_SELECT} WHERE v.id = ?`, [id]);
    const STATUS_MSG = { approved: '장소를 승인했습니다.', rejected: '장소를 반려했습니다.', pending: '승인 대기로 되돌렸습니다.' };
    return res.json({
      message: keys.length === 1 && updates.status ? STATUS_MSG[updates.status] : '장소 정보를 저장했습니다.',
      venue: adminVenueDto(v),
    });
  });

  /**
   * DELETE /api/admin/venues/:id?force=true
   * 이 장소를 쓰는 동호회가 있으면 409 (동호회까지 CASCADE 삭제되므로). force=true 면 함께 삭제.
   */
  adminRouter.delete('/venues/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 장소 ID입니다.' });
    const v = await dbGet(`${ADMIN_VENUE_SELECT} WHERE v.id = ?`, [id]);
    if (!v) return res.status(404).json({ error: '장소를 찾을 수 없습니다.' });
    if (v.club_count > 0 && req.query.force !== 'true') {
      return res.status(409).json({
        error: `이 장소에 동호회 ${v.club_count}개가 있어요. 삭제하면 동호회와 일정·채팅까지 모두 함께 삭제됩니다.`,
        club_count: v.club_count,
      });
    }
    await dbRun('DELETE FROM venues WHERE id = ?', [id]);
    return res.json({ message: `'${v.name}' 장소를 삭제했습니다.`, deleted_clubs: v.club_count });
  });

  /**
   * GET /api/admin/clubs?q=
   * 200 → { clubs: [{ id, name, venue: { id, name, status }, member_count, pending_count, owner, ... }] }
   */
  adminRouter.get('/clubs', async (req, res) => {
    const params = [];
    let where = '';
    if (req.query.q) {
      where = "WHERE c.name ILIKE ? ESCAPE '\\' OR v.name ILIKE ? ESCAPE '\\' OR u.nickname ILIKE ? ESCAPE '\\'";
      params.push(likeParam(req.query.q), likeParam(req.query.q), likeParam(req.query.q));
    }
    const rows = await dbAll(
      `SELECT c.id, c.name, c.description, c.recruit_status, c.is_public, c.max_members, c.created_at,
              v.id AS venue_id, v.name AS venue_name, v.sport, v.status AS venue_status,
              u.id AS owner_id, u.nickname AS owner_nickname, u.email AS owner_email,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'approved') AS member_count,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.status = 'pending') AS pending_count,
              (SELECT COUNT(*) FROM schedules s WHERE s.club_id = c.id) AS schedule_count
       FROM clubs c
       JOIN venues v ON v.id = c.venue_id
       JOIN users u ON u.id = c.owner_id
       ${where}
       ORDER BY c.created_at DESC, c.id DESC`,
      params
    );
    return res.json({
      clubs: rows.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description,
        recruit_status: c.recruit_status,
        is_public: c.is_public === 1,
        max_members: c.max_members,
        member_count: c.member_count,
        pending_count: c.pending_count,
        schedule_count: c.schedule_count,
        venue: { id: c.venue_id, name: c.venue_name, sport: c.sport, status: c.venue_status },
        owner: { id: c.owner_id, nickname: c.owner_nickname, email: c.owner_email },
        created_at: c.created_at,
      })),
    });
  });

  /**
   * DELETE /api/admin/clubs/:id — 회원·일정·투표·채팅방까지 CASCADE 삭제
   */
  adminRouter.delete('/clubs/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 동호회 ID입니다.' });
    const club = await dbGet('SELECT id, name FROM clubs WHERE id = ?', [id]);
    if (!club) return res.status(404).json({ error: '동호회를 찾을 수 없습니다.' });
    await dbRun('DELETE FROM clubs WHERE id = ?', [id]);
    // 채팅방에 접속해 있던 소켓들을 방에서 내보낸다
    onClubDeleted(id);
    return res.json({ message: `'${club.name}' 동호회를 삭제했습니다.` });
  });

  /**
   * GET /api/admin/users?q=
   * 200 → { users: [{ id, nickname, email, created_at, is_admin, club_count, owned_club_count }] }
   */
  adminRouter.get('/users', async (req, res) => {
    const params = [];
    let where = '';
    if (req.query.q) {
      where = "WHERE u.nickname ILIKE ? ESCAPE '\\' OR u.email ILIKE ? ESCAPE '\\'";
      params.push(likeParam(req.query.q), likeParam(req.query.q));
    }
    const rows = await dbAll(
      `SELECT u.id, u.nickname, u.email, u.created_at, u.is_admin,
              (SELECT COUNT(*) FROM club_members m WHERE m.user_id = u.id AND m.status = 'approved') AS club_count,
              (SELECT COUNT(*) FROM clubs c WHERE c.owner_id = u.id) AS owned_club_count
       FROM users u ${where}
       ORDER BY u.created_at DESC, u.id DESC`,
      params
    );
    return res.json({ users: rows.map((u) => ({ ...u, is_admin: u.is_admin === 1 })) });
  });

  /**
   * PUT /api/admin/users/:id/admin  Body: { is_admin: true|false }
   * 본인의 권한은 해제할 수 없고, 마지막 남은 관리자도 해제할 수 없다 (관리자 0명 방지).
   */
  adminRouter.put('/users/:id/admin', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 회원 ID입니다.' });
    if (typeof req.body?.is_admin !== 'boolean') {
      return res.status(400).json({ error: 'is_admin 값(true/false)을 보내 주세요.' });
    }
    const target = await dbGet('SELECT id, nickname, is_admin FROM users WHERE id = ?', [id]);
    if (!target) return res.status(404).json({ error: '회원을 찾을 수 없습니다.' });

    const next = req.body.is_admin ? 1 : 0;
    if (!next && id === req.user.id) {
      return res.status(400).json({ error: '본인의 관리자 권한은 해제할 수 없습니다.' });
    }
    if (!next && target.is_admin === 1) {
      const { cnt } = await dbGet('SELECT COUNT(*) AS cnt FROM users WHERE is_admin = 1');
      if (cnt <= 1) return res.status(409).json({ error: '마지막 관리자의 권한은 해제할 수 없습니다.' });
    }
    await dbRun('UPDATE users SET is_admin = ? WHERE id = ?', [next, id]);
    return res.json({
      message: next ? `${target.nickname}님에게 관리자 권한을 부여했습니다.` : `${target.nickname}님의 관리자 권한을 해제했습니다.`,
      user: { id, is_admin: next === 1 },
    });
  });

  /* ---------- 관리자: 종목 관리 ---------- */

  const SPORT_NAME_MAX = 20;

  /** 종목 입력 검증 (보낸 필드만). 반환: { data } | { error } */
  function parseSportInput(b, { requireAll = false } = {}) {
    const has = (k) => Object.prototype.hasOwnProperty.call(b || {}, k);
    const data = {};
    if (requireAll || has('name')) {
      const name = String(b?.name ?? '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > SPORT_NAME_MAX) return { error: `종목명은 1~${SPORT_NAME_MAX}자로 입력해 주세요.` };
      data.name = name;
    }
    if (requireAll || has('icon')) {
      const icon = String(b?.icon ?? '').trim();
      // 이모지 1개(결합 문자 포함)를 넉넉히 허용
      if (!icon || [...icon].length > 8) return { error: '아이콘은 이모지 1개로 입력해 주세요.' };
      data.icon = icon;
    }
    if (has('sort_order') && b.sort_order !== '' && b.sort_order != null) {
      const n = Number(b.sort_order);
      if (!Number.isInteger(n) || n < 0 || n > 100000) return { error: '순서는 0 이상의 정수로 입력해 주세요.' };
      data.sort_order = n;
    }
    if (has('is_active')) {
      if (typeof b.is_active !== 'boolean') return { error: 'is_active 는 true/false 로 보내 주세요.' };
      data.is_active = b.is_active ? 1 : 0;
    }
    return { data };
  }

  const ADMIN_SPORT_SELECT = `
    SELECT s.id, s.name, s.icon, s.sort_order, s.is_active, s.created_at,
           (SELECT COUNT(*) FROM venue_sports vs WHERE vs.sport = s.name) AS venue_count,
           (SELECT COUNT(*) FROM venue_sports vs JOIN venues v ON v.id = vs.venue_id
             WHERE vs.sport = s.name AND v.status = 'approved') AS approved_venue_count
    FROM sports s`;
  const adminSportDto = (r) => ({ ...r, is_active: r.is_active === 1 });

  /** GET /api/admin/sports — 비활성 포함 전체 + 등록된 장소 수 */
  adminRouter.get('/sports', async (req, res) => {
    const rows = await dbAll(`${ADMIN_SPORT_SELECT} ORDER BY s.sort_order ASC, s.id ASC`);
    return res.json({ sports: rows.map(adminSportDto) });
  });

  /** POST /api/admin/sports  Body: { name, icon, sort_order? } — 순서를 비우면 맨 뒤 */
  adminRouter.post('/sports', async (req, res) => {
    const parsed = parseSportInput(req.body, { requireAll: true });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;
    if (await dbGet('SELECT id FROM sports WHERE name = ?', [d.name])) {
      return res.status(409).json({ error: `'${d.name}' 종목이 이미 있어요.` });
    }
    if (d.sort_order == null) {
      d.sort_order = ((await dbGet('SELECT MAX(sort_order) AS m FROM sports')).m || 0) + 10;
    }
    const { lastID } = await dbRun('INSERT INTO sports (name, icon, sort_order, is_active) VALUES (?, ?, ?, ?)', [
      d.name,
      d.icon,
      d.sort_order,
      d.is_active ?? 1,
    ]);
    const row = await dbGet(`${ADMIN_SPORT_SELECT} WHERE s.id = ?`, [lastID]);
    return res.status(201).json({ message: `'${d.name}' 종목을 추가했습니다.`, sport: adminSportDto(row) });
  });

  /**
   * PUT /api/admin/sports/:id  Body (모두 선택): { name, icon, sort_order, is_active }
   * 종목명이 바뀌면 venues.sport(대표 종목)도 같은 이름으로 함께 바꾼다.
   * 장소-종목 연결 표(venue_sports)는 외래키 ON UPDATE CASCADE 로 DB가 함께 바꾼다.
   */
  adminRouter.put('/sports/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 종목 ID입니다.' });
    const current = await dbGet('SELECT * FROM sports WHERE id = ?', [id]);
    if (!current) return res.status(404).json({ error: '종목을 찾을 수 없습니다.' });

    const parsed = parseSportInput(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;
    const keys = Object.keys(d);
    if (keys.length === 0) return res.status(400).json({ error: '수정할 내용이 없습니다.' });

    const renamed = d.name !== undefined && d.name !== current.name;
    if (renamed && (await dbGet('SELECT id FROM sports WHERE name = ? AND id <> ?', [d.name, id]))) {
      return res.status(409).json({ error: `'${d.name}' 종목이 이미 있어요.` });
    }

    // 종목 수정과 장소 종목명 바꾸기를 한 트랜잭션으로 (중간에 실패하면 둘 다 되돌린다)
    const steps = [
      { sql: `UPDATE sports SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, params: [...keys.map((k) => d[k]), id] },
    ];
    if (renamed) steps.push({ sql: 'UPDATE venues SET sport = ? WHERE sport = ?', params: [d.name, current.name] });
    // 바뀌는 장소 수 = 이 종목을 하는 장소 수(대표 종목이든 추가 종목이든)
    const syncedVenues = renamed
      ? (await dbGet('SELECT COUNT(*) AS cnt FROM venue_sports WHERE sport = ?', [current.name])).cnt
      : 0;
    await dbTransaction(steps);

    const row = await dbGet(`${ADMIN_SPORT_SELECT} WHERE s.id = ?`, [id]);
    let message = '종목을 수정했습니다.';
    if (keys.length === 1 && d.is_active !== undefined) message = d.is_active ? '종목을 활성화했습니다.' : '종목을 비활성화했습니다.';
    if (renamed) message += ` (장소 ${syncedVenues}곳의 종목명도 '${d.name}'(으)로 바뀌었어요)`;
    return res.json({ message, sport: adminSportDto(row), synced_venues: syncedVenues });
  });

  /** DELETE /api/admin/sports/:id — 이 종목을 쓰는 장소가 1곳이라도 있으면 409 (비활성화 안내) */
  adminRouter.delete('/sports/:id', async (req, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(400).json({ error: '잘못된 종목 ID입니다.' });
    const row = await dbGet(`${ADMIN_SPORT_SELECT} WHERE s.id = ?`, [id]);
    if (!row) return res.status(404).json({ error: '종목을 찾을 수 없습니다.' });
    if (row.venue_count > 0) {
      return res.status(409).json({
        error: `'${row.name}' 종목을 쓰는 장소가 ${row.venue_count}곳 있어 삭제할 수 없어요. 대신 비활성화하면 새 장소 등록과 필터에서 숨겨집니다.`,
        venue_count: row.venue_count,
        can_deactivate: row.is_active === 1,
      });
    }
    await dbRun('DELETE FROM sports WHERE id = ?', [id]);
    return res.json({ message: `'${row.name}' 종목을 삭제했습니다.` });
  });

  return adminRouter;
}

module.exports = createAdminRouter;
