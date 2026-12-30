// 대화 화면 공용 계산 — 동호회 단체 채팅(ClubChat)과 가입 전 문의(ClubInquiry)가 함께 쓴다.
// 메시지 시각은 서버가 현지 시각 문자열 'YYYY-MM-DD HH:MM:SS' 로 준다.
import { parseLocal, weekday, pad2 } from './datetime';

const dayKey = (v) => (v || '').slice(0, 10); // 'YYYY-MM-DD'
const minuteKey = (v) => (v || '').slice(0, 16); // 'YYYY-MM-DD HH:MM'

/** '오후 8:05' */
export function formatClock(value) {
  const d = parseLocal(value);
  if (!d) return '';
  const h = d.getHours();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad2(d.getMinutes())}`;
}

/** '2026년 11월 17일 화요일' */
export function formatDay(value) {
  const d = parseLocal(value);
  return d ? `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${weekday(d)}요일` : '';
}

/** 목록용 짧은 시각: 오늘이면 '오후 8:05', 올해면 '11월 17일', 그 전이면 '2025. 11. 17.' */
export function formatListTime(value, now = new Date()) {
  const d = parseLocal(value);
  if (!d) return '';
  if (d.toDateString() === now.toDateString()) return formatClock(value);
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

/** 스크롤이 거의 맨 아래인지 (새 메시지가 오면 따라 내려갈지 판단) */
export function isNearBottom(el) {
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
}

/** 여러 서버 메시지를 id 기준으로 합치고 정렬 (아직 id 가 없는 임시 메시지는 맨 뒤 유지) */
export function mergeMany(list, incoming) {
  const byId = new Map(list.filter((m) => m.id).map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, m));
  const pending = list.filter((m) => !m.id);
  return [...[...byId.values()].sort((a, b) => a.id - b.id), ...pending];
}

/**
 * 메시지 목록 → 화면에 그릴 줄 목록. 날짜가 바뀌면 구분선을 넣고,
 * 같은 사람이 같은 분에 이어 보낸 메시지는 프로필을 처음에만, 시각을 마지막에만 보여 준다.
 * isMine(message): 내 쪽(오른쪽) 말풍선인지
 */
export function buildTimeline(messages, isMine) {
  const out = [];
  const sameGroup = (a, b) =>
    a && b && a.type !== 'system' && b.type !== 'system' && a.sender.id === b.sender.id && minuteKey(a.created_at) === minuteKey(b.created_at);
  (messages || []).forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    if (!prev || dayKey(prev.created_at) !== dayKey(m.created_at)) {
      out.push({ kind: 'day', key: `day-${dayKey(m.created_at)}-${i}`, label: formatDay(m.created_at) });
    }
    out.push({
      kind: m.type === 'system' ? 'system' : isMine(m) ? 'mine' : 'other',
      key: m.id ? `m-${m.id}` : `c-${m.client_id}`,
      message: m,
      showProfile: !sameGroup(prev, m),
      showTime: !sameGroup(m, next),
    });
  });
  return out;
}
