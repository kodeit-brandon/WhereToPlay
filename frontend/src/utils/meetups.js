import { parseLocal, formatTime, weekday } from './datetime';

// 종목별 카드 배경색 (사진 업로드가 생기기 전까지 쓰는 기본 배경)
const SPORT_GRADIENT = {
  풋살: 'from-emerald-400 to-emerald-600',
  축구: 'from-green-500 to-green-700',
  농구: 'from-orange-400 to-orange-600',
  배드민턴: 'from-sky-400 to-sky-600',
  테니스: 'from-lime-500 to-lime-700',
};
const DEFAULT_GRADIENT = 'from-brand-400 to-brand-600';

/** '오늘 19:00' / '내일 07:30' / '12월 9일 (수) 19:00' */
export function meetupTimeLabel(value, now = new Date()) {
  const d = parseLocal(value);
  if (!d) return '';
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 86400000);
  const prefix = diff === 0 ? '오늘' : diff === 1 ? '내일' : `${d.getMonth() + 1}월 ${d.getDate()}일 (${weekday(d)})`;
  return `${prefix} ${formatTime(d)}`;
}

/**
 * 모집 상태: 마감(정원 참·투표 마감) / 마감임박(남은 자리 정원의 20% 이하, 최소 1자리) / 모집중
 * 정원이 없는 일정은 항상 모집중이다.
 */
export function meetupStatus(m) {
  if (m.is_closed) return '마감';
  if (m.capacity != null) {
    const left = m.capacity - m.attend_count;
    if (left <= 0) return '마감';
    if (left <= Math.max(1, Math.ceil(m.capacity * 0.2))) return '마감임박';
  }
  return '모집중';
}

/**
 * 급구(비회원 모집) 상태: 마감(신청을 못 받음) / 마감임박(남은 급구 자리 20% 이하, 최소 1자리) / 모집중
 * 급구 일정이 아니면 null
 */
export function guestStatus(m) {
  const g = m.guest;
  if (!g || g.slots == null) return null;
  if (!g.open) return '마감';
  const left = g.slots - (g.approved ?? 0);
  if (left <= 0) return '마감';
  if (left <= Math.max(1, Math.ceil(g.slots * 0.2))) return '마감임박';
  return '모집중';
}

/**
 * API 응답(+ withDistance 로 붙인 distance) → MeetupCarousel·급구 목록 카드 데이터
 * 급구 일정은 급구 안내 화면(/schedules/:id/guest)으로, 아니면 동호회 기본 장소 화면으로 연결한다.
 */
export function toMeetupCard(m, now = new Date()) {
  const gStatus = guestStatus(m);
  const isGuest = gStatus !== null;
  return {
    id: m.id,
    venueId: m.club_venue_id,
    link: isGuest ? `/schedules/${m.id}/guest` : `/venues/${m.club_venue_id}`,
    isGuest,
    guestSlots: isGuest ? m.guest.slots : null,
    guestLeft: isGuest ? Math.max(0, m.guest.slots - (m.guest.approved ?? 0)) : null,
    guestStatus: gStatus,
    title: m.title,
    clubName: m.club?.name,
    sport: m.sport,
    gradient: SPORT_GRADIENT[m.sport] || DEFAULT_GRADIENT,
    time: meetupTimeLabel(m.start_at, now),
    place: m.venue?.name,
    distance: m.distance,
    status: meetupStatus(m),
    joined: m.attend_count,
    capacity: m.capacity,
  };
}
