/**
 * 가입 전 문의 API — 동호회 회원이 아닌 사람이 운영진에게 묻고 답을 받는다 (2026-12-23, 1차 서버)
 *   POST /api/clubs/:clubId/inquiries            문의 보내기 (비회원. 문의방이 없으면 만든다)
 *   GET  /api/clubs/:clubId/inquiries/me         이 동호회에 보낸 내 문의 + 지금 보낼 수 있는지
 *   GET  /api/clubs/:clubId/inquiries            받은 문의 목록 (회장·회원 관리 권한)
 *   GET  /api/me/inquiries                       내가 보낸 문의 목록
 *   GET  /api/inquiries/:inquiryId/messages      대화 보기 (문의한 사람·운영진)
 *   POST /api/inquiries/:inquiryId/messages      이어서 보내기·답변하기 (문의한 사람·운영진)
 *   PUT  /api/inquiries/:inquiryId/read          답변을 읽었다고 표시 (문의한 사람)
 *
 * 문의방은 '문의한 사람 ↔ 동호회' 사이의 방이다(chat_rooms.type = 'inquiry', migrations/005 참고).
 * 답할 수 있는 운영진은 요청할 때마다 권한으로 확인하므로 회장이 바뀌어도 문의가 이어진다.
 *
 * 기획서에 정해지지 않은 부분은 바꾸기 쉬운 기본값으로 두었다:
 *   - 회장과 '회원 관리' 권한이 있는 운영진이 본다 (INQUIRY_PERMISSION). 가입 문의라 가입 승인하는 사람이 답한다
 *   - 답변이 없으면 한 번에 MAX_UNANSWERED 개까지만 보낼 수 있고, 새 문의는 하루 MAX_NEW_PER_DAY 곳까지 (광고·도배 막기)
 *   - 모집이 끝난 동호회·비공개 동호회에도, 가입 대기 중이거나 거절·탈퇴한 사람도 문의할 수 있다
 *   - 문의한 사람이 회원이 되면 방은 읽기만 된다 (그 뒤로는 동호회 채팅을 쓴다). 탈퇴하면 다시 이어진다
 *
 * 이 라우터도 '/api' 에 붙이므로 router.use(authMiddleware) 대신 라우트마다 붙인다.
 */
const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { idParamPlain } = require('../lib/params');
const { MESSAGE_SELECT, messageDto, parseMessageContent, parseMessagePage, loadMessages } = require('../lib/chat');

const INQUIRY_PERMISSION = 'members';
const MAX_UNANSWERED = 5;
const MAX_NEW_PER_DAY = 10;
const LIST_LIMIT = 100;

const MEMBER_ERROR = '동호회 회원은 문의 대신 동호회 채팅을 이용해 주세요.';
const JOINED_ERROR = '문의한 분이 동호회 회원이 되어 문의가 끝났어요. 동호회 채팅을 이용해 주세요.';
const WAIT_ERROR = '운영진의 답변을 기다려 주세요. 답변이 오면 이어서 보낼 수 있어요.';

/** 문의방 한 줄: 동호회·문의한 사람·마지막 메시지·새 답변 여부. is_member 는 문의한 사람이 지금 회원인지 */
const INQUIRY_SELECT = `
  SELECT r.id, r.club_id, r.inquirer_id, r.created_at,
         c.name AS club_name, v.name AS venue_name, v.sport,
         u.nickname AS inquirer_nickname, u.profile_image AS inquirer_profile_image,
         cm.status AS member_status,
         (c.owner_id = r.inquirer_id OR COALESCE(cm.status, '') = 'approved')::int AS is_member,
         lm.id AS last_id, lm.content AS last_content, lm.created_at AS last_created_at, lm.sender_id AS last_sender_id,
         (lm.sender_id = r.inquirer_id)::int AS needs_reply,
         EXISTS (SELECT 1 FROM messages x
                  WHERE x.room_id = r.id AND x.sender_id <> r.inquirer_id
                    AND x.id > COALESCE(r.inquirer_read_id, 0))::int AS has_new_reply
  FROM chat_rooms r
  JOIN clubs c ON c.id = r.club_id
  JOIN venues v ON v.id = c.venue_id
  JOIN users u ON u.id = r.inquirer_id
  LEFT JOIN club_members cm ON cm.club_id = r.club_id AND cm.user_id = r.inquirer_id
  JOIN LATERAL (SELECT m.id, m.content, m.created_at, m.sender_id FROM messages m
                 WHERE m.room_id = r.id ORDER BY m.id DESC LIMIT 1) lm ON TRUE
  WHERE r.type = 'inquiry'`;

