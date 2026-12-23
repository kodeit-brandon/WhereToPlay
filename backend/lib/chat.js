/**
 * 채팅 메시지 공용 함수 — 동호회 단체 채팅(server.js)과 가입 전 문의(routes/inquiries.js)가 함께 쓴다.
 *
 * 메시지 시각은 일정과 같이 현지 시각(KST) 'YYYY-MM-DD HH:MM:SS' 로 저장한다.
 */

const MESSAGE_MAX_LENGTH = 1000;

const MESSAGE_SELECT = `
  SELECT m.id, m.room_id, m.content, m.type, m.created_at,
         u.id AS sender_id, u.nickname AS sender_nickname, u.profile_image AS sender_profile_image
  FROM messages m JOIN users u ON u.id = m.sender_id`;

// 개인정보 보호: 보낸 사람은 닉네임/프로필 이미지만 공개
const messageDto = (m) => ({
  id: m.id,
  room_id: m.room_id,
  type: m.type,
  content: m.content,
  created_at: m.created_at,
  sender: { id: m.sender_id, nickname: m.sender_nickname, profile_image: m.sender_profile_image },
});

/** 보낼 글자 검사. 반환: { content } | { error } */
function parseMessageContent(raw) {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (!content) return { error: '메시지를 입력해 주세요.' };
  if (content.length > MESSAGE_MAX_LENGTH) return { error: `메시지는 ${MESSAGE_MAX_LENGTH}자까지 보낼 수 있습니다.` };
  return { content };
}

/** 메시지 목록의 ?before=&limit= 읽기. 반환: { before: 숫자|null, limit } | { error } */
function parseMessagePage(query) {
  const limit = Math.min(Math.max(Math.trunc(Number(query.limit)) || 50, 1), 100);
  const before = query.before ? Number(query.before) : null;
  if (before !== null && (!Number.isInteger(before) || before <= 0)) return { error: '잘못된 before 값입니다.' };
  return { before, limit };
}

/** 방의 최신 메시지 limit개를 시간 순(오래된 → 최신)으로. before 를 주면 그보다 이전 메시지 */
async function loadMessages(dbAll, roomId, { before, limit }) {
  const rows = await dbAll(
    `${MESSAGE_SELECT}
     WHERE m.room_id = ? ${before ? 'AND m.id < ?' : ''}
     ORDER BY m.id DESC
     LIMIT ?`,
    before ? [roomId, before, limit + 1] : [roomId, limit + 1]
  );
  return { messages: rows.slice(0, limit).reverse().map(messageDto), has_more: rows.length > limit };
}

module.exports = {
  MESSAGE_MAX_LENGTH,
  MESSAGE_SELECT,
  messageDto,
  parseMessageContent,
  parseMessagePage,
  loadMessages,
};
