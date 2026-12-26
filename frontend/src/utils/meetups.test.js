import { guestStatus, meetupStatus, meetupTimeLabel, toMeetupCard } from './meetups';

const NOW = new Date(2026, 11, 7, 22, 0); // 2026-12-07 (월) 22:00

describe('meetupTimeLabel', () => {
  test('오늘·내일은 글자로, 그 뒤는 날짜와 요일로 보여준다', () => {
    expect(meetupTimeLabel('2026-12-07 23:30:00', NOW)).toBe('오늘 23:30');
    expect(meetupTimeLabel('2026-12-08 07:05:00', NOW)).toBe('내일 07:05');
    expect(meetupTimeLabel('2026-12-09 19:00:00', NOW)).toBe('12월 9일 (수) 19:00');
  });

  test('잘못된 값이면 빈 문자열', () => {
    expect(meetupTimeLabel(null, NOW)).toBe('');
    expect(meetupTimeLabel('soon', NOW)).toBe('');
  });
});

describe('meetupStatus', () => {
  test('서버가 마감이라고 하면 마감', () => {
    expect(meetupStatus({ is_closed: true, capacity: 10, attend_count: 2 })).toBe('마감');
  });

  test('남은 자리가 정원의 20% 이하(최소 1자리)면 마감임박', () => {
    expect(meetupStatus({ is_closed: false, capacity: 10, attend_count: 8 })).toBe('마감임박');
    expect(meetupStatus({ is_closed: false, capacity: 10, attend_count: 7 })).toBe('모집중');
    expect(meetupStatus({ is_closed: false, capacity: 3, attend_count: 2 })).toBe('마감임박');
    expect(meetupStatus({ is_closed: false, capacity: 4, attend_count: 4 })).toBe('마감');
  });

  test('정원이 없으면 항상 모집중', () => {
    expect(meetupStatus({ is_closed: false, capacity: null, attend_count: 40 })).toBe('모집중');
  });
});

test('toMeetupCard: 카드는 동호회 기본 장소로 연결하고 종목별 배경을 쓴다', () => {
  const card = toMeetupCard(
    {
      id: 3, title: '번개', start_at: '2026-12-08 19:00:00', capacity: 6, attend_count: 1, is_closed: false,
      sport: '테니스', distance: 1.2, club: { id: 9, name: '테니스 클럽' },
      venue: { id: 5, name: '다른 코트' }, club_venue_id: 4,
    },
    NOW
  );
  expect(card).toMatchObject({
    id: 3, venueId: 4, place: '다른 코트', clubName: '테니스 클럽', time: '내일 19:00',
    status: '모집중', joined: 1, capacity: 6, distance: 1.2, gradient: 'from-lime-500 to-lime-700',
  });
  expect(toMeetupCard({ id: 1, sport: '스쿼시', attend_count: 0 }, NOW).gradient).toBe('from-brand-400 to-brand-600');
});

describe('급구 카드 (2026-12-19 급구 2차)', () => {
  const base = { id: 7, title: '급구', start_at: '2026-12-08 19:00:00', capacity: 10, attend_count: 4, is_closed: false, club_venue_id: 4 };

  test('guestStatus: 급구가 아니면 null, 못 받으면 마감, 남은 자리 20% 이하(최소 1)면 마감임박', () => {
    expect(guestStatus(base)).toBeNull();
    expect(guestStatus({ ...base, guest: { slots: null, approved: 0, open: false } })).toBeNull();
    expect(guestStatus({ ...base, guest: { slots: 3, approved: 0, open: true } })).toBe('모집중');
    expect(guestStatus({ ...base, guest: { slots: 3, approved: 2, open: true } })).toBe('마감임박');
    expect(guestStatus({ ...base, guest: { slots: 3, approved: 1, open: false } })).toBe('마감');
  });

  test('toMeetupCard: 급구 일정은 급구 안내 화면으로, 아니면 장소 화면으로 연결한다', () => {
    const guest = toMeetupCard({ ...base, guest: { slots: 4, approved: 1, open: true } }, NOW);
    expect(guest).toMatchObject({ isGuest: true, link: '/schedules/7/guest', guestSlots: 4, guestLeft: 3, guestStatus: '모집중' });
    const plain = toMeetupCard(base, NOW);
    expect(plain).toMatchObject({ isGuest: false, link: '/venues/4', guestLeft: null, guestStatus: null });
  });
});