/**
 * 동호회(바깥 쿼리의 c)마다 답변이 필요한 문의 수. staffInquiryDto 의 needs_reply 와 같은 기준이다:
 * 마지막 메시지가 문의한 사람의 것이고, 그 사람이 지금 회원이 아닌 방. (GET /api/me/clubs 가 쓴다)
 */
const NEEDS_REPLY_COUNT_SQL = `
  (SELECT COUNT(*) FROM chat_rooms q
     JOIN LATERAL (SELECT x.sender_id FROM messages x WHERE x.room_id = q.id ORDER BY x.id DESC LIMIT 1) lx ON TRUE
    WHERE q.type = 'inquiry' AND q.club_id = c.id
      AND lx.sender_id = q.inquirer_id AND q.inquirer_id <> c.owner_id
      AND NOT EXISTS (SELECT 1 FROM club_members qm
                       WHERE qm.club_id = c.id AND qm.user_id = q.inquirer_id AND qm.status = 'approved'))`;

/** 누가 보냈는지: 문의한 사람이면 'inquirer', 아니면 'staff' (운영진에서 내려온 사람의 답변도 'staff') */
const sideOf = (senderId, inquirerId) => (senderId === inquirerId ? 'inquirer' : 'staff');

const lastMessageDto = (r) => ({
  id: r.last_id,
  content: r.last_content,
  created_at: r.last_created_at,
  from: sideOf(r.last_sender_id, r.inquirer_id),
});

/** 문의한 사람에게 보여 주는 모양 */
const myInquiryDto = (r) => ({
  id: r.id,
  club: { id: r.club_id, name: r.club_name, sport: r.sport, venue_name: r.venue_name },
  last_message: lastMessageDto(r),
  has_new_reply: r.has_new_reply === 1,
  closed: r.is_member === 1,
  created_at: r.created_at,
});

/** 운영진에게 보여 주는 모양 (문의한 사람의 이메일·전화번호는 보내지 않는다) */
const staffInquiryDto = (r) => ({
  id: r.id,
  inquirer: { id: r.inquirer_id, nickname: r.inquirer_nickname, profile_image: r.inquirer_profile_image },
  member_status: r.member_status ?? null, // 가입 상태: null | pending | approved | rejected | left
  last_message: lastMessageDto(r),
  needs_reply: r.needs_reply === 1 && r.is_member !== 1,
  closed: r.is_member === 1,
  created_at: r.created_at,
});

