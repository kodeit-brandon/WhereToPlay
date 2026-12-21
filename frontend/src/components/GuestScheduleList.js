import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { ClockIcon, PinIcon } from './Icons';
import { SportIconTile } from './SportIcon';
import { formatDistance } from '../location/geo';

const STATUS_STYLE = {
  모집중: 'bg-brand-50 text-brand-600',
  마감임박: 'bg-red-50 text-red-600',
  마감: 'bg-gray-100 text-gray-500',
};

function GuestCard({ card }) {
  return (
    <li>
      <Link
        to={card.link}
        className="flex gap-3 p-3 bg-white rounded-2xl shadow-card active:scale-[0.99] transition hover:shadow-float"
      >
        <SportIconTile name={card.sport} className="w-16 h-16 rounded-xl" iconClassName="w-8 h-8" strokeWidth={1.6} />
        <div className="flex-1 min-w-0 py-0.5">
          <div className="flex items-center gap-1.5">
            <span className={`shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${STATUS_STYLE[card.guestStatus]}`}>
              {card.guestStatus === '마감' ? '게스트 마감' : `게스트 ${card.guestLeft}자리`}
            </span>
            <h3 className="font-bold text-gray-900 truncate">{card.title}</h3>
          </div>
          {card.clubName && <p className="mt-0.5 text-xs font-medium text-brand-600 truncate">{card.clubName}</p>}
          <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <ClockIcon /> {card.time}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 min-w-0">
            <PinIcon className="w-3.5 h-3.5 shrink-0" />
            {card.distance != null && (
              <span className="shrink-0 font-semibold text-brand-600">{formatDistance(card.distance)}</span>
            )}
            <span className="truncate">{card.place}</span>
          </p>
        </div>
      </Link>
    </li>
  );
}

/**
 * 홈 '게스트 모집' 목록: 동호회가 '게스트 필요'를 켠 일정 (GET /api/meetups?guest=1)
 * 카드를 누르면 게스트 참여 안내·신청 화면으로 간다.
 */
export default function GuestScheduleList({ cards, loading, error, subtitle, onReset }) {
  return (
    <section className="mt-6 px-4">
      <div className="flex items-center justify-between mb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900">게스트 모집 중인 일정</h2>
          {subtitle && <p className="text-xs text-gray-500 truncate">{subtitle}</p>}
        </div>
        {onReset && (
          <button type="button" onClick={onReset} className="text-sm font-semibold text-brand-500 hover:text-brand-600">
            전체 보기
          </button>
        )}
      </div>

      {error && <div className="p-4 rounded-2xl bg-red-50 text-red-600 text-sm">{error}</div>}

      {!error && (
        <ul className="space-y-3">
          {loading
            ? Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="h-[92px] bg-white rounded-2xl shadow-card animate-pulse" />
              ))
            : cards.map((c) => <GuestCard key={c.id} card={c} />)}
        </ul>
      )}

      {!loading && !error && cards.length === 0 && (
        <div className="py-10 text-center bg-white rounded-2xl shadow-card">
          <UserPlus className="mx-auto w-10 h-10 text-gray-300" strokeWidth={1.6} aria-hidden="true" />
          <p className="mt-2 text-sm text-gray-500">2주 안에 게스트를 구하는 일정이 아직 없어요.</p>
        </div>
      )}
    </section>
  );
}
