import { useEffect, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { PinIcon } from './Icons';
import SportIcon, { SportIconTile, sportTone } from './SportIcon';
import { pickVenues } from '../api/schedules';
import { errorMessage } from '../api/auth';
import { useSports } from '../sports/sportsStore';
import { useUserLocation } from '../location/locationStore';
import { formatDistance } from '../location/geo';
import { venueHasSport } from '../utils/venues';

/** 한 번에 받는 장소 수. 더 있으면 검색어로 좁히라고 안내한다 */
export const PICK_LIMIT = 30;
const SEARCH_DELAY_MS = 300;

/**
 * 장소 고르기 (검색형) — 동호회 개설·일정 등록에서 쓴다.
 *
 * 승인된 장소 전체를 한 번에 받지 않고, 내 동네에서 가까운 순으로 30곳씩 받는다.
 * 이름·주소(·동호회명)로 검색하면 전국에서 찾되 역시 가까운 순이다. 종목 칩은 서버에 종목을 보내 거른다.
 *
 * props
 *   selected   : 지금 고른 장소 객체 { id, name, sport, sports?, address? } | null
 *                검색 결과에 없어도 맨 위에 보여 준다 (예: 일정의 기존 장소, 동호회 기본 장소)
 *   onSelect   : (venue) => void
 *   ariaLabel  : 라디오 그룹 이름 (테스트·스크린리더용)
 *   badge      : (venue) => string | null  — 이름 옆 작은 표시 (예: '기본 장소')
 */
export default function VenueSearchPicker({ selected, onSelect, ariaLabel = '장소', badge }) {
  const sports = useSports();
  const location = useUserLocation();
  const [query, setQuery] = useState('');
  const [sport, setSport] = useState('전체');
  const [state, setState] = useState({ venues: null, truncated: false, error: '' });
  const reqId = useRef(0);

  const q = query.trim();
  const { lat, lng } = location;

  useEffect(() => {
    const id = ++reqId.current;
    // 처음 열 때·종목을 바꿀 때는 바로, 검색어를 칠 때는 잠깐 멈춘 뒤에 부른다
    const timer = setTimeout(
      () => {
        setState((s) => ({ ...s, venues: null, error: '' }));
        pickVenues({ q, sport: sport === '전체' ? '' : sport, near: { lat, lng }, limit: PICK_LIMIT })
          .then(({ venues, truncated }) => {
            if (id === reqId.current) setState({ venues, truncated, error: '' });
          })
          .catch((err) => {
            if (id === reqId.current) setState({ venues: [], truncated: false, error: errorMessage(err, '장소 목록을 불러오지 못했어요.') });
          });
      },
      q ? SEARCH_DELAY_MS : 0
    );
    return () => clearTimeout(timer);
  }, [q, sport, lat, lng]);

  // 늦게 온 응답이 다른 종목 결과를 보여 주지 않게 한 번 더 거른다
  const found = (state.venues || []).filter((v) => sport === '전체' || venueHasSport(v, sport));
  const pinned = selected && !found.some((v) => v.id === selected.id) ? [selected] : [];
  const shown = [...pinned, ...found];

  return (
    <>
      <div className="mt-3 relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="장소 이름이나 주소로 검색"
          aria-label="장소 검색"
          maxLength={50}
          className="w-full h-11 pl-10 pr-10 rounded-xl bg-white text-[15px] text-gray-900 placeholder-gray-400 border border-gray-200 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="검색어 지우기"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-full text-gray-400 hover:bg-gray-100"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mt-3 -mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar">
        {['전체', ...sports.map((s) => s.name)].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSport(s)}
            aria-pressed={sport === s}
            className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[13px] font-semibold border transition-colors
              ${sport === s ? 'bg-brand-500 text-white border-brand-500' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
          >
            {s !== '전체' && <SportIcon name={s} className={`w-4 h-4 ${sport === s ? '' : sportTone(s).fg}`} strokeWidth={2} />}
            {s}
          </button>
        ))}
      </div>

      <p className="mt-3 px-1 text-xs text-gray-500">
        {q ? `'${q}' 검색 결과 · ${location.label}에서 가까운 순` : `${location.label}에서 가까운 순`}
      </p>

      <ul role="radiogroup" aria-label={ariaLabel} className="mt-2 space-y-2">
        {shown.map((v) => {
          const checked = selected?.id === v.id;
          const tag = badge?.(v);
          return (
            <li key={v.id}>
              <button
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => onSelect(v)}
                className={`w-full text-left flex items-center gap-3 p-3 rounded-2xl bg-white shadow-card border-2 transition
                  ${checked ? 'border-brand-500' : 'border-transparent'}`}
              >
                <SportIconTile name={v.sport} className="w-12 h-12 rounded-xl" iconClassName="w-6 h-6" />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="font-bold text-gray-900 truncate">{v.name}</span>
                    {tag && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-brand-50 text-[11px] font-semibold text-brand-600">{tag}</span>
                    )}
                  </span>
                  {v.address && (
                    <span className="flex items-center gap-1 text-xs text-gray-500 truncate">
                      <PinIcon className="w-3 h-3 shrink-0" />
                      {v.distance_km != null && <span className="shrink-0 font-semibold text-gray-700">{formatDistance(v.distance_km)}</span>}
                      <span className="truncate">{v.address}</span>
                    </span>
                  )}
                </span>
                <span
                  className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold
                    ${checked ? 'bg-brand-500 text-white' : 'border-2 border-gray-200'}`}
                  aria-hidden
                >
                  {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
        {!state.venues && [0, 1, 2].map((i) => <li key={`s${i}`} className="h-[76px] bg-white rounded-2xl shadow-card animate-pulse" />)}
      </ul>

      {state.error && (
        <p role="status" className="mt-3 px-1 text-sm text-red-500">
          {state.error}
        </p>
      )}
      {state.venues && !state.error && found.length === 0 && (
        <p role="status" className="mt-3 px-1 text-sm text-gray-500">
          {q ? `'${q}'에 맞는 장소가 없어요. 다른 이름이나 주소로 찾아보세요.` : '이 근처에 등록된 장소가 아직 없어요. 이름이나 주소로 검색해 보세요.'}
        </p>
      )}
      {state.venues && state.truncated && (
        <p className="mt-3 px-1 text-xs text-gray-500">가까운 {PICK_LIMIT}곳만 보여 드려요. 찾는 곳이 없으면 이름이나 주소로 검색해 보세요.</p>
      )}
    </>
  );
}