function createInquiriesRouter({ dbGet, dbAll, dbRun, dbTransaction, clubAuth }) {
  const { getAuthorizedClubContext } = clubAuth;
  const router = express.Router();

  const findMine = (clubId, userId) =>
    dbGet(`${INQUIRY_SELECT} AND r.club_id = ? AND r.inquirer_id = ?`, [clubId, userId]);

  /** 문의받을 동호회와 내가 이미 회원인지. 반환: { club, isMember } | { status, error } */
  async function loadClubForInquiry(clubIdRaw, userId) {
    const clubId = idParamPlain(clubIdRaw);
    if (!clubId) return { status: 400, error: '잘못된 동호회 ID입니다.' };
    const club = await dbGet(
      `SELECT c.id, c.name, c.owner_id,
              (SELECT m.status FROM club_members m WHERE m.club_id = c.id AND m.user_id = ?) AS my_status
       FROM clubs c WHERE c.id = ?`,
      [userId, clubId]
    );
    if (!club) return { status: 404, error: '동호회를 찾을 수 없습니다.' };
    return { club, isMember: club.owner_id === userId || club.my_status === 'approved' };
  }

  /** 마지막 답변 뒤로 문의한 사람이 연달아 보낸 메시지 수 */
  async function countUnanswered(roomId, inquirerId) {
    const { cnt } = await dbGet(
      `SELECT COUNT(*) AS cnt FROM messages m
       WHERE m.room_id = ?
         AND m.id > COALESCE((SELECT MAX(x.id) FROM messages x WHERE x.room_id = ? AND x.sender_id <> ?), 0)`,
      [roomId, roomId, inquirerId]
    );
    return cnt;
  }

  /** 오늘(최근 24시간) 새로 연 문의방 수 제한에 걸렸는지 */
  async function reachedDailyLimit(userId) {
    const { cnt } = await dbGet(
      `SELECT COUNT(*) AS cnt FROM chat_rooms
       WHERE type = 'inquiry' AND inquirer_id = ? AND created_at > (now() AT TIME ZONE 'UTC') - INTERVAL '1 day'`,
      [userId]
    );
    return cnt >= MAX_NEW_PER_DAY;
  }

  /** 문의한 사람이 지금 보낼 수 없는 이유 (보낼 수 있으면 null). room 이 없으면 새 문의 */
  async function inquirerBlockedReason({ isMember, room, userId }) {
    if (isMember) return MEMBER_ERROR;
    if (room) return (await countUnanswered(room.id, userId)) >= MAX_UNANSWERED ? WAIT_ERROR : null;
    if (await reachedDailyLimit(userId)) {
      return `새 문의는 하루에 동호회 ${MAX_NEW_PER_DAY}곳까지 보낼 수 있어요. 내일 다시 보내 주세요.`;
    }
    return null;
  }

  /** 문의방의 메시지에 보낸 쪽(from)을 붙인다 */
  const withSide = (message, inquirerId) => ({ ...message, from: sideOf(message.sender.id, inquirerId) });

  /**
   * 문의방 + 보는 사람이 어느 쪽인지. 문의한 사람도 운영진도 아니면 문의가 있다는 것도 알리지 않는다(404).
   * 반환: { room, side: 'inquirer' | 'staff' } | { status, error }
   */
  async function getInquiryContext(inquiryIdRaw, userId) {
    const inquiryId = idParamPlain(inquiryIdRaw);
    if (!inquiryId) return { status: 400, error: '잘못된 문의 ID입니다.' };
    const notFound = { status: 404, error: '문의를 찾을 수 없습니다.' };
    const room = await dbGet(`${INQUIRY_SELECT} AND r.id = ?`, [inquiryId]);
    if (!room) return notFound;
    if (room.inquirer_id === userId) return { room, side: 'inquirer' };
    const ctx = await getAuthorizedClubContext(room.club_id, userId, INQUIRY_PERMISSION);
    if (ctx.error) return notFound;
    return { room, side: 'staff' };
  }

  /**
   * POST /api/clubs/:clubId/inquiries  (로그인, 그 동호회 회원이 아닌 사람)
   * Body: { content }  — 1~1000자. 이미 문의방이 있으면 거기에 이어서 보낸다.
   * 201 → { message: 안내 문구, inquiry, sent: 보낸 메시지 }
   * 400 빈 글·너무 김 / 404 없는 동호회 / 409 회원, 답변 대기 한도, 하루 한도
   */
  router.post('/clubs/:clubId/inquiries', authMiddleware, async (req, res) => {
    const userId = req.user.id;
    const loaded = await loadClubForInquiry(req.params.clubId, userId);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });
    const parsed = parseMessageContent(req.body?.content);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    // 토큰은 유효하지만 계정이 삭제된 경우 (FK 위반 방지)
    const user = await dbGet('SELECT id FROM users WHERE id = ?', [userId]);
    if (!user) return res.status(401).json({ error: '유효하지 않은 사용자입니다. 다시 로그인해 주세요.' });

    const { club, isMember } = loaded;
    const room = await findMine(club.id, userId);
    const reason = await inquirerBlockedReason({ isMember, room, userId });
    if (reason) return res.status(409).json({ error: reason });

    // 방 만들기와 첫 메시지를 함께 저장한다 (메시지 없는 빈 문의방이 남지 않게).
    // 동시에 두 번 눌러도 방은 하나다(UNIQUE). 그때는 두 메시지가 같은 방에 들어간다.
    const results = await dbTransaction([
      {
        sql: "INSERT INTO chat_rooms (type, club_id, inquirer_id) VALUES ('inquiry', ?, ?) ON CONFLICT DO NOTHING",
        params: [club.id, userId],
      },
      {
        sql: `INSERT INTO messages (room_id, sender_id, content, type, created_at)
              SELECT r.id, r.inquirer_id, ?, 'text', LOCALTIMESTAMP(0)
              FROM chat_rooms r WHERE r.type = 'inquiry' AND r.club_id = ? AND r.inquirer_id = ?`,
        params: [parsed.content, club.id, userId],
        mustChange: true,
      },
    ]);
    const sent = messageDto(await dbGet(`${MESSAGE_SELECT} WHERE m.id = ?`, [results[1].lastID]));
    return res.status(201).json({
      message: '문의를 보냈어요. 운영진이 답하면 여기에서 볼 수 있어요.',
      inquiry: myInquiryDto(await findMine(club.id, userId)),
      sent: withSide(sent, userId),
    });
  });

  /**
   * GET /api/clubs/:clubId/inquiries/me  (로그인)
   * 문의 화면을 열 때 쓴다. 보낸 문의가 없으면 inquiry 는 null 이라, 화면이 쓸 동호회 이름과 회원인지도 함께 준다.
   * 200 → { club: { id, name }, is_member, inquiry | null, can_send, blocked_reason: 문구 | null }
   */
  router.get('/clubs/:clubId/inquiries/me', authMiddleware, async (req, res) => {
    const loaded = await loadClubForInquiry(req.params.clubId, req.user.id);
    if (loaded.error) return res.status(loaded.status).json({ error: loaded.error });
    const { club, isMember } = loaded;
    const room = await findMine(club.id, req.user.id);
    const reason = await inquirerBlockedReason({ isMember, room, userId: req.user.id });
    return res.json({
      club: { id: club.id, name: club.name },
      is_member: isMember,
      inquiry: room ? myInquiryDto(room) : null,
      can_send: reason === null,
      blocked_reason: reason,
    });
  });

  /**
   * GET /api/clubs/:clubId/inquiries  (회장·회원 관리 권한)
   * 답변이 필요한 문의 먼저, 그 안에서 최근 메시지 순. 최대 100개.
   * 200 → { needs_reply_count, inquiries: [{ id, inquirer, member_status, last_message, needs_reply, closed, created_at }] }
   */
  router.get('/clubs/:clubId/inquiries', authMiddleware, async (req, res) => {
    const ctx = await getAuthorizedClubContext(Number(req.params.clubId), req.user.id, INQUIRY_PERMISSION);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });

    const rows = await dbAll(
      `SELECT * FROM (${INQUIRY_SELECT} AND r.club_id = ?) q
       ORDER BY (q.needs_reply = 1 AND q.is_member = 0) DESC, q.last_id DESC
       LIMIT ?`,
      [ctx.club.id, LIST_LIMIT]
    );
    const { cnt } = await dbGet(
      `SELECT COUNT(*) AS cnt FROM (${INQUIRY_SELECT} AND r.club_id = ?) q WHERE q.needs_reply = 1 AND q.is_member = 0`,
      [ctx.club.id]
    );
    return res.json({ needs_reply_count: cnt, inquiries: rows.map(staffInquiryDto) });
  });

  /**
   * GET /api/me/inquiries  (로그인) — 내가 보낸 문의, 최근 메시지 순. 최대 100개.
   * 200 → { new_reply_count, inquiries: [{ id, club, last_message, has_new_reply, closed, created_at }] }
   */
  router.get('/me/inquiries', authMiddleware, async (req, res) => {
    const rows = await dbAll(
      `SELECT * FROM (${INQUIRY_SELECT} AND r.inquirer_id = ?) q ORDER BY q.last_id DESC LIMIT ?`,
      [req.user.id, LIST_LIMIT]
    );
    const inquiries = rows.map(myInquiryDto);
    return res.json({ new_reply_count: inquiries.filter((i) => i.has_new_reply).length, inquiries });
  });

  /**
   * GET /api/inquiries/:inquiryId/messages?before=<messageId>&limit=50  (문의한 사람·운영진)
   * 최신 메시지 limit개를 시간 순으로. 메시지마다 from: 'inquirer' | 'staff'.
   * 200 → { my_side, inquiry, messages, has_more, can_send, blocked_reason }
   */
  router.get('/inquiries/:inquiryId/messages', authMiddleware, async (req, res) => {
    const ctx = await getInquiryContext(req.params.inquiryId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    const page = parseMessagePage(req.query);
    if (page.error) return res.status(400).json({ error: page.error });

    const { room, side } = ctx;
    const { messages, has_more } = await loadMessages(dbAll, room.id, page);
    const reason = await blockedReasonFor(ctx, req.user.id);
    return res.json({
      my_side: side,
      inquiry: side === 'inquirer' ? myInquiryDto(room) : { ...staffInquiryDto(room), club: { id: room.club_id, name: room.club_name } },
      messages: messages.map((m) => withSide(m, room.inquirer_id)),
      has_more,
      can_send: reason === null,
      blocked_reason: reason,
    });
  });

  function blockedReasonFor({ room, side }, userId) {
    if (side === 'staff') return room.is_member === 1 ? JOINED_ERROR : null;
    return inquirerBlockedReason({ isMember: room.is_member === 1, room, userId });
  }

  /**
   * POST /api/inquiries/:inquiryId/messages  (문의한 사람·운영진)
   * Body: { content }
   * 201 → { sent }  / 409 문의한 사람이 회원이 됨, 답변 대기 한도
   */
  router.post('/inquiries/:inquiryId/messages', authMiddleware, async (req, res) => {
    const ctx = await getInquiryContext(req.params.inquiryId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    const parsed = parseMessageContent(req.body?.content);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const reason = await blockedReasonFor(ctx, req.user.id);
    if (reason) return res.status(409).json({ error: reason });

    const { lastID } = await dbRun(
      "INSERT INTO messages (room_id, sender_id, content, type, created_at) VALUES (?, ?, ?, 'text', LOCALTIMESTAMP(0))",
      [ctx.room.id, req.user.id, parsed.content]
    );
    const sent = messageDto(await dbGet(`${MESSAGE_SELECT} WHERE m.id = ?`, [lastID]));
    return res.status(201).json({ sent: withSide(sent, ctx.room.inquirer_id) });
  });

  /**
   * PUT /api/inquiries/:inquiryId/read  (문의한 사람만)
   * Body: { last_message_id }  — 화면에 보인 마지막 메시지. 그 뒤에 온 답변은 '새 답변'으로 남는다.
   * 200 → { has_new_reply }
   */
  router.put('/inquiries/:inquiryId/read', authMiddleware, async (req, res) => {
    const ctx = await getInquiryContext(req.params.inquiryId, req.user.id);
    if (ctx.error) return res.status(ctx.status).json({ error: ctx.error });
    if (ctx.side !== 'inquirer') return res.status(403).json({ error: '문의한 사람만 이용할 수 있습니다.' });
    const lastId = idParamPlain(req.body?.last_message_id);
    if (!lastId) return res.status(400).json({ error: '잘못된 메시지 ID입니다.' });

    // 이 방의 마지막 메시지보다 뒤로는 표시하지 않고, 이미 읽은 곳보다 앞으로 되돌리지도 않는다
    const upTo = Math.min(lastId, ctx.room.last_id);
    await dbRun('UPDATE chat_rooms SET inquirer_read_id = GREATEST(COALESCE(inquirer_read_id, 0), ?::int) WHERE id = ?', [
      upTo,
      ctx.room.id,
    ]);
    const after = await dbGet(`${INQUIRY_SELECT} AND r.id = ?`, [ctx.room.id]);
    return res.json({ has_new_reply: after.has_new_reply === 1 });
  });

  return router;
}

module.exports = createInquiriesRouter;
module.exports.NEEDS_REPLY_COUNT_SQL = NEEDS_REPLY_COUNT_SQL;
module.exports.MAX_UNANSWERED = MAX_UNANSWERED;
module.exports.MAX_NEW_PER_DAY = MAX_NEW_PER_DAY;
