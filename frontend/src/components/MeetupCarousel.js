import { Link } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { ChevronRightIcon, ClockIcon, PinIcon } from './Icons';
import SportIcon from './SportIcon';
import { formatDistance } from '../location/geo';

const STATUS_STYLE = {
  모집중: 'bg-brand-500 text-white',
  마감임박: 'bg-red-500 text-white',
  마감: 'bg-gray-400 text-white',
};

function MeetupCard({ meetup }) {
  return (
    <li className="snap-start shrink-0 w-44 bg-white rounded-2xl shadow-card overflow-hidden">
      <Link to={meetup.link || `/venues/${meetup.venueId}`} className="block active:scale-[0.98] transition">
        {/* 카드 이미지 영역 */}
        <div
          className={`relative h-28 bg-gradient-to-br ${meetup.gradient} flex items-center justify-center`}
        >
          <SportIcon name={meetup.sport} className="w-14 h-14 text-white drop-shadow" strokeWidth={1.5} />
          <span
            className={`absolute top-2 left-2 text-[11px] font-semibold px-2 py-0.5 rounded-md ${STATUS_STYLE[meetup.status]}`}
          >
            {meetup.status}
          </span>
          {meetup.isGuest && (
            <span className="absolute top-2 right-2 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-400 text-gray-900">
              게스트 필요
            </span>
          )}
          <span className="absolute bottom-2 right-2 text-[11px] font-medium text-white bg-black/30 rounded-full px-2 py-0.5">
            {meetup.capacity != null ? `${meetup.joined}/${meetup.capacity}명` : `${meetup.joined}명 참석`}
          </span>
        </div>

        <div className="p-3">
          <h3 className="text-sm font-bold text-gray-900 line-clamp-2 leading-snug min-h-[2.5rem]">
            {meetup.title}
          </h3>
          {meetup.clubName && <p className="mt-1 text-xs font-medium text-brand-600 truncate">{meetup.clubName}</p>}
          <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <ClockIcon /> {meetup.time}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 truncate">
            <PinIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{meetup.place}</span>
            {meetup.distance != null && <span className="shrink-0 font-semibold text-gray-700">· {formatDistance(meetup.distance)}</span>}
          </p>
        </div>
      </Link>
    </li>
  );
}

function MeetupSkeleton() {
  return (
    <li className="snap-start shrink-0 w-44 bg-white rounded-2xl shadow-card overflow-hidden animate-pulse">
      <div className="h-28 bg-gray-200" />
      <div className="p-3 space-y-2">
        <div className="h-3.5 bg-gray-200 rounded w-full" />
        <div className="h-3 bg-gray-200 rounded w-2/3" />
        <div className="h-3 bg-gray-200 rounded w-1/2" />
      </div>
    </li>
  );
}

export default function MeetupCarousel({ meetups, loading }) {
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between px-4 mb-3">
        <h2 className="flex items-center gap-1.5 text-lg font-bold text-gray-900">
          <Zap className="w-5 h-5 text-amber-400 fill-amber-400" aria-hidden="true" />
          다가오는 번개 모임
        </h2>
        <button type="button" className="flex items-center text-sm font-medium text-gray-500 hover:text-gray-900">
          전체보기 <ChevronRightIcon />
        </button>
      </div>

      {!loading && meetups.length === 0 ? (
        <p className="mx-4 rounded-2xl bg-white px-4 py-6 text-center text-sm text-gray-500 shadow-card">
          일주일 안에 열리는 공개 모임이 아직 없어요.
        </p>
      ) : (
        <ul className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4 px-4 pb-2">
          {loading
            ? Array.from({ length: 3 }).map((_, i) => <MeetupSkeleton key={i} />)
            : meetups.map((m) => <MeetupCard key={m.id} meetup={m} />)}
        </ul>
      )}
    </section>
  );
}
