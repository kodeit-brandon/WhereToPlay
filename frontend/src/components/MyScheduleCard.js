import { Link } from 'react-router-dom';
import { ClockIcon, PinIcon } from './Icons';
import { dDay, formatDate, formatTimeRange, parseLocal, won } from '../utils/datetime';
import SportIcon, { sportTone } from './SportIcon';

/**
 * 내 일정 카드: D-day · 날짜/시간 · 동호회명 · 장소명 → 누르면 동호회 상세
 * 게스트로 참여가 확정된 다른 동호회의 일정(is_guest)은 '게스트' 표시를 붙이고, 누르면 게스트 참여 안내 화면으로 간다
 * (회원이 아니라 동호회 일정 화면은 볼 수 없다).
 * 운영진이 게스트 확정을 취소한 일정(guest_removed)은 흐리게, '확정 취소됨'으로 보여 준다. 모르고 찾아가지 않게 시작 전까지 남긴다.
 */
export default function MyScheduleCard({ schedule: s }) {
  const dd = dDay(s.start_at);
  const start = parseLocal(s.start_at);
  const removed = Boolean(s.guest_removed);
  const urgent = !removed && (dd === 'D-DAY' || dd === 'D-1');
  return (
    <li>
      <Link
        to={s.is_guest ? `/schedules/${s.id}/guest` : `/clubs/${s.club.id}`}
        className="flex gap-3 p-3.5 bg-white rounded-2xl shadow-card active:scale-[0.99] transition"
        aria-label={`${s.title} ${formatDate(s.start_at)} ${s.club.name}${removed ? ' 게스트 확정 취소됨' : ''}`}
      >
        <div
          className={`w-[60px] shrink-0 rounded-xl py-2 flex flex-col items-center justify-center
            ${removed ? 'bg-gray-100 text-gray-400' : urgent ? 'bg-red-500 text-white' : 'bg-brand-50 text-brand-600'}`}
        >
          <span className="text-[11px] font-bold">{dd}</span>
          <span className="text-xl font-bold leading-tight">{start?.getDate()}</span>
          <span className="text-[10px] font-bold opacity-80">{start ? `${start.getMonth() + 1}월` : ''}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-bold text-brand-600">
            <SportIcon name={s.club.sport} className={`w-3.5 h-3.5 ${sportTone(s.club.sport).fg}`} strokeWidth={2} />
            <span className="truncate">{s.club.name}</span>
            {removed ? (
              <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-red-50 text-[10px] font-semibold text-red-600">게스트 확정 취소됨</span>
            ) : (
              s.is_guest && (
                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-orange-50 text-[10px] font-semibold text-orange-600">게스트</span>
              )
            )}
          </p>
          <h3 className={`mt-0.5 font-bold truncate ${removed ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{s.title}</h3>
          <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <ClockIcon /> {formatDate(s.start_at)} {formatTimeRange(s.start_at, s.end_at)}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 truncate">
            <PinIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{s.venue?.name || '장소 미정'}</span>
            <span className="text-gray-300">·</span>
            <span className="shrink-0">{won(s.fee)}</span>
          </p>
        </div>
      </Link>
    </li>
  );
}
