import { buildTimeline, formatClock, formatDay, formatListTime, mergeMany } from './chatTimeline';

const msg = (id, senderId, created_at, extra = {}) => ({ id, type: 'text', content: `m${id}`, created_at, sender: { id: senderId, nickname: `u${senderId}` }, ...extra });

test('시각과 날짜를 한국어로 보여 준다', () => {
  expect(formatClock('2026-11-17 00:05:00')).toBe('오전 12:05');
  expect(formatClock('2026-11-17 20:05:00')).toBe('오후 8:05');
  expect(formatClock(null)).toBe('');
  expect(formatDay('2026-11-17 20:05:00')).toBe('2026년 11월 17일 화요일');
});

test('목록 시각: 오늘은 시각, 올해는 월·일, 그 전은 연도까지', () => {
  const now = new Date(2026, 11, 24, 22, 0);
  expect(formatListTime('2026-12-24 09:30:00', now)).toBe('오전 9:30');
  expect(formatListTime('2026-12-23 09:30:00', now)).toBe('12월 23일');
  expect(formatListTime('2025-12-24 09:30:00', now)).toBe('2025. 12. 24.');
  expect(formatListTime('', now)).toBe('');
});

test('mergeMany 는 같은 id 를 한 번만 두고 id 순으로 정렬한다', () => {
  const merged = mergeMany([msg(2, 1, ''), { client_id: 'x' }], [msg(3, 1, ''), msg(1, 1, ''), msg(2, 1, '', { content: '새 글' })]);
  expect(merged.map((m) => m.id || m.client_id)).toEqual([1, 2, 3, 'x']);
  expect(merged[1].content).toBe('새 글');
});

test('buildTimeline 은 날짜 구분선을 넣고, 이어 보낸 메시지의 프로필·시각을 한 번만 보여 준다', () => {
  const items = buildTimeline(
    [
      msg(1, 1, '2026-12-23 20:00:10'),
      msg(2, 1, '2026-12-23 20:00:40'),
      msg(3, 7, '2026-12-24 09:00:00'),
      msg(4, 1, '2026-12-24 09:00:00', { type: 'system' }),
    ],
    (m) => m.sender.id === 7
  );
  expect(items.map((i) => i.kind)).toEqual(['day', 'other', 'other', 'day', 'mine', 'system']);
  expect(items[1]).toMatchObject({ showProfile: true, showTime: false });
  expect(items[2]).toMatchObject({ showProfile: false, showTime: true });
  expect(buildTimeline(null, () => true)).toEqual([]);
});
